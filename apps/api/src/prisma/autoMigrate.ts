import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { prisma } from './client';
import { backfillNullPostSports, ensureAllSportsSeeded } from '../lib/sportResolver';
import { bootstrapAdminsFromEnv } from '../lib/adminBootstrap';
import { ensureFeatureFlagsSeeded } from '../lib/featureFlagsSeed';

const LEGACY_BASELINE_MIGRATIONS = [
  '20260817120942_sportup',
  '20260828115717_attendance_rank_score',
  '20261124110000_phase1_activity_tracking',
  '20261124113000_phase2_segments_prs_analytics',
  '20261124120000_phase3_social_clubs_challenges',
  '20261126115910_phase1_multisport',
  '20261126120835_phase2_partner_finder',
  '20261126122045_phase3_tracking_per_sport',
  '20261126122801_phase4_feed_mentions_notifications',
  '20261126123514_phase5_messaging',
];

/**
 * Splits a PostgreSQL migration script into executable statements,
 * preserving semicolons inside single-quoted strings, comments, and `$$` dollar-quoted blocks.
 */
export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let i = 0;
  let inSingleQuote = false;
  let inLineComment = false;
  let inBlockComment = false;
  let dollarTag: string | null = null;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      current += ch;
      if (ch === '\n') inLineComment = false;
      i += 1;
      continue;
    }

    if (inBlockComment) {
      current += ch;
      if (ch === '*' && next === '/') {
        current += '/';
        inBlockComment = false;
        i += 2;
        continue;
      }
      i += 1;
      continue;
    }

    if (dollarTag !== null) {
      if (sql.startsWith(dollarTag, i)) {
        current += dollarTag;
        i += dollarTag.length;
        dollarTag = null;
        continue;
      }
      current += ch;
      i += 1;
      continue;
    }

    if (inSingleQuote) {
      current += ch;
      if (ch === "'" && next === "'") {
        current += "'";
        i += 2;
        continue;
      }
      if (ch === "'") {
        inSingleQuote = false;
      }
      i += 1;
      continue;
    }

    if (ch === '-' && next === '-') {
      inLineComment = true;
      current += '--';
      i += 2;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      current += '/*';
      i += 2;
      continue;
    }

    if (ch === "'") {
      inSingleQuote = true;
      current += ch;
      i += 1;
      continue;
    }

    if (ch === '$') {
      const rest = sql.slice(i);
      const match = rest.match(/^(\$[a-zA-Z0-9_]*\$)/);
      if (match) {
        dollarTag = match[1];
        current += dollarTag;
        i += dollarTag.length;
        continue;
      }
    }

    if (ch === ';') {
      const trimmed = current.trim();
      if (trimmed) {
        statements.push(trimmed);
      }
      current = '';
      i += 1;
      continue;
    }

    current += ch;
    i += 1;
  }

  const tail = current.trim();
  if (tail) {
    statements.push(tail);
  }

  return statements.filter((stmt) =>
    stmt
      .split('\n')
      .some((line) => line.trim() !== '' && !line.trim().startsWith('--'))
  );
}

async function ensureMigrationsTableExists(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      "id" VARCHAR(36) PRIMARY KEY,
      "checksum" VARCHAR(64) NOT NULL,
      "finished_at" TIMESTAMPTZ,
      "migration_name" VARCHAR(255) NOT NULL,
      "logs" TEXT,
      "rolled_back_at" TIMESTAMPTZ,
      "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
      "applied_steps_count" INTEGER NOT NULL DEFAULT 0
    );
  `);
}

function getMigrationDirs(migrationsRoot: string): string[] {
  if (!fs.existsSync(migrationsRoot)) return [];
  return fs
    .readdirSync(migrationsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .filter((name) => fs.existsSync(path.join(migrationsRoot, name, 'migration.sql')))
    .sort();
}

function sha256File(filePath: string): string {
  const bytes = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

async function applyVersionedMigrationsInProcess(): Promise<void> {
  const migrationsRoot = path.resolve(__dirname, '../../prisma/migrations');
  const migrationNames = getMigrationDirs(migrationsRoot);
  if (migrationNames.length === 0) return;

  await ensureMigrationsTableExists();

  const [state] = await prisma.$queryRawUnsafe<Array<{ users_exists: boolean }>>(
    `SELECT to_regclass('public.users') IS NOT NULL AS users_exists;`
  );

  const existingApplied = await prisma.$queryRawUnsafe<Array<{ migration_name: string }>>(
    `SELECT "migration_name" FROM "_prisma_migrations" WHERE "finished_at" IS NOT NULL;`
  );
  const appliedSet = new Set(existingApplied.map((r) => r.migration_name));

  // Recover P3005 seamlessly on legacy db-push databases without spawning heavy CLI processes
  if (state?.users_exists && appliedSet.size === 0) {
    console.log('🛠️ Existing DB detected without migration history; baselining 10 legacy migrations...');
    for (const legacyName of LEGACY_BASELINE_MIGRATIONS) {
      if (!migrationNames.includes(legacyName)) continue;
      const sqlPath = path.join(migrationsRoot, legacyName, 'migration.sql');
      const checksum = sha256File(sqlPath);
      await prisma.$executeRawUnsafe(
        `DELETE FROM "_prisma_migrations" WHERE "migration_name" = $1 AND "finished_at" IS NULL;`,
        legacyName
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count")
         VALUES ($1, $2, CURRENT_TIMESTAMP, $3, 1);`,
        crypto.randomUUID(),
        checksum,
        legacyName
      );
      appliedSet.add(legacyName);
    }
  }

  // Apply any remaining unapplied migrations in-process using Prisma's existing DB connection
  for (const name of migrationNames) {
    if (appliedSet.has(name)) continue;

    const sqlPath = path.join(migrationsRoot, name, 'migration.sql');
    const sqlText = fs.readFileSync(sqlPath, 'utf-8');
    const checksum = sha256File(sqlPath);
    const statements = splitSqlStatements(sqlText);

    console.log(`🚀 Applying migration ${name} (${statements.length} SQL statements)...`);
    await prisma.$executeRawUnsafe(
      `DELETE FROM "_prisma_migrations" WHERE "migration_name" = $1 AND "finished_at" IS NULL;`,
      name
    );

    for (const stmt of statements) {
      await prisma.$executeRawUnsafe(stmt);
    }

    await prisma.$executeRawUnsafe(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count")
       VALUES ($1, $2, CURRENT_TIMESTAMP, $3, $4);`,
      crypto.randomUUID(),
      checksum,
      name,
      statements.length
    );
    console.log(`✅ Applied migration ${name}`);
  }
}

export async function autoMigrate() {
  console.log('🔄 Checking and auto-migrating database schema...');

  try {
    await applyVersionedMigrationsInProcess();
  } catch (migErr: any) {
    console.error('⚠️ Versioned SQL migration warning:', migErr?.message || migErr);
  }

  try {
    await backfillNullPostSports(prisma);
  } catch (backfillErr: any) {
    console.warn('⚠️ Post sport backfill warning:', backfillErr?.message || backfillErr);
  }

  try {
    await ensureAllSportsSeeded(prisma);
    const seededFlags = await ensureFeatureFlagsSeeded(prisma);
    const promoted = await bootstrapAdminsFromEnv(prisma);
    console.log(
      `✅ Startup seed/bootstrap complete (flags seeded=${seededFlags}, ADMIN_EMAILS promoted=${promoted})`
    );
  } catch (seedErr: any) {
    console.warn('⚠️ Startup seed/bootstrap warning:', seedErr?.message || seedErr);
  }
}
