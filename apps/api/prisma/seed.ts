import { PrismaClient } from '@prisma/client';
import { POST_CATEGORY_SPORTS } from '@sportup/shared';
import { ensureDemoClubsSeeded } from '../src/lib/demoClubsSeed';
import { ensureAllSportCommunitiesSeeded } from '../src/lib/sportCommunitySync';
import { ensureStarterChallengesSeeded } from '../src/lib/retentionSeed';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  for (const cfg of POST_CATEGORY_SPORTS) {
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
        },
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
        },
      },
    });
    console.log(`  ✅ Sport: ${cfg.name} (${cfg.trackingMode})`);
  }

  const communitiesCreated = await ensureAllSportCommunitiesSeeded(prisma);
  console.log(`  🌐 Official sport communities ensured (created=${communitiesCreated})`);

  const seededClubs = await ensureDemoClubsSeeded(prisma);
  console.log(`  🏟️  Demo clubs checked/seeded (new/updated=${seededClubs})`);

  const seededChallenges = await ensureStarterChallengesSeeded(prisma);
  console.log(`  🏆 Starter challenges checked/seeded (created=${seededChallenges})`);
  console.log('✨ Seeding complete!');
}

main()
  .catch((e) => {
    console.error('❌ Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
