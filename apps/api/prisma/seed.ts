import { PrismaClient } from '@prisma/client';
import { POST_CATEGORY_SPORTS } from '@sportup/shared';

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
