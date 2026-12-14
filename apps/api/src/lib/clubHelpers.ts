import {
  ClubMemberStatus,
  ClubPrivacy,
  ClubRole,
  NotificationType,
  Prisma,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import { ClubCreationPolicy } from '@sportup/shared';

type DbClient = Prisma.TransactionClient | PrismaClient;

const MANAGER_ROLES: ClubRole[] = [
  ClubRole.OWNER,
  ClubRole.CLUB_ADMIN,
  ClubRole.ADMIN,
  ClubRole.MODERATOR,
];

const ADMIN_ROLES: ClubRole[] = [ClubRole.OWNER, ClubRole.CLUB_ADMIN, ClubRole.ADMIN];

export function hasClubAdminRole(role?: ClubRole | null): boolean {
  return Boolean(role && ADMIN_ROLES.includes(role));
}

export function hasClubManagerRole(role?: ClubRole | null): boolean {
  return Boolean(role && MANAGER_ROLES.includes(role));
}

export function slugifyClubName(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'club';
}

export async function generateUniqueClubSlug(
  db: DbClient,
  name: string,
  preferredSlug?: string
): Promise<string> {
  const base = slugifyClubName(preferredSlug || name);
  const existing = await db.club.findUnique({ where: { slug: base }, select: { id: true } });
  if (!existing) return base;

  for (let i = 2; i <= 20; i++) {
    const candidate = `${base}-${i}`;
    const conflict = await db.club.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!conflict) return candidate;
  }

  return `${base}-${Date.now().toString(36)}`;
}

export function normalizeClubPrivacy(input: {
  privacy?: ClubPrivacy | string;
  isPrivate?: boolean;
}): { privacy: ClubPrivacy; isPrivate: boolean } {
  if (input.privacy === ClubPrivacy.INVITE_ONLY) {
    return { privacy: ClubPrivacy.INVITE_ONLY, isPrivate: true };
  }
  if (input.privacy === ClubPrivacy.APPROVAL) {
    return { privacy: ClubPrivacy.APPROVAL, isPrivate: true };
  }
  if (input.privacy === ClubPrivacy.OPEN) {
    return { privacy: ClubPrivacy.OPEN, isPrivate: false };
  }
  const priv = input.isPrivate ? ClubPrivacy.APPROVAL : ClubPrivacy.OPEN;
  return { privacy: priv, isPrivate: Boolean(input.isPrivate) };
}

export async function getClubCreationPolicy(
  db: DbClient
): Promise<'LOCAL_CLUBS_OPEN' | 'ADMIN_ONLY' | 'ANY_USER_WITH_APPROVAL'> {
  const row = await db.appSetting.findUnique({ where: { key: 'clubCreationPolicy' } });
  if (
    row &&
    (row.value === 'LOCAL_CLUBS_OPEN' ||
      row.value === 'ANY_USER_WITH_APPROVAL' ||
      row.value === 'ADMIN_ONLY')
  ) {
    return row.value;
  }
  const envVal = process.env.CLUB_CREATION_POLICY;
  if (envVal === 'ADMIN_ONLY' || envVal === 'ANY_USER_WITH_APPROVAL') return envVal;
  return ClubCreationPolicy.LOCAL_CLUBS_OPEN;
}

export async function setClubCreationPolicy(
  db: DbClient,
  policy: 'LOCAL_CLUBS_OPEN' | 'ADMIN_ONLY' | 'ANY_USER_WITH_APPROVAL'
): Promise<'LOCAL_CLUBS_OPEN' | 'ADMIN_ONLY' | 'ANY_USER_WITH_APPROVAL'> {
  await db.appSetting.upsert({
    where: { key: 'clubCreationPolicy' },
    create: { key: 'clubCreationPolicy', value: policy },
    update: { value: policy },
  });
  return policy;
}

export async function canViewPrivateClubContent(
  db: DbClient,
  club: { id: string; privacy: ClubPrivacy; isPrivate?: boolean },
  userId?: string | null
): Promise<boolean> {
  if (club.privacy === ClubPrivacy.OPEN && !club.isPrivate) return true;
  if (!userId) return false;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  if (user?.role === UserRole.SUPER_ADMIN) return true;

  const membership = await db.clubMember.findUnique({
    where: { clubId_userId: { clubId: club.id, userId } },
    select: { status: true },
  });
  return membership?.status === ClubMemberStatus.ACTIVE;
}

export async function notifyClubManagers(
  db: DbClient,
  clubId: string,
  payload: { type: NotificationType; title: string; body: string; data?: Record<string, unknown> },
  excludeUserId?: string
): Promise<void> {
  const managers = await db.clubMember.findMany({
    where: {
      clubId,
      status: ClubMemberStatus.ACTIVE,
      role: { in: MANAGER_ROLES },
      ...(excludeUserId ? { userId: { not: excludeUserId } } : {}),
    },
    select: { userId: true },
  });
  if (managers.length === 0) return;
  await db.notification.createMany({
    data: managers.map((m) => ({
      userId: m.userId,
      type: payload.type,
      title: payload.title,
      body: payload.body,
      data: (payload.data || {}) as Prisma.InputJsonValue,
    })),
  });
}

export async function notifyActiveClubMembers(
  db: DbClient,
  clubId: string,
  payload: { type: NotificationType; title: string; body: string; data?: Record<string, unknown> },
  excludeUserId?: string
): Promise<void> {
  const members = await db.clubMember.findMany({
    where: {
      clubId,
      status: ClubMemberStatus.ACTIVE,
      ...(excludeUserId ? { userId: { not: excludeUserId } } : {}),
    },
    select: { userId: true },
  });
  if (members.length === 0) return;
  await db.notification.createMany({
    data: members.map((m) => ({
      userId: m.userId,
      type: payload.type,
      title: payload.title,
      body: payload.body,
      data: (payload.data || {}) as Prisma.InputJsonValue,
    })),
  });
}

export function buildPublicClubVisibilityCondition(userId?: string | null) {
  return {
    OR: [
      { clubId: null },
      { club: { privacy: ClubPrivacy.OPEN, isPrivate: false } },
      ...(userId
        ? [
            {
              club: {
                members: {
                  some: { userId, status: ClubMemberStatus.ACTIVE },
                },
              },
            },
          ]
        : []),
    ],
  };
}
