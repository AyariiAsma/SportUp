import { execSync } from 'child_process';
import path from 'path';
import { PrismaClient } from '@prisma/client';

/**
 * Legacy pre-Dec-7 migrations that were originally applied via `prisma db push`
 * without writing `_prisma_migrations` history in older environments (e.g. Render).
 */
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

export async function ensureLegacySchemaBaselined(db: PrismaClient): Promise<void> {
  const schemaPath = path.resolve(__dirname, '../../prisma/schema.prisma');

  const [state] = await db.$queryRawUnsafe<
    Array<{ users_table: string | null; migrations_table: string | null }>
  >(
    `SELECT to_regclass('public.users')::text AS users_table, to_regclass('public._prisma_migrations')::text AS migrations_table;`
  );

  if (!state?.users_table) {
    // Fresh empty database: let `prisma migrate deploy` apply everything from scratch.
    return;
  }

  let appliedCount = 0;
  if (state.migrations_table) {
    const [countRow] = await db.$queryRawUnsafe<Array<{ cnt: number }>>(
      `SELECT COUNT(*)::int AS cnt FROM "_prisma_migrations";`
    );
    appliedCount = countRow?.cnt ?? 0;

    // Recover any partially failed migration attempts (e.g. P3009 after P3018) so fixed SQL retries cleanly.
    const failedRows = await db.$queryRawUnsafe<Array<{ migration_name: string }>>(
      `SELECT "migration_name" FROM "_prisma_migrations" WHERE "finished_at" IS NULL AND "rolled_back_at" IS NULL ORDER BY "started_at" ASC;`
    );
    for (const row of failedRows) {
      console.log(`🛠️ Rolling back failed migration record so Prisma retries cleanly: ${row.migration_name}`);
      execSync(`npx prisma migrate resolve --rolled-back "${row.migration_name}" --schema="${schemaPath}"`, {
        stdio: 'inherit',
        env: process.env,
      });
    }
  }

  if (appliedCount > 0) {
    // Database already uses versioned Prisma migrations.
    return;
  }

  console.log(
    '🛠️ Existing non-empty DB detected without _prisma_migrations (P3005 recovery). Marking 10 legacy baseline migrations as applied...'
  );

  for (const migrationName of LEGACY_BASELINE_MIGRATIONS) {
    console.log(`  ↳ Resolving baseline migration: ${migrationName}`);
    execSync(`npx prisma migrate resolve --applied "${migrationName}" --schema="${schemaPath}"`, {
      stdio: 'inherit',
      env: process.env,
    });
  }
}

async function main() {
  const prisma = new PrismaClient();
  try {
    await ensureLegacySchemaBaselined(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('❌ migrateOrBaseline failed:', err);
    process.exit(1);
  });
}
