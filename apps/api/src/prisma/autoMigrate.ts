import { execFileSync } from 'child_process';
import path from 'path';
import { prisma } from './client';
import { ensureAllSportsSeeded } from '../lib/sportResolver';
import { bootstrapAdminsFromEnv } from '../lib/adminBootstrap';
import { ensureDemoClubsSeeded } from '../lib/demoClubsSeed';
import { ensureLegacySchemaBaselined, resolvePrismaCliJs } from '../scripts/migrateOrBaseline';

export async function autoMigrate() {
  console.log('🔄 Checking and auto-migrating database schema...');

  // Step 1: Ensure legacy db-push schemas or interrupted migrations recover cleanly
  await ensureLegacySchemaBaselined(prisma);

  // Step 2: Run versioned Prisma migrations directly via node prisma CLI (no slow npx wrapper)
  const schemaPath = path.resolve(__dirname, '../../prisma/schema.prisma');
  const prismaCli = resolvePrismaCliJs();
  console.log('🚀 Running prisma migrate deploy...');
  const out = execFileSync(
    process.execPath,
    [prismaCli, 'migrate', 'deploy', `--schema=${schemaPath}`],
    {
      encoding: 'utf-8',
      env: process.env,
    }
  );
  console.log('✅ prisma migrate deploy output:\n', out);

  // Step 3: Ensure canonical sports, demo clubs, and ADMIN_EMAILS admins are ready
  await ensureAllSportsSeeded(prisma);
  const seededClubs = await ensureDemoClubsSeeded(prisma);
  const promoted = await bootstrapAdminsFromEnv(prisma);
  console.log(
    `✅ Startup seed/bootstrap complete (demoClubsSeeded=${seededClubs}, ADMIN_EMAILS promoted=${promoted})`
  );
}
