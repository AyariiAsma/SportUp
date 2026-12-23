import crypto from 'crypto';
import { FastifyInstance } from 'fastify';
import { deleteUserAndRelatedData } from '../../lib/userDeletion';
import {
  ClubCreationRequestStatus,
  ClubMemberStatus,
  ClubRole,
  ClubType,
  NotificationType,
  Prisma,
  UserRole,
} from '@prisma/client';
import {
  adminAssignClubAdminSchema,
  adminAuditLogQuerySchema,
  adminClubPolicySchema,
  adminClubQuerySchema,
  adminCreateClubSchema,
  adminCreateSportSchema,
  adminFeedbackQuerySchema,
  adminForcePasswordResetSchema,
  adminGrantPremiumSchema,
  adminMergeClubsSchema,
  adminRecalculatePointsSchema,
  adminReportQuerySchema,
  adminReviewClubRequestSchema,
  adminReviewReportSchema,
  adminSuspendUserSchema,
  adminUpdateClubSchema,
  adminUpdateSportSchema,
  adminUpdateUserRoleSchema,
  adminUserListQuerySchema,
  adminVoidPointsSchema,
  applyFeaturePresetSchema,
  calculateActivityPoints,
  FEATURE_MAP,
  FEATURE_PRESETS,
  FEATURE_REGISTRY,
  FeatureFlagState,
  FeatureKey,
  getDependentFeatures,
  isFeatureEnabled,
  normalizeSportScoringId,
  updateFeatureFlagSchema,
  updateFeedbackStatusSchema,
} from '@sportup/shared';
import { prisma } from '../../prisma/client';
import { requireAdmin, writeAuditLog } from '../../lib/requireAdmin';
import { invalidateFeatureFlagsCache } from '../../lib/featureFlags';
import { getMailDiagnosticStatus, sendPasswordResetEmail } from '../../lib/mailer';
import { ensureOfficialSportCommunity } from '../../lib/sportCommunitySync';
import {
  generateUniqueClubSlug,
  getClubCreationPolicy,
  normalizeClubPrivacy,
  setClubCreationPolicy,
} from '../../lib/clubHelpers';
import { resolveSportByIdOrName, sportSlugFromActivityType } from '../../lib/sportResolver';

const ADMIN_RATE_LIMIT = {
  max: 120,
  timeWindow: '1 minute',
};

function hashResetCode(userId: string, code: string): string {
  const secret = process.env.JWT_SECRET || 'dev-secret-change-me';
  return crypto.createHmac('sha256', secret).update(`${userId}:${code}`).digest('hex');
}

export async function adminRoutes(app: FastifyInstance) {
  // Enforce active DB-checked SUPER_ADMIN role & rate limit across all /admin/* endpoints
  app.addHook('preHandler', requireAdmin);
  app.addHook('onRoute', (routeOptions) => {
    routeOptions.config = {
      ...(routeOptions.config || {}),
      rateLimit: ADMIN_RATE_LIMIT,
    };
  });

  // ─── Diagnostics & Dashboard Stats ───────────────────────

  app.get('/diagnostics/mail', async (_request, reply) => {
    return reply.send({
      success: true,
      data: getMailDiagnosticStatus(),
    });
  });

  app.get('/stats', async (_request, reply) => {
    const [
      usersCount,
      activeUsersCount,
      suspendedUsersCount,
      activitiesCount,
      eventsCount,
      clubsCount,
      pendingReportsCount,
      postsCount,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { isActive: true } }),
      prisma.user.count({ where: { isActive: false } }),
      prisma.runSession.count(),
      prisma.event.count(),
      prisma.club.count(),
      prisma.report.count({ where: { status: 'PENDING' } }),
      prisma.post.count(),
    ]);

    return reply.send({
      success: true,
      data: {
        usersCount,
        activeUsersCount,
        suspendedUsersCount,
        activitiesCount,
        eventsCount,
        clubsCount,
        pendingReportsCount,
        postsCount,
      },
    });
  });

  // ─── Users Management ────────────────────────────────────

  app.get('/users', async (request, reply) => {
    const query = adminUserListQuerySchema.parse(request.query);
    const skip = (query.page - 1) * query.limit;

    const where: Prisma.UserWhereInput = {};
    if (query.role) where.role = query.role as UserRole;
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { username: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          name: true,
          username: true,
          role: true,
          isActive: true,
          isVerified: true,
          rankScore: true,
          totalDistanceKm: true,
          city: true,
          createdAt: true,
          lastSeenAt: true,
        },
      }),
    ]);

    return reply.send({
      success: true,
      data: {
        users,
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.ceil(total / query.limit),
        },
      },
    });
  });

  app.get('/users/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        name: true,
        username: true,
        role: true,
        isActive: true,
        isVerified: true,
        avatar: true,
        bio: true,
        city: true,
        region: true,
        country: true,
        runningLevel: true,
        rankScore: true,
        totalDistanceKm: true,
        createdAt: true,
        lastSeenAt: true,
        oauthAccounts: { select: { provider: true, email: true, createdAt: true } },
        _count: {
          select: {
            runSessions: true,
            posts: true,
            organizedEvents: true,
            clubMemberships: true,
            refreshTokens: true,
          },
        },
      },
    });

    if (!user) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    return reply.send({ success: true, data: user });
  });

  app.post('/users/:id/suspend', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };
    const body = adminSuspendUserSchema.parse(request.body || {});

    if (id === admin.id) {
      return reply.status(400).send({
        success: false,
        message: 'Cannot suspend your own admin account',
      });
    }

    const existing = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, role: true, isActive: true },
    });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.user.update({
        where: { id },
        data: {
          isActive: false,
          isOnline: false,
          tokenVersion: { increment: 1 },
        },
        select: { id: true, email: true, isActive: true, role: true },
      });

      await tx.refreshToken.deleteMany({ where: { userId: id } });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'SUSPEND_USER',
          targetType: 'USER',
          targetId: id,
          before: { isActive: existing.isActive },
          after: { isActive: next.isActive, reason: body.reason || null },
        },
        tx
      );

      return next;
    });

    return reply.send({ success: true, data: updated, message: 'User suspended' });
  });

  app.post('/users/:id/unsuspend', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };

    const existing = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, isActive: true },
    });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.user.update({
        where: { id },
        data: { isActive: true },
        select: { id: true, email: true, isActive: true, role: true },
      });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'UNSUSPEND_USER',
          targetType: 'USER',
          targetId: id,
          before: { isActive: existing.isActive },
          after: { isActive: next.isActive },
        },
        tx
      );

      return next;
    });

    return reply.send({ success: true, data: updated, message: 'User unsuspended' });
  });

  app.patch('/users/:id/role', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };
    const body = adminUpdateUserRoleSchema.parse(request.body);

    if (id === admin.id && body.role !== 'SUPER_ADMIN') {
      return reply.status(400).send({
        success: false,
        message: 'Cannot remove your own SUPER_ADMIN role',
      });
    }

    const existing = await prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true },
    });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.user.update({
        where: { id },
        data: { role: body.role as UserRole },
        select: { id: true, email: true, name: true, username: true, role: true },
      });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'CHANGE_USER_ROLE',
          targetType: 'USER',
          targetId: id,
          before: { role: existing.role },
          after: { role: next.role },
        },
        tx
      );

      return next;
    });

    return reply.send({ success: true, data: updated });
  });

  app.post('/users/:id/force-password-reset', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };
    const body = adminForcePasswordResetSchema.parse(request.body || {});

    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, name: true, passwordHash: true, tokenVersion: true },
    });
    if (!user) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = hashResetCode(user.id, code);

    await prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          codeHash,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
      });

      await tx.user.update({
        where: { id: user.id },
        data: { tokenVersion: { increment: 1 } },
      });

      await tx.refreshToken.deleteMany({ where: { userId: user.id } });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'FORCE_PASSWORD_RESET',
          targetType: 'USER',
          targetId: user.id,
          before: { tokenVersion: user.tokenVersion },
          after: { tokenVersion: user.tokenVersion + 1, emailDispatched: body.sendEmail },
        },
        tx
      );
    });

    let emailSent = false;
    if (body.sendEmail) {
      try {
        await sendPasswordResetEmail({
          to: user.email,
          name: user.name,
          code,
          locale: 'en',
          isGoogleOnly: !user.passwordHash,
          expiresInMinutes: 10,
        });
        emailSent = true;
      } catch (err: any) {
        app.log.warn(
          { errMessage: err?.message, userId: user.id },
          'Admin force-password-reset failed to dispatch email cleanly'
        );
      }
    }

    return reply.send({
      success: true,
      data: {
        sessionsInvalidated: true,
        emailSent,
      },
      message: 'All sessions invalidated and password reset code issued.',
    });
  });

  app.delete('/users/:id', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };

    if (id === admin.id) {
      return reply.status(400).send({
        success: false,
        message: 'Cannot delete your own admin account',
      });
    }

    const existing = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, username: true, role: true },
    });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    await prisma.$transaction(async (tx) => {
      await deleteUserAndRelatedData(tx, id);

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'DELETE_USER',
          targetType: 'USER',
          targetId: id,
          before: existing,
          after: null,
        },
        tx
      );
    });

    return reply.send({ success: true, message: 'User deleted' });
  });

  // ─── Clubs Management ────────────────────────────────────

  app.get('/clubs', async (request, reply) => {
    const query = adminClubQuerySchema.parse(request.query);
    const skip = (query.page - 1) * query.limit;

    const where: Prisma.ClubWhereInput = query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { city: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {};

    const [total, clubs] = await Promise.all([
      prisma.club.count({ where }),
      prisma.club.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          members: {
            where: { role: { in: [ClubRole.ADMIN, ClubRole.OWNER] } },
            include: {
              user: { select: { id: true, name: true, username: true, email: true } },
            },
          },
          _count: { select: { members: true, posts: true, challenges: true } },
        },
      }),
    ]);

    return reply.send({
      success: true,
      data: {
        clubs,
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.ceil(total / query.limit),
        },
      },
    });
  });

  app.post('/clubs', async (request, reply) => {
    const admin = request.adminUser;
    const body = adminCreateClubSchema.parse(request.body);

    const sportSlug = body.sportId || sportSlugFromActivityType(body.sportType);
    const resolvedSport = await resolveSportByIdOrName(prisma, sportSlug);
    const { privacy, isPrivate } = normalizeClubPrivacy({
      privacy: body.privacy,
      isPrivate: body.isPrivate,
    });
    const slug = await generateUniqueClubSlug(prisma, body.name);

    const club = await prisma.$transaction(async (tx) => {
      const created = await tx.club.create({
        data: {
          name: body.name,
          slug,
          type: (body.type as ClubType) ?? ClubType.LOCAL_CLUB,
          isOfficial: body.isOfficial ?? body.type === ClubType.SPORT_COMMUNITY,
          description: body.description,
          coverUrl: body.coverUrl,
          avatarUrl: body.avatarUrl,
          sportId: resolvedSport?.id || null,
          city: body.city,
          region: body.region,
          country: body.country,
          sportType: body.sportType as any,
          privacy,
          isPrivate,
          createdById: admin.id,
          memberCount: 1,
          members: {
            create: {
              userId: admin.id,
              role: ClubRole.OWNER,
              status: ClubMemberStatus.ACTIVE,
            },
          },
        },
        include: { sport: true, _count: { select: { members: true } } },
      });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'CREATE_CLUB',
          targetType: 'CLUB',
          targetId: created.id,
          before: null,
          after: { name: created.name, slug: created.slug, city: created.city, privacy: created.privacy },
        },
        tx
      );

      return created;
    });

    return reply.status(201).send({ success: true, data: club });
  });

  app.patch('/clubs/:id', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };
    const body = adminUpdateClubSchema.parse(request.body);

    const existing = await prisma.club.findUnique({ where: { id } });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Club not found' });
    }

    let nextSportId = existing.sportId;
    if (body.sportId) {
      const s = await resolveSportByIdOrName(prisma, body.sportId);
      if (s) nextSportId = s.id;
    }

    const privacyPatch =
      body.privacy !== undefined || body.isPrivate !== undefined
        ? normalizeClubPrivacy({
            privacy: body.privacy ?? existing.privacy,
            isPrivate: body.isPrivate,
          })
        : {};

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.club.update({
        where: { id },
        data: {
          name: body.name,
          description: body.description,
          coverUrl: body.coverUrl,
          avatarUrl: body.avatarUrl,
          sportId: nextSportId,
          city: body.city,
          region: body.region,
          country: body.country,
          sportType: body.sportType as any,
          ...privacyPatch,
        },
      });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'UPDATE_CLUB',
          targetType: 'CLUB',
          targetId: id,
          before: existing,
          after: next,
        },
        tx
      );

      return next;
    });

    return reply.send({ success: true, data: updated });
  });

  app.delete('/clubs/:id', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };

    const existing = await prisma.club.findUnique({ where: { id } });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Club not found' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.club.delete({ where: { id } });
      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'DELETE_CLUB',
          targetType: 'CLUB',
          targetId: id,
          before: existing,
          after: null,
        },
        tx
      );
    });

    return reply.send({ success: true, message: 'Club deleted' });
  });

  app.post('/clubs/:id/merge', async (request, reply) => {
    const admin = request.adminUser;
    const { id: sourceId } = request.params as { id: string };
    const body = adminMergeClubsSchema.parse(request.body);

    if (sourceId === body.targetClubId) {
      return reply.status(400).send({
        success: false,
        message: 'Source and target clubs must be different',
      });
    }

    const [source, target] = await Promise.all([
      prisma.club.findUnique({ where: { id: sourceId } }),
      prisma.club.findUnique({ where: { id: body.targetClubId } }),
    ]);
    if (!source || !target) {
      return reply.status(404).send({ success: false, message: 'Club not found' });
    }

    const mergedTarget = await prisma.$transaction(async (tx) => {
      const [sourceMembers, targetMembers] = await Promise.all([
        tx.clubMember.findMany({ where: { clubId: sourceId } }),
        tx.clubMember.findMany({ where: { clubId: target.id } }),
      ]);
      const targetUserSet = new Set(targetMembers.map((m) => m.userId));

      for (const m of sourceMembers) {
        if (!targetUserSet.has(m.userId)) {
          await tx.clubMember.create({
            data: {
              clubId: target.id,
              userId: m.userId,
              role: m.role === ClubRole.OWNER ? ClubRole.MEMBER : m.role,
              status: m.status,
              joinedAt: m.joinedAt,
            },
          });
        }
      }

      await Promise.all([
        tx.clubPost.updateMany({ where: { clubId: sourceId }, data: { clubId: target.id } }),
        tx.event.updateMany({ where: { clubId: sourceId }, data: { clubId: target.id } }),
        tx.post.updateMany({ where: { clubId: sourceId }, data: { clubId: target.id } }),
        tx.challenge.updateMany({ where: { clubId: sourceId }, data: { clubId: target.id } }),
        tx.partnerRequest.updateMany({ where: { clubId: sourceId }, data: { clubId: target.id } }),
      ]);

      await tx.club.delete({ where: { id: sourceId } });

      const activeCount = await tx.clubMember.count({
        where: { clubId: target.id, status: ClubMemberStatus.ACTIVE },
      });
      const updatedTarget = await tx.club.update({
        where: { id: target.id },
        data: { memberCount: activeCount },
      });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'MERGE_CLUBS',
          targetType: 'CLUB',
          targetId: target.id,
          before: { sourceClub: source, targetClub: target },
          after: updatedTarget,
        },
        tx
      );

      return updatedTarget;
    });

    return reply.send({ success: true, data: mergedTarget });
  });

  app.post('/clubs/:id/admins', async (request, reply) => {
    const admin = request.adminUser;
    const { id: clubId } = request.params as { id: string };
    const body = adminAssignClubAdminSchema.parse(request.body);

    const [club, targetUser] = await Promise.all([
      prisma.club.findUnique({ where: { id: clubId }, select: { id: true, name: true } }),
      prisma.user.findUnique({ where: { id: body.userId }, select: { id: true, name: true } }),
    ]);
    if (!club) return reply.status(404).send({ success: false, message: 'Club not found' });
    if (!targetUser) return reply.status(404).send({ success: false, message: 'User not found' });

    const existingMembership = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId, userId: body.userId } },
    });

    const member = await prisma.$transaction(async (tx) => {
      const upserted = await tx.clubMember.upsert({
        where: { clubId_userId: { clubId, userId: body.userId } },
        create: { clubId, userId: body.userId, role: ClubRole.ADMIN, status: ClubMemberStatus.ACTIVE },
        update: { role: ClubRole.ADMIN, status: ClubMemberStatus.ACTIVE },
      });

      const activeCount = await tx.clubMember.count({
        where: { clubId, status: ClubMemberStatus.ACTIVE },
      });
      await tx.club.update({ where: { id: clubId }, data: { memberCount: activeCount } });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'ASSIGN_CLUB_ADMIN',
          targetType: 'CLUB_MEMBER',
          targetId: `${clubId}:${body.userId}`,
          before: existingMembership ? { role: existingMembership.role } : null,
          after: { role: upserted.role },
        },
        tx
      );

      return upserted;
    });

    return reply.send({ success: true, data: member });
  });

  app.delete('/clubs/:id/admins/:userId', async (request, reply) => {
    const admin = request.adminUser;
    const { id: clubId, userId } = request.params as { id: string; userId: string };

    const existingMembership = await prisma.clubMember.findUnique({
      where: { clubId_userId: { clubId, userId } },
    });
    if (!existingMembership) {
      return reply.status(404).send({ success: false, message: 'Club membership not found' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.clubMember.update({
        where: { clubId_userId: { clubId, userId } },
        data: { role: ClubRole.MEMBER },
      });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'REMOVE_CLUB_ADMIN',
          targetType: 'CLUB_MEMBER',
          targetId: `${clubId}:${userId}`,
          before: { role: existingMembership.role },
          after: { role: next.role },
        },
        tx
      );

      return next;
    });

    return reply.send({ success: true, data: updated });
  });

  // ─── Club Creation Policy & Approval Requests ─────────────

  app.get('/club-policy', async (_request, reply) => {
    const policy = await getClubCreationPolicy(prisma);
    return reply.send({ success: true, data: { clubCreationPolicy: policy } });
  });

  app.patch('/club-policy', async (request, reply) => {
    const admin = request.adminUser;
    const body = adminClubPolicySchema.parse(request.body);
    const before = await getClubCreationPolicy(prisma);

    const updated = await prisma.$transaction(async (tx) => {
      const next = await setClubCreationPolicy(tx, body.clubCreationPolicy);
      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'UPDATE_CLUB_CREATION_POLICY',
          targetType: 'APP_SETTING',
          targetId: 'clubCreationPolicy',
          before: { clubCreationPolicy: before },
          after: { clubCreationPolicy: next },
        },
        tx
      );
      return next;
    });

    return reply.send({ success: true, data: { clubCreationPolicy: updated } });
  });

  app.get('/club-requests', async (request, reply) => {
    const status = (request.query as { status?: string })?.status;
    const requests = await prisma.clubCreationRequest.findMany({
      where: status ? { status: status as ClubCreationRequestStatus } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        requester: { select: { id: true, name: true, username: true, email: true } },
        sport: true,
      },
    });
    return reply.send({ success: true, data: requests });
  });

  app.post('/club-requests/:id/approve', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };
    const body = adminReviewClubRequestSchema.parse(request.body || {});

    const reqRow = await prisma.clubCreationRequest.findUnique({ where: { id } });
    if (!reqRow) {
      return reply.status(404).send({ success: false, message: 'Club request not found' });
    }
    if (reqRow.status !== ClubCreationRequestStatus.PENDING) {
      return reply.status(400).send({ success: false, message: 'Club request already reviewed' });
    }

    const slug = await generateUniqueClubSlug(prisma, reqRow.name);
    const { privacy, isPrivate } = normalizeClubPrivacy({ privacy: reqRow.privacy });

    const result = await prisma.$transaction(async (tx) => {
      const club = await tx.club.create({
        data: {
          name: reqRow.name,
          slug,
          description: reqRow.description,
          sportId: reqRow.sportId,
          city: reqRow.city,
          region: reqRow.region,
          avatarUrl: reqRow.avatarUrl,
          coverUrl: reqRow.coverUrl,
          privacy,
          isPrivate,
          createdById: reqRow.requesterId,
          memberCount: 1,
          members: {
            create: {
              userId: reqRow.requesterId,
              role: ClubRole.OWNER,
              status: ClubMemberStatus.ACTIVE,
            },
          },
        },
      });

      const updatedReq = await tx.clubCreationRequest.update({
        where: { id },
        data: {
          status: ClubCreationRequestStatus.APPROVED,
          reviewNote: body.note,
          reviewedById: admin.id,
          createdClubId: club.id,
        },
      });

      await tx.notification.create({
        data: {
          userId: reqRow.requesterId,
          type: NotificationType.CLUB_CREATION_APPROVED,
          title: `Club approved: ${club.name}`,
          body: `Your request to create "${club.name}" was approved! You are the club owner.`,
          data: { clubId: club.id, requestId: id },
        },
      });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'APPROVE_CLUB_REQUEST',
          targetType: 'CLUB_CREATION_REQUEST',
          targetId: id,
          before: { status: reqRow.status },
          after: { status: updatedReq.status, createdClubId: club.id },
        },
        tx
      );

      return { request: updatedReq, club };
    });

    return reply.send({ success: true, data: result });
  });

  app.post('/club-requests/:id/reject', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };
    const body = adminReviewClubRequestSchema.parse(request.body || {});

    const reqRow = await prisma.clubCreationRequest.findUnique({ where: { id } });
    if (!reqRow) {
      return reply.status(404).send({ success: false, message: 'Club request not found' });
    }
    if (reqRow.status !== ClubCreationRequestStatus.PENDING) {
      return reply.status(400).send({ success: false, message: 'Club request already reviewed' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.clubCreationRequest.update({
        where: { id },
        data: {
          status: ClubCreationRequestStatus.REJECTED,
          reviewNote: body.note,
          reviewedById: admin.id,
        },
      });

      await tx.notification.create({
        data: {
          userId: reqRow.requesterId,
          type: NotificationType.CLUB_CREATION_REJECTED,
          title: `Club request update`,
          body: `Your request to create "${reqRow.name}" was declined.${body.note ? ` Note: ${body.note}` : ''}`,
          data: { requestId: id },
        },
      });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'REJECT_CLUB_REQUEST',
          targetType: 'CLUB_CREATION_REQUEST',
          targetId: id,
          before: { status: reqRow.status },
          after: { status: next.status, note: body.note || null },
        },
        tx
      );

      return next;
    });

    return reply.send({ success: true, data: updated });
  });

  // ─── Sports Registry Management ──────────────────────────

  app.get('/sports', async (_request, reply) => {
    const sports = await prisma.sport.findMany({
      orderBy: [{ isActive: 'desc' }, { label: 'asc' }],
    });
    return reply.send({ success: true, data: sports });
  });

  app.post('/sports', async (request, reply) => {
    const admin = request.adminUser;
    const body = adminCreateSportSchema.parse(request.body);

    const existing = await prisma.sport.findUnique({ where: { name: body.name } });
    if (existing) {
      return reply.status(409).send({ success: false, message: 'Sport slug already exists' });
    }

    const created = await prisma.$transaction(async (tx) => {
      const sport = await tx.sport.create({
        data: {
          name: body.name,
          label: body.label,
          icon: body.icon,
          color: body.color,
          trackingMode: body.trackingMode,
          isActive: body.isActive,
        },
      });

      await ensureOfficialSportCommunity(tx, sport);

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'CREATE_SPORT',
          targetType: 'SPORT',
          targetId: sport.id,
          before: null,
          after: sport,
        },
        tx
      );

      return sport;
    });

    return reply.status(201).send({ success: true, data: created });
  });

  app.patch('/sports/:id', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };
    const body = adminUpdateSportSchema.parse(request.body);

    const existing = await prisma.sport.findUnique({ where: { id } });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Sport not found' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.sport.update({
        where: { id },
        data: {
          label: body.label,
          icon: body.icon,
          color: body.color,
          trackingMode: body.trackingMode,
          isActive: body.isActive,
        },
      });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'UPDATE_SPORT',
          targetType: 'SPORT',
          targetId: id,
          before: existing,
          after: next,
        },
        tx
      );

      return next;
    });

    return reply.send({ success: true, data: updated });
  });

  // ─── Content Moderation & Reports ────────────────────────

  app.get('/reports', async (request, reply) => {
    const query = adminReportQuerySchema.parse(request.query);
    const skip = (query.page - 1) * query.limit;

    const where: Prisma.ReportWhereInput = {};
    if (query.status) where.status = query.status as any;
    if (query.targetType) where.targetType = query.targetType as any;

    const [total, reports] = await Promise.all([
      prisma.report.count({ where }),
      prisma.report.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          reporter: { select: { id: true, name: true, username: true, email: true } },
        },
      }),
    ]);

    return reply.send({
      success: true,
      data: {
        reports,
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.ceil(total / query.limit),
        },
      },
    });
  });

  app.patch('/reports/:id', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };
    const body = adminReviewReportSchema.parse(request.body);

    const existing = await prisma.report.findUnique({ where: { id } });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Report not found' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.report.update({
        where: { id },
        data: { status: body.status as any },
      });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'REVIEW_REPORT',
          targetType: 'REPORT',
          targetId: id,
          before: { status: existing.status },
          after: { status: next.status, note: body.note || null },
        },
        tx
      );

      return next;
    });

    return reply.send({ success: true, data: updated });
  });

  app.delete('/reports/:id', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };

    const existing = await prisma.report.findUnique({ where: { id } });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Report not found' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.report.delete({ where: { id } });
      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'DELETE_REPORT',
          targetType: 'REPORT',
          targetId: id,
          before: existing,
          after: null,
        },
        tx
      );
    });

    return reply.send({ success: true, message: 'Report removed' });
  });

  app.delete('/posts/:id', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };

    const existing = await prisma.post.findUnique({
      where: { id },
      select: { id: true, authorId: true, content: true, sportId: true },
    });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Post not found' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.report.updateMany({
        where: { targetType: 'POST', targetId: id, status: 'PENDING' },
        data: { status: 'RESOLVED' },
      });
      await tx.post.delete({ where: { id } });
      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'DELETE_POST',
          targetType: 'POST',
          targetId: id,
          before: existing,
          after: null,
        },
        tx
      );
    });

    return reply.send({ success: true, message: 'Post deleted by admin' });
  });

  app.delete('/comments/:id', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };

    const existing = await prisma.comment.findUnique({
      where: { id },
      select: { id: true, authorId: true, postId: true, content: true },
    });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Comment not found' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.report.updateMany({
        where: { targetType: 'COMMENT', targetId: id, status: 'PENDING' },
        data: { status: 'RESOLVED' },
      });
      await tx.comment.delete({ where: { id } });
      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'DELETE_COMMENT',
          targetType: 'COMMENT',
          targetId: id,
          before: existing,
          after: null,
        },
        tx
      );
    });

    return reply.send({ success: true, message: 'Comment deleted by admin' });
  });

  app.delete('/events/:id', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };

    const existing = await prisma.event.findUnique({
      where: { id },
      select: { id: true, title: true, organizerId: true, sportId: true },
    });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Event not found' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.report.updateMany({
        where: { targetType: 'EVENT', targetId: id, status: 'PENDING' },
        data: { status: 'RESOLVED' },
      });
      await tx.event.delete({ where: { id } });
      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'DELETE_EVENT',
          targetType: 'EVENT',
          targetId: id,
          before: existing,
          after: null,
        },
        tx
      );
    });

    return reply.send({ success: true, message: 'Event deleted by admin' });
  });

  app.delete('/chat/messages/:id', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };

    const existing = await prisma.message.findUnique({
      where: { id },
      select: { id: true, conversationId: true, senderId: true, text: true },
    });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Message not found' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.report.updateMany({
        where: { targetType: 'MESSAGE', targetId: id, status: 'PENDING' },
        data: { status: 'RESOLVED' },
      });
      await tx.message.delete({ where: { id } });
      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'DELETE_CHAT_MESSAGE',
          targetType: 'MESSAGE',
          targetId: id,
          before: existing,
          after: null,
        },
        tx
      );
    });

    return reply.send({ success: true, message: 'Chat message deleted by admin' });
  });

  // ─── Points Ledger & Dry-Run Recalculation ───────────────

  app.get('/users/:id/points', async (request, reply) => {
    const { id } = request.params as { id: string };

    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, name: true, username: true, rankScore: true },
    });
    if (!user) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    const transactions = await prisma.pointsTransaction.findMany({
      where: { userId: id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        sport: { select: { id: true, name: true, label: true, color: true } },
      },
    });

    const totalsBySport: Record<string, { label: string; points: number }> = {};
    for (const tx of transactions) {
      if (tx.voidedAt) continue;
      const key = tx.sport.name;
      if (!totalsBySport[key]) {
        totalsBySport[key] = { label: tx.sport.label, points: 0 };
      }
      totalsBySport[key].points += tx.points;
    }

    return reply.send({
      success: true,
      data: {
        user,
        transactions,
        totalsBySport,
      },
    });
  });

  app.post('/points/transactions/:id/void', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };
    const body = adminVoidPointsSchema.parse(request.body);

    const existing = await prisma.pointsTransaction.findUnique({
      where: { id },
    });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Points transaction not found' });
    }
    if (existing.voidedAt) {
      return reply.status(400).send({ success: false, message: 'Transaction is already voided' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.pointsTransaction.update({
        where: { id },
        data: {
          voidedAt: new Date(),
          label: `${existing.label} [VOIDED: ${body.reason}]`,
        },
      });

      const activeSum = await tx.pointsTransaction.aggregate({
        where: { userId: existing.userId, voidedAt: null },
        _sum: { points: true },
      });
      const recomputedRankScore = Math.max(0, activeSum._sum.points || 0);

      await tx.user.update({
        where: { id: existing.userId },
        data: { rankScore: recomputedRankScore },
      });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'VOID_POINTS_TRANSACTION',
          targetType: 'POINTS_TRANSACTION',
          targetId: id,
          before: { points: existing.points, voidedAt: null, label: existing.label },
          after: {
            points: existing.points,
            voidedAt: next.voidedAt,
            reason: body.reason,
            recomputedRankScore,
          },
        },
        tx
      );

      return { transaction: next, recomputedRankScore };
    });

    return reply.send({ success: true, data: updated });
  });

  app.post('/points/recalculate-dry-run', async (request, reply) => {
    const admin = request.adminUser;
    const body = adminRecalculatePointsSchema.parse(request.body || {});

    const userFilter: Prisma.UserWhereInput = body.userId ? { id: body.userId } : {};
    const users = await prisma.user.findMany({
      where: userFilter,
      select: { id: true, username: true, rankScore: true },
      take: 200,
    });

    const previewDeltas: Array<{
      userId: string;
      username: string;
      currentPoints: number;
      simulatedActivityPoints: number;
      delta: number;
    }> = [];

    for (const u of users) {
      const [currentAgg, sessions] = await Promise.all([
        prisma.pointsTransaction.aggregate({
          where: { userId: u.id, voidedAt: null },
          _sum: { points: true },
        }),
        prisma.runSession.findMany({
          where: { userId: u.id, status: 'COMPLETED' },
          include: { sport: true },
        }),
      ]);

      let simulatedActivityPoints = 0;
      for (const s of sessions) {
        const canonicalSport = normalizeSportScoringId(s.sport?.name || s.sportType || 'running');
        const evalResult = calculateActivityPoints({
          sportId: canonicalSport,
          distanceKm: s.distanceKm,
          durationSec: s.durationSec,
          elevationGainM: s.elevationGainM,
          metadata: (s.metadata as Record<string, unknown> | null) || undefined,
          isPersonalRecord: false,
        });
        simulatedActivityPoints += evalResult.totalPoints;
      }

      const currentPoints = Math.max(0, currentAgg._sum.points || 0);
      if (currentPoints !== simulatedActivityPoints || body.userId) {
        previewDeltas.push({
          userId: u.id,
          username: u.username,
          currentPoints,
          simulatedActivityPoints,
          delta: simulatedActivityPoints - currentPoints,
        });
      }
    }

    await writeAuditLog({
      adminId: admin.id,
      action: 'POINTS_RECALCULATION_DRY_RUN',
      targetType: 'USER',
      targetId: body.userId || 'ALL',
      after: {
        usersScanned: users.length,
        changedUsersCount: previewDeltas.filter((d) => d.delta !== 0).length,
      },
    });

    return reply.send({
      success: true,
      data: {
        dryRun: true,
        usersScanned: users.length,
        previewDeltas,
      },
    });
  });

  // ─── Audit Log Viewer ────────────────────────────────────

  app.get('/audit-logs', async (request, reply) => {
    const query = adminAuditLogQuerySchema.parse(request.query);
    const skip = (query.page - 1) * query.limit;

    const where: Prisma.AuditLogWhereInput = {};
    if (query.action) where.action = { contains: query.action, mode: 'insensitive' };
    if (query.targetType) where.targetType = query.targetType;
    if (query.adminId) where.adminId = query.adminId;

    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          admin: { select: { id: true, name: true, username: true, email: true } },
        },
      }),
    ]);

    return reply.send({
      success: true,
      data: {
        logs,
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.ceil(total / query.limit),
        },
      },
    });
  });

  // ─── Feedback & Bug Report Admin Inbox ───────────────────

  app.get('/feedback', async (request, reply) => {
    const query = adminFeedbackQuerySchema.parse(request.query);
    const skip = (query.page - 1) * query.limit;

    const where: Prisma.AppFeedbackWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.category) where.category = query.category;

    const [total, items] = await Promise.all([
      prisma.appFeedback.count({ where }),
      prisma.appFeedback.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, name: true, username: true, email: true } },
        },
      }),
    ]);

    return reply.send({
      success: true,
      data: {
        items,
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.ceil(total / query.limit),
        },
      },
    });
  });

  app.patch('/feedback/:id', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };
    const body = updateFeedbackStatusSchema.parse(request.body);

    const existing = await prisma.appFeedback.findUnique({ where: { id } });
    if (!existing) {
      return reply.status(404).send({ success: false, message: 'Feedback item not found' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.appFeedback.update({
        where: { id },
        data: {
          status: body.status,
          adminNotes: body.adminNotes !== undefined ? body.adminNotes : existing.adminNotes,
        },
      });
      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'UPDATE_FEEDBACK_STATUS',
          targetType: 'FEEDBACK',
          targetId: id,
          before: { status: existing.status, adminNotes: existing.adminNotes },
          after: { status: next.status, adminNotes: next.adminNotes },
        },
        tx
      );
      return next;
    });

    return reply.send({ success: true, data: updated });
  });

  // ─── Complimentary Optional Premium Grant / Revoke ───────
  app.post('/users/:id/premium', async (request, reply) => {
    const admin = request.adminUser;
    const { id } = request.params as { id: string };
    const body = adminGrantPremiumSchema.parse(request.body);

    const target = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!target) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    const existing = await prisma.userSubscription.findUnique({ where: { userId: id } });
    const nextExpires = body.expiresAt ? new Date(body.expiresAt) : null;

    const updated = await prisma.$transaction(async (tx) => {
      const sub = await tx.userSubscription.upsert({
        where: { userId: id },
        create: {
          userId: id,
          tier: body.tier,
          provider: body.tier === 'PREMIUM' ? 'ADMIN_GRANT' : 'NONE',
          entitlementId: body.tier === 'PREMIUM' ? 'pro' : null,
          expiresAt: body.tier === 'PREMIUM' ? nextExpires : null,
          willRenew: false,
        },
        update: {
          tier: body.tier,
          provider: body.tier === 'PREMIUM' ? 'ADMIN_GRANT' : 'NONE',
          entitlementId: body.tier === 'PREMIUM' ? 'pro' : null,
          expiresAt: body.tier === 'PREMIUM' ? nextExpires : null,
          willRenew: false,
        },
      });
      await writeAuditLog(
        {
          adminId: admin.id,
          action: body.tier === 'PREMIUM' ? 'GRANT_PREMIUM' : 'REVOKE_PREMIUM',
          targetType: 'USER',
          targetId: id,
          before: existing ? { tier: existing.tier, provider: existing.provider } : { tier: 'FREE' },
          after: { tier: sub.tier, provider: sub.provider, reason: body.reason },
        },
        tx
      );
      return sub;
    });

    return reply.send({ success: true, data: updated });
  });

  // ─── Feature Flags Management ────────────────────────────

  app.get('/features', async (_request, reply) => {
    const [
      rows,
      clubsCount,
      eventsCount,
      postsCount,
      challengesCount,
      partnersCount,
      goalsCount,
      feedbackCount,
      routesCount,
      kudosCount,
      conversationsCount,
      premiumCount,
    ] = await Promise.all([
      prisma.featureFlag.findMany({ orderBy: { key: 'asc' } }),
      prisma.club.count(),
      prisma.event.count(),
      prisma.post.count(),
      prisma.challenge.count(),
      prisma.partnerRequest.count(),
      prisma.athleteGoal.count(),
      prisma.appFeedback.count(),
      prisma.customRoute.count(),
      prisma.activityKudos.count(),
      prisma.conversation.count(),
      prisma.userSubscription.count({ where: { tier: 'PREMIUM' } }),
    ]);

    const rowMap = new Map(rows.map((r) => [r.key, r]));
    const flagInputMap: Record<string, FeatureFlagState> = {};
    for (const row of rows) {
      flagInputMap[row.key] = {
        key: row.key,
        enabled: row.enabled,
        rolloutPercent: row.rolloutPercent,
        allowUserIds: row.allowUserIds ?? [],
        denyUserIds: row.denyUserIds ?? [],
        updatedBy: row.updatedBy,
        updatedAt: row.updatedAt,
        note: row.note,
      };
    }

    const usageByKey: Partial<Record<FeatureKey, number>> = {
      clubs: clubsCount,
      events: eventsCount,
      feed: postsCount,
      challenges: challengesCount,
      partners: partnersCount,
      goals: goalsCount,
      feedbackInbox: feedbackCount,
      routeBuilder: routesCount,
      kudos: kudosCount,
      chat: conversationsCount,
      premium: premiumCount,
    };

    const data = FEATURE_REGISTRY.map((def) => {
      const row = rowMap.get(def.key);
      const { hardDependents, softDependents } = getDependentFeatures(def.key);
      return {
        ...def,
        enabled: row ? row.enabled : def.defaultEnabled,
        rolloutPercent: row ? row.rolloutPercent : 100,
        allowUserIds: row ? row.allowUserIds : [],
        denyUserIds: row ? row.denyUserIds : [],
        updatedBy: row?.updatedBy ?? null,
        updatedAt: row?.updatedAt ?? null,
        note: row?.note ?? null,
        resolvedDefault: isFeatureEnabled(def.key, flagInputMap, null),
        hardDependents,
        softDependents,
        usageCount: usageByKey[def.key] ?? null,
      };
    });

    return reply.send({ success: true, data, presets: FEATURE_PRESETS });
  });

  app.patch<{ Params: { key: string } }>('/features/:key', async (request, reply) => {
    const admin = request.adminUser;
    const { key } = request.params;
    const def = FEATURE_MAP[key as FeatureKey];
    if (!def) {
      return reply.status(404).send({ success: false, message: `Unknown feature flag: ${key}` });
    }

    const body = updateFeatureFlagSchema.parse(request.body);

    if (def.lockedOn) {
      const tryingToDisable =
        body.enabled === false ||
        (body.rolloutPercent !== undefined && body.rolloutPercent < 100) ||
        (body.denyUserIds !== undefined && body.denyUserIds.length > 0);
      if (tryingToDisable) {
        return reply.status(400).send({
          success: false,
          code: 'LOCKED_FEATURE',
          message: `Feature "${def.key}" is locked on for core auth/safety and cannot be disabled`,
        });
      }
    }

    const existing = await prisma.featureFlag.findUnique({ where: { key: def.key } });
    const beforeState = existing
      ? {
          enabled: existing.enabled,
          rolloutPercent: existing.rolloutPercent,
          allowUserIds: existing.allowUserIds,
          denyUserIds: existing.denyUserIds,
          note: existing.note,
        }
      : {
          enabled: def.defaultEnabled,
          rolloutPercent: 100,
          allowUserIds: [],
          denyUserIds: [],
          note: null,
        };

    const nextEnabled = def.lockedOn ? true : (body.enabled ?? beforeState.enabled);
    const nextRollout = def.lockedOn ? 100 : (body.rolloutPercent ?? beforeState.rolloutPercent);
    const nextAllow = body.allowUserIds ?? beforeState.allowUserIds;
    const nextDeny = def.lockedOn ? [] : (body.denyUserIds ?? beforeState.denyUserIds);
    const nextNote = body.note !== undefined ? body.note : beforeState.note;

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.featureFlag.upsert({
        where: { key: def.key },
        create: {
          key: def.key,
          enabled: nextEnabled,
          rolloutPercent: nextRollout,
          allowUserIds: nextAllow,
          denyUserIds: nextDeny,
          updatedBy: admin.id,
          note: nextNote,
        },
        update: {
          enabled: nextEnabled,
          rolloutPercent: nextRollout,
          allowUserIds: nextAllow,
          denyUserIds: nextDeny,
          updatedBy: admin.id,
          note: nextNote,
        },
      });

      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'UPDATE_FEATURE_FLAG',
          targetType: 'FEATURE_FLAG',
          targetId: def.key,
          before: beforeState,
          after: {
            enabled: row.enabled,
            rolloutPercent: row.rolloutPercent,
            allowUserIds: row.allowUserIds,
            denyUserIds: row.denyUserIds,
            note: row.note,
          },
        },
        tx
      );

      return row;
    });

    invalidateFeatureFlagsCache();

    const { hardDependents, softDependents } = getDependentFeatures(def.key);
    const isTurningOff = !updated.enabled || updated.rolloutPercent === 0;

    return reply.send({
      success: true,
      data: updated,
      warnings:
        isTurningOff && (hardDependents.length > 0 || softDependents.length > 0)
          ? {
              hardDependents,
              softDependents,
              message:
                hardDependents.length > 0
                  ? `Disabling "${def.key}" also disables hard dependents: ${hardDependents.join(', ')}`
                  : `Disabling "${def.key}" hides sub-sections in soft dependents: ${softDependents.join(', ')}`,
            }
          : null,
    });
  });

  app.post('/features/preset', async (request, reply) => {
    const admin = request.adminUser;
    const body = applyFeaturePresetSchema.parse(request.body);
    const presetMap = FEATURE_PRESETS[body.preset];

    const existingRows = await prisma.featureFlag.findMany({ orderBy: { key: 'asc' } });
    const beforeSummary = Object.fromEntries(existingRows.map((r) => [r.key, r.enabled]));

    const updatedRows = await prisma.$transaction(async (tx) => {
      const results = [];
      for (const def of FEATURE_REGISTRY) {
        const nextEnabled = def.lockedOn ? true : Boolean(presetMap[def.key]);
        const row = await tx.featureFlag.upsert({
          where: { key: def.key },
          create: {
            key: def.key,
            enabled: nextEnabled,
            rolloutPercent: 100,
            allowUserIds: [],
            denyUserIds: [],
            updatedBy: admin.id,
            note: body.note ?? `Preset: ${body.preset}`,
          },
          update: {
            enabled: nextEnabled,
            rolloutPercent: 100,
            updatedBy: admin.id,
            ...(body.note !== undefined ? { note: body.note } : {}),
          },
        });
        results.push(row);
      }

      const afterSummary = Object.fromEntries(results.map((r) => [r.key, r.enabled]));
      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'APPLY_FEATURE_PRESET',
          targetType: 'FEATURE_FLAG',
          targetId: body.preset,
          before: beforeSummary,
          after: afterSummary,
        },
        tx
      );

      return results;
    });

    invalidateFeatureFlagsCache();

    return reply.send({
      success: true,
      preset: body.preset,
      data: updatedRows,
    });
  });

  app.post('/features/reset', async (request, reply) => {
    const admin = request.adminUser;
    const existingRows = await prisma.featureFlag.findMany({ orderBy: { key: 'asc' } });
    const beforeSummary = Object.fromEntries(existingRows.map((r) => [r.key, r.enabled]));

    const resetRows = await prisma.$transaction(async (tx) => {
      const results = [];
      for (const def of FEATURE_REGISTRY) {
        const row = await tx.featureFlag.upsert({
          where: { key: def.key },
          create: {
            key: def.key,
            enabled: def.defaultEnabled,
            rolloutPercent: 100,
            allowUserIds: [],
            denyUserIds: [],
            updatedBy: admin.id,
            note: null,
          },
          update: {
            enabled: def.defaultEnabled,
            rolloutPercent: 100,
            allowUserIds: [],
            denyUserIds: [],
            updatedBy: admin.id,
            note: null,
          },
        });
        results.push(row);
      }

      const afterSummary = Object.fromEntries(results.map((r) => [r.key, r.enabled]));
      await writeAuditLog(
        {
          adminId: admin.id,
          action: 'RESET_FEATURE_FLAGS',
          targetType: 'FEATURE_FLAG',
          targetId: 'ALL',
          before: beforeSummary,
          after: afterSummary,
        },
        tx
      );

      return results;
    });

    invalidateFeatureFlagsCache();

    return reply.send({
      success: true,
      data: resetRows,
    });
  });
}
