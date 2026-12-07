import { execSync } from 'child_process';
import path from 'path';
import { prisma } from './client';
import { backfillNullPostSports, ensureAllSportsSeeded } from '../lib/sportResolver';
import { bootstrapAdminsFromEnv } from '../lib/adminBootstrap';
import { ensureLegacySchemaBaselined } from '../scripts/migrateOrBaseline';

export async function autoMigrate() {
  console.log('🔄 Checking and auto-migrating database schema...');

  // Step 1: Ensure critical columns exist immediately with raw SQL
  try {
    await prisma.$executeRawUnsafe(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "expoPushToken" TEXT;`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0;`);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
        "id" TEXT PRIMARY KEY,
        "userId" TEXT NOT NULL,
        "codeHash" TEXT NOT NULL,
        "expiresAt" TIMESTAMP(3) NOT NULL,
        "usedAt" TIMESTAMP(3),
        "attempts" INTEGER NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "oauth_accounts" (
        "id" TEXT PRIMARY KEY,
        "userId" TEXT NOT NULL,
        "provider" TEXT NOT NULL,
        "providerId" TEXT NOT NULL,
        "email" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await prisma.$executeRawUnsafe(
      `CREATE UNIQUE INDEX IF NOT EXISTS "oauth_accounts_provider_providerId_key" ON "oauth_accounts"("provider", "providerId");`
    );
    await prisma.$executeRawUnsafe(`ALTER TABLE "sports" ADD COLUMN IF NOT EXISTS "trackingMode" TEXT NOT NULL DEFAULT 'GPS';`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "sports" ADD COLUMN IF NOT EXISTS "metadata" JSONB;`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "sportId" TEXT;`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "eventId" TEXT;`);
    await prisma.$executeRawUnsafe(`ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'POINTS_EARNED';`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "conversation_members" ADD COLUMN IF NOT EXISTS "hiddenAt" TIMESTAMP(3);`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "conversation_members" ADD COLUMN IF NOT EXISTS "clearedAt" TIMESTAMP(3);`);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "points_transactions" (
        "id" TEXT PRIMARY KEY,
        "userId" TEXT NOT NULL,
        "sportId" TEXT NOT NULL,
        "activityId" TEXT,
        "eventId" TEXT,
        "ruleKey" TEXT NOT NULL,
        "points" INTEGER NOT NULL,
        "quantity" DOUBLE PRECISION NOT NULL,
        "unitValue" DOUBLE PRECISION NOT NULL,
        "label" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "voidedAt" TIMESTAMP(3)
      );
    `);
    console.log('✅ Critical columns verified via raw SQL');
  } catch (sqlErr: any) {
    console.warn('⚠️ Raw SQL column add warning:', sqlErr.message);
  }

  // Step 1b: Seed sports & backfill any existing posts without sportId before enforcing NOT NULL
  try {
    await backfillNullPostSports(prisma);
    console.log('✅ Sports seeded and post categories backfilled');
  } catch (backfillErr: any) {
    console.warn('⚠️ Post sport backfill warning:', backfillErr.message);
  }

  // Step 2: Run versioned Prisma migrations via CLI (baseline legacy db-push DBs cleanly if needed)
  try {
    await ensureLegacySchemaBaselined(prisma);
    const schemaPath = path.resolve(__dirname, '../../prisma/schema.prisma');
    console.log('🚀 Running prisma migrate deploy...');
    const out = execSync(`npx prisma migrate deploy --schema="${schemaPath}"`, {
      encoding: 'utf-8',
      env: process.env,
    });
    console.log('✅ prisma migrate deploy output:\n', out);
  } catch (cliErr: any) {
    console.error('⚠️ CLI prisma migrate deploy failed:', cliErr.message);
  }

  // Step 3: Seed sports & bootstrap admins from ADMIN_EMAILS
  try {
    await ensureAllSportsSeeded(prisma);
    const promoted = await bootstrapAdminsFromEnv(prisma);
    console.log(`✅ Auto-seed sports completed (ADMIN_EMAILS promoted: ${promoted})`);
  } catch (seedErr: any) {
    console.warn('⚠️ Auto-seed sports warning:', seedErr.message);
  }
}
