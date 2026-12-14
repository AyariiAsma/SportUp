import { ClubMemberStatus, ClubPrivacy, ClubRole, PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

export async function ensureDemoClubsSeeded(db: PrismaClient): Promise<number> {
  await db.appSetting.upsert({
    where: { key: 'clubCreationPolicy' },
    update: {},
    create: { key: 'clubCreationPolicy', value: 'LOCAL_CLUBS_OPEN' },
  });

  const existingCount = await db.club.count({
    where: {
      slug: {
        in: ['tunis-morning-runners', 'sousse-coastal-cyclists', 'marsa-padel-elite'],
      },
    },
  });
  if (existingCount === 3) {
    return 0;
  }

  const seedPasswordHash = await bcrypt.hash('SportUpDemo2026!', 10);
  const captain = await db.user.upsert({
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
    db.sport.findUnique({ where: { name: 'running' } }),
    db.sport.findUnique({ where: { name: 'cycling' } }),
    db.sport.findUnique({ where: { name: 'padel' } }),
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
      coverUrl:
        'https://images.unsplash.com/photo-1552674605-db6ffd4facb5?auto=format&fit=crop&w=1000&q=80',
      avatarUrl:
        'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=300&q=80',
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
      coverUrl:
        'https://images.unsplash.com/photo-1517649763962-0c623066013b?auto=format&fit=crop&w=1000&q=80',
      avatarUrl:
        'https://images.unsplash.com/photo-1541625602330-2277a4c46182?auto=format&fit=crop&w=300&q=80',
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
      coverUrl:
        'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=1000&q=80',
      avatarUrl:
        'https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=300&q=80',
    },
  ];

  let seededCount = 0;
  for (const clubData of demoClubs) {
    const club = await db.club.upsert({
      where: { slug: clubData.slug },
      update: {},
      create: {
        ...clubData,
        createdById: captain.id,
        memberCount: 1,
      },
    });

    await db.clubMember.upsert({
      where: { clubId_userId: { clubId: club.id, userId: captain.id } },
      update: {},
      create: {
        clubId: club.id,
        userId: captain.id,
        role: ClubRole.OWNER,
        status: ClubMemberStatus.ACTIVE,
      },
    });

    const activeCount = await db.clubMember.count({
      where: { clubId: club.id, status: ClubMemberStatus.ACTIVE },
    });
    await db.club.update({
      where: { id: club.id },
      data: { memberCount: activeCount },
    });
    seededCount += 1;
  }

  return seededCount;
}
