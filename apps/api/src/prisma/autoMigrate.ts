import { execSync } from 'child_process';
import path from 'path';
import { prisma } from './client';
import { SPORT_LIST } from '@sportup/shared';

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

  // Step 2: Run prisma db push via CLI to synchronize full schema
  try {
    const schemaPath = path.resolve(__dirname, '../../prisma/schema.prisma');
    console.log('🚀 Running prisma db push...');
    const out = execSync(`npx prisma db push --schema="${schemaPath}" --accept-data-loss --skip-generate`, {
      encoding: 'utf-8',
      env: process.env,
    });
    console.log('✅ prisma db push output:\n', out);
  } catch (cliErr: any) {
    console.error('⚠️ CLI prisma db push failed:', cliErr.message);
  }

  // Step 3: Seed sports
  try {
    for (const cfg of SPORT_LIST) {
      await prisma.sport.upsert({
        where: { name: cfg.id },
        update: {
          label: cfg.name,
          icon: cfg.icon,
          color: cfg.color,
          trackingMode: cfg.trackingMode,
          metadata: {
            metrics: cfg.metrics,
            eventExtraFields: cfg.eventExtraFields,
            partnerFields: cfg.partnerFields,
            filters: cfg.filters,
          } as any,
        },
        create: {
          name: cfg.id,
          label: cfg.name,
          icon: cfg.icon,
          color: cfg.color,
          trackingMode: cfg.trackingMode,
          metadata: {
            metrics: cfg.metrics,
            eventExtraFields: cfg.eventExtraFields,
            partnerFields: cfg.partnerFields,
            filters: cfg.filters,
          } as any,
        },
      });
    }
    console.log('✅ Auto-seed sports completed');
  } catch (seedErr: any) {
    console.warn('⚠️ Auto-seed sports warning:', seedErr.message);
  }
}
