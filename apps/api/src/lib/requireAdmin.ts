import { prisma } from '../prisma/client';
import { Prisma, UserRole } from '@prisma/client';

export interface AdminUserContext {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

/**
 * Fastify preHandler enforcing a live database check for active SUPER_ADMIN role.
 */
export async function requireAdmin(request: any, reply: any): Promise<void> {
  try {
    await request.jwtVerify();
  } catch {
    return reply.status(401).send({
      success: false,
      message: 'Unauthorized',
    });
  }

  const payload = request.user as { id?: string; tokenVersion?: number };
  if (!payload?.id) {
    return reply.status(401).send({
      success: false,
      message: 'Unauthorized',
    });
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: payload.id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      tokenVersion: true,
    },
  });

  if (!dbUser || (payload.tokenVersion ?? 0) !== dbUser.tokenVersion) {
    return reply.status(401).send({
      success: false,
      message: 'Session expired. Please log in again.',
    });
  }

  if (!dbUser.isActive) {
    return reply.status(403).send({
      success: false,
      message: 'Account has been suspended',
    });
  }

  if (dbUser.role !== UserRole.SUPER_ADMIN) {
    return reply.status(403).send({
      success: false,
      message: 'Forbidden: Super Admin access required',
    });
  }

  request.adminUser = {
    id: dbUser.id,
    email: dbUser.email,
    name: dbUser.name,
    role: dbUser.role,
  } satisfies AdminUserContext;
}

export interface AuditEntryInput {
  adminId: string;
  action: string;
  targetType: string;
  targetId: string;
  before?: unknown;
  after?: unknown;
}

export async function writeAuditLog(
  entry: AuditEntryInput,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<void> {
  await db.auditLog.create({
    data: {
      adminId: entry.adminId,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      before: entry.before === undefined ? undefined : (entry.before as any),
      after: entry.after === undefined ? undefined : (entry.after as any),
    },
  });
}
