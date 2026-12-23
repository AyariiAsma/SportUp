import { prisma } from '../prisma/client';
import { recomputePersonalRecordsForUser } from '../lib/personalRecords';

async function main() {
  const apply = process.argv.includes('--apply');
  const dryRun = !apply;

  console.log(`[recalculate-prs] mode=${dryRun ? 'DRY-RUN' : 'APPLY'}`);
  const users = await prisma.runSession.findMany({
    distinct: ['userId'],
    select: { userId: true },
  });

  let totalUpserted = 0;
  let totalDeleted = 0;
  for (const { userId } of users) {
    const res = await recomputePersonalRecordsForUser(prisma, userId, undefined, { dryRun });
    totalUpserted += res.upserted;
    totalDeleted += res.deleted;
  }

  console.log(
    `[recalculate-prs] users=${users.length} upserted=${totalUpserted} deleted=${totalDeleted}`
  );
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('[recalculate-prs] failed:', err);
  process.exit(1);
});
