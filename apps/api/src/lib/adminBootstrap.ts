import { PrismaClient, UserRole } from '@prisma/client';

/**
 * Parses comma-separated ADMIN_EMAILS environment variable into normalized lowercase emails.
 */
export function getConfiguredAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS || '';
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    )
  );
}

export function isBootstrapAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return getConfiguredAdminEmails().includes(normalized);
}

/**
 * Promotes any existing active users listed in ADMIN_EMAILS to SUPER_ADMIN.
 * Safe and idempotent on server startup.
 */
export async function bootstrapAdminsFromEnv(db: PrismaClient): Promise<number> {
  const emails = getConfiguredAdminEmails();
  if (emails.length === 0) return 0;

  let promoted = 0;
  for (const email of emails) {
    const res = await db.user.updateMany({
      where: {
        email: { equals: email, mode: 'insensitive' },
        role: { not: UserRole.SUPER_ADMIN },
      },
      data: { role: UserRole.SUPER_ADMIN },
    });
    promoted += res.count;
  }
  return promoted;
}
