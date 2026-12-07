import { ClubPrivacy, ClubRole, ClubMemberStatus, PrismaClient } from '@prisma/client';
import { POST_CATEGORY_SPORTS } from '@sportup/shared';
import bcrypt from 'bcrypt';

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

  // Ensure default clubCreationPolicy setting exists
  await prisma.appSetting.upsert({
    where: { key: 'clubCreationPolicy' },
    update: {},
    create: { key: 'clubCreationPolicy', value: 'ADMIN_ONLY' },
  });

  // Ensure a seed club captain account exists for demo clubs
  const seedPasswordHash = await bcrypt.hash('SportUpDemo2026!', 10);
  const captain = await prisma.user.upsert({
    where: { email: 'captain@sportup.demo' },
    update: {},
    create: {
      email: 'captain@sportup.demo',
      name: 'SportUp Club Captain',
      username: 'sportup_captain',
      passwordHash: seedPasswordHash,
      city: 'Tunis',
      country: 'Tunisia',
      isVerified: true,
    },
  });

  const [runningSport, cyclingSport, padelSport] = await Promise.all([
    prisma.sport.findUnique({ where: { name: 'running' } }),
    prisma.sport.findUnique({ where: { name: 'cycling' } }),
    prisma.sport.findUnique({ where: { name: 'padel' } }),
  ]);

  const demoClubs = [
    {
      name: 'Tunis Morning Runners',
      slug: 'tunis-morning-runners',
      description:
        'Open community running club meeting at Lac 1 & Belvedere every Tuesday and Saturday at sunrise.',
      city: 'Tunis',
      region: 'Tunis',
      country: 'Tunisia',
      sportId: runningSport?.id ?? null,
      sportType: 'RUN' as const,
      privacy: ClubPrivacy.OPEN,
      isPrivate: false,
      coverUrl: 'https://images.unsplash.com/photo-1552674605-db6ffd4facb5?auto=format&fit=crop&w=1000&q=80',
      avatarUrl: 'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=300&q=80',
    },
    {
      name: 'Sousse Coastal Cyclists',
      slug: 'sousse-coastal-cyclists',
      description:
        'Structured weekend peloton rides along the Sahel coast (50-90 km). Join requests reviewed by captains.',
      city: 'Sousse',
      region: 'Sousse',
      country: 'Tunisia',
      sportId: cyclingSport?.id ?? null,
      sportType: 'RIDE' as const,
      privacy: ClubPrivacy.APPROVAL,
      isPrivate: true,
      coverUrl: 'https://images.unsplash.com/photo-1517649763962-0c623066013b?auto=format&fit=crop&w=1000&q=80',
      avatarUrl: 'https://images.unsplash.com/photo-1541625602330-2277a4c46182?auto=format&fit=crop&w=300&q=80',
    },
    {
      name: 'La Marsa Padel Elite',
      slug: 'marsa-padel-elite',
      description:
        'Invite-only competitive padel ladder, evening Americano sessions, and inter-club tournaments in La Marsa.',
      city: 'La Marsa',
      region: 'Tunis',
      country: 'Tunisia',
      sportId: padelSport?.id ?? null,
      sportType: 'PADEL' as const,
      privacy: ClubPrivacy.INVITE_ONLY,
      isPrivate: true,
      coverUrl: 'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=1000&q=80',
      avatarUrl: 'https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=300&q=80',
    },
  ];

  for (const clubData of demoClubs) {
    const club = await prisma.club.upsert({
      where: { slug: clubData.slug },
      update: {
        name: clubData.name,
        description: clubData.description,
        sportId: clubData.sportId,
        city: clubData.city,
        region: clubData.region,
        privacy: clubData.privacy,
        isPrivate: clubData.isPrivate,
      },
      create: {
        ...clubData,
        createdById: captain.id,
        memberCount: 1,
      },
    });

    await prisma.clubMember.upsert({
      where: { clubId_userId: { clubId: club.id, userId: captain.id } },
      update: { role: ClubRole.OWNER, status: ClubMemberStatus.ACTIVE },
      create: {
        clubId: club.id,
        userId: captain.id,
        role: ClubRole.OWNER,
        status: ClubMemberStatus.ACTIVE,
      },
    });

    const activeCount = await prisma.clubMember.count({
      where: { clubId: club.id, status: ClubMemberStatus.ACTIVE },
    });
    await prisma.club.update({
      where: { id: club.id },
      data: { memberCount: activeCount },
    });

    console.log(`  🏟️  Club: ${club.name} (${club.privacy}, slug=${club.slug})`);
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
