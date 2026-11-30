import { FastifyInstance } from 'fastify';
import { prisma } from '../../prisma/client';
import {
  blockUserSchema,
  buildDirectChatKey,
  canManageGroupMembers,
  createDirectChatSchema,
  createGroupChatSchema,
  messageHistoryQuerySchema,
  sendMessageSchema,
  updateGroupMembersSchema,
} from '@sportup/shared';
import { sendExpoPushBatch } from '../../lib/push';

// In-memory active WebSocket connections keyed by userId
const userSockets = new Map<string, Set<any>>();

function addSocket(userId: string, socket: any) {
  let set = userSockets.get(userId);
  if (!set) {
    set = new Set();
    userSockets.set(userId, set);
  }
  set.add(socket);
}

function removeSocket(userId: string, socket: any) {
  const set = userSockets.get(userId);
  if (!set) return;
  set.delete(socket);
  if (set.size === 0) userSockets.delete(userId);
}

export function broadcastToUsers(userIds: string[], event: Record<string, unknown>) {
  const payload = JSON.stringify(event);
  for (const uid of userIds) {
    const sockets = userSockets.get(uid);
    if (!sockets) continue;
    for (const sock of sockets) {
      try {
        if (sock.readyState === 1) sock.send(payload);
      } catch {
        // Ignore broken socket
      }
    }
  }
}

export async function chatRoutes(app: FastifyInstance) {
  // ─── WebSocket Gateway (/api/v1/chat/ws?token=...) ─────
  app.get('/ws', { websocket: true }, async (connection: any, request) => {
    const socket = connection.socket ?? connection;
    const token = (request.query as { token?: string })?.token;
    if (!token) {
      socket.close(4001, 'Missing token');
      return;
    }

    let userId: string;
    try {
      const decoded = app.jwt.verify<{ id: string }>(token);
      userId = decoded.id;
    } catch {
      socket.close(4001, 'Invalid token');
      return;
    }

    addSocket(userId, socket);
    socket.send(JSON.stringify({ type: 'connected', userId }));

    socket.on('message', async (raw: Buffer | string) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (!msg?.conversationId) return;

        const membership = await prisma.conversationMember.findUnique({
          where: {
            conversationId_userId: { conversationId: msg.conversationId, userId },
          },
        });
        if (!membership) return;

        const members = await prisma.conversationMember.findMany({
          where: { conversationId: msg.conversationId },
          select: { userId: true },
        });
        const recipientIds = members.map((m) => m.userId).filter((id) => id !== userId);

        if (msg.type === 'typing') {
          broadcastToUsers(recipientIds, {
            type: 'typing',
            conversationId: msg.conversationId,
            userId,
            isTyping: Boolean(msg.isTyping),
          });
        } else if (msg.type === 'read') {
          const now = new Date();
          await prisma.conversationMember.update({
            where: {
              conversationId_userId: { conversationId: msg.conversationId, userId },
            },
            data: { lastReadAt: now },
          });
          broadcastToUsers(recipientIds, {
            type: 'read',
            conversationId: msg.conversationId,
            userId,
            lastReadAt: now.toISOString(),
          });
        }
      } catch {
        // Ignore malformed payloads
      }
    });

    socket.on('close', () => {
      removeSocket(userId, socket);
    });
  });

  // ─── List Conversations ────────────────────────────────
  app.get('/conversations', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };

    const memberships = await prisma.conversationMember.findMany({
      where: { userId },
      include: {
        conversation: {
          include: {
            members: {
              include: {
                user: {
                  select: { id: true, name: true, username: true, avatar: true, isOnline: true },
                },
              },
            },
            messages: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              include: {
                sender: { select: { id: true, name: true, username: true } },
              },
            },
          },
        },
      },
      orderBy: { conversation: { updatedAt: 'desc' } },
    });

    const data = await Promise.all(
      memberships.map(async (m) => {
        const unreadCount = await prisma.message.count({
          where: {
            conversationId: m.conversationId,
            senderId: { not: userId },
            createdAt: { gt: m.lastReadAt },
          },
        });
        return {
          ...m.conversation,
          myRole: m.role,
          muted: m.muted,
          lastReadAt: m.lastReadAt,
          unreadCount,
          lastMessage: m.conversation.messages[0] ?? null,
          messages: undefined,
        };
      })
    );

    return reply.send({ success: true, data });
  });

  // ─── Get or Create Direct Chat (Deduplicated) ──────────
  app.post('/direct', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const { targetUserId } = createDirectChatSchema.parse(request.body);

    if (targetUserId === userId) {
      return reply.status(400).send({ success: false, message: 'Cannot chat with yourself' });
    }

    const blocked = await prisma.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: targetUserId },
          { blockerId: targetUserId, blockedId: userId },
        ],
      },
    });
    if (blocked) {
      return reply.status(403).send({ success: false, message: 'Messaging unavailable (blocked)' });
    }

    const directKey = buildDirectChatKey(userId, targetUserId);
    const existing = await prisma.conversation.findUnique({
      where: { directKey },
      include: {
        members: {
          include: {
            user: { select: { id: true, name: true, username: true, avatar: true, isOnline: true } },
          },
        },
      },
    });

    if (existing) {
      return reply.send({ success: true, data: existing });
    }

    const created = await prisma.conversation.create({
      data: {
        type: 'DIRECT',
        directKey,
        members: {
          create: [
            { userId, role: 'MEMBER' },
            { userId: targetUserId, role: 'MEMBER' },
          ],
        },
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, name: true, username: true, avatar: true, isOnline: true } },
          },
        },
      },
    });

    return reply.status(201).send({ success: true, data: created });
  });

  // ─── Create Group Chat ─────────────────────────────────
  app.post('/group', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = createGroupChatSchema.parse(request.body);

    const uniqueMembers = Array.from(new Set(body.memberIds.filter((id) => id !== userId)));
    const created = await prisma.conversation.create({
      data: {
        type: 'GROUP',
        title: body.title,
        avatar: body.avatar,
        members: {
          create: [
            { userId, role: 'ADMIN' },
            ...uniqueMembers.map((uid) => ({ userId: uid, role: 'MEMBER' as const })),
          ],
        },
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, name: true, username: true, avatar: true, isOnline: true } },
          },
        },
      },
    });

    return reply.status(201).send({ success: true, data: created });
  });

  // ─── Add Group Members (Admin Only) ────────────────────
  app.post('/group/:id/members', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };
    const { userIds } = updateGroupMembersSchema.parse(request.body);

    const conv = await prisma.conversation.findUnique({ where: { id } });
    if (!conv) return reply.status(404).send({ success: false, message: 'Conversation not found' });

    const actor = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: id, userId } },
    });
    if (!canManageGroupMembers(conv.type as any, actor?.role as any)) {
      return reply.status(403).send({ success: false, message: 'Only group admins can add members' });
    }

    await prisma.conversationMember.createMany({
      data: userIds.map((uid) => ({ conversationId: id, userId: uid, role: 'MEMBER' })),
      skipDuplicates: true,
    });

    return reply.send({ success: true });
  });

  // ─── Remove Member (Admin Only) or Leave Group ─────────
  app.delete('/group/:id/members/:targetId', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id, targetId } = request.params as { id: string; targetId: string };
    const { id: userId } = request.user as { id: string };

    const conv = await prisma.conversation.findUnique({ where: { id } });
    if (!conv) return reply.status(404).send({ success: false, message: 'Not found' });

    if (targetId !== userId) {
      const actor = await prisma.conversationMember.findUnique({
        where: { conversationId_userId: { conversationId: id, userId } },
      });
      if (!canManageGroupMembers(conv.type as any, actor?.role as any)) {
        return reply.status(403).send({ success: false, message: 'Forbidden' });
      }
    }

    await prisma.conversationMember.deleteMany({
      where: { conversationId: id, userId: targetId },
    });

    return reply.send({ success: true });
  });

  // ─── Toggle Mute ───────────────────────────────────────
  app.patch('/conversations/:id/mute', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    const member = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: id, userId } },
    });
    if (!member) return reply.status(404).send({ success: false, message: 'Not a member' });

    const updated = await prisma.conversationMember.update({
      where: { id: member.id },
      data: { muted: !member.muted },
    });

    return reply.send({ success: true, data: { muted: updated.muted } });
  });

  // ─── Mark Conversation Read ────────────────────────────
  app.post('/conversations/:id/read', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    const member = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: id, userId } },
    });
    if (!member) return reply.status(403).send({ success: false, message: 'Forbidden' });

    const now = new Date();
    await prisma.conversationMember.update({
      where: { id: member.id },
      data: { lastReadAt: now },
    });

    const others = await prisma.conversationMember.findMany({
      where: { conversationId: id, userId: { not: userId } },
      select: { userId: true },
    });
    broadcastToUsers(
      others.map((o) => o.userId),
      { type: 'read', conversationId: id, userId, lastReadAt: now.toISOString() }
    );

    return reply.send({ success: true, data: { lastReadAt: now.toISOString() } });
  });

  // ─── Cursor-Paginated Message History ──────────────────
  app.get('/conversations/:id/messages', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };
    const { cursor, limit } = messageHistoryQuerySchema.parse(request.query);

    const member = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: id, userId } },
    });
    if (!member) return reply.status(403).send({ success: false, message: 'Forbidden' });

    const messages = await prisma.message.findMany({
      where: { conversationId: id },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: { createdAt: 'desc' },
      include: {
        sender: { select: { id: true, name: true, username: true, avatar: true } },
        replyTo: {
          select: {
            id: true,
            text: true,
            sender: { select: { id: true, name: true } },
          },
        },
      },
    });

    const hasMore = messages.length > limit;
    const pageItems = hasMore ? messages.slice(0, limit) : messages;
    const nextCursor = hasMore ? pageItems[pageItems.length - 1]?.id ?? null : null;

    // Also include members' lastReadAt for read receipts
    const members = await prisma.conversationMember.findMany({
      where: { conversationId: id },
      select: { userId: true, lastReadAt: true },
    });

    return reply.send({
      success: true,
      data: pageItems,
      nextCursor,
      members,
    });
  });

  // ─── Send Message (Rate-limited: 30/min) ────────────────
  app.post(
    '/conversations/:id/messages',
    {
      preHandler: [app.authenticate],
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const { id: userId } = request.user as { id: string };
      const body = sendMessageSchema.parse(request.body);

      const membership = await prisma.conversationMember.findUnique({
        where: { conversationId_userId: { conversationId: id, userId } },
        include: { conversation: true },
      });
      if (!membership) return reply.status(403).send({ success: false, message: 'Forbidden' });

      const allMembers = await prisma.conversationMember.findMany({
        where: { conversationId: id },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              expoPushToken: true,
              settings: { select: { notifyMessages: true } },
            },
          },
        },
      });

      // Check UserBlock for direct chats
      if (membership.conversation.type === 'DIRECT') {
        const other = allMembers.find((m) => m.userId !== userId);
        if (other) {
          const blocked = await prisma.userBlock.findFirst({
            where: {
              OR: [
                { blockerId: userId, blockedId: other.userId },
                { blockerId: other.userId, blockedId: userId },
              ],
            },
          });
          if (blocked) {
            return reply.status(403).send({ success: false, message: 'Blocked user' });
          }
        }
      }

      const [message] = await prisma.$transaction([
        prisma.message.create({
          data: {
            conversationId: id,
            senderId: userId,
            text: body.text?.trim() || null,
            imageUrl: body.imageUrl || null,
            sharedEventId: body.sharedEventId || null,
            sharedRunId: body.sharedRunId || null,
            replyToId: body.replyToId || null,
          },
          include: {
            sender: { select: { id: true, name: true, username: true, avatar: true } },
            replyTo: {
              select: {
                id: true,
                text: true,
                sender: { select: { id: true, name: true } },
              },
            },
          },
        }),
        prisma.conversation.update({
          where: { id },
          data: { updatedAt: new Date() },
        }),
        prisma.conversationMember.update({
          where: { id: membership.id },
          data: { lastReadAt: new Date() },
        }),
      ]);

      const recipientIds = allMembers.map((m) => m.userId).filter((uid) => uid !== userId);
      broadcastToUsers(recipientIds, {
        type: 'message:new',
        conversationId: id,
        message,
      });

      // Push notifications (respecting mute & notifyMessages setting)
      const pushTargets = allMembers
        .filter(
          (m) =>
            m.userId !== userId &&
            !m.muted &&
            m.user.settings?.notifyMessages !== false &&
            !!m.user.expoPushToken
        )
        .map((m) => ({
          to: m.user.expoPushToken!,
          title: membership.conversation.title || message.sender.name,
          body: message.text || (message.imageUrl ? 'Sent a photo' : 'Shared an item'),
          data: { conversationId: id, messageId: message.id },
          sound: 'default' as const,
        }));

      sendExpoPushBatch(pushTargets).catch(() => {});

      return reply.status(201).send({ success: true, data: message });
    }
  );

  // ─── Block / Unblock User ──────────────────────────────
  app.post('/block', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: blockerId } = request.user as { id: string };
    const { blockedId } = blockUserSchema.parse(request.body);
    if (blockerId === blockedId) {
      return reply.status(400).send({ success: false, message: 'Cannot block yourself' });
    }

    await prisma.userBlock.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      create: { blockerId, blockedId },
      update: {},
    });

    return reply.send({ success: true });
  });

  app.delete('/block/:blockedId', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: blockerId } = request.user as { id: string };
    const { blockedId } = request.params as { blockedId: string };

    await prisma.userBlock.deleteMany({
      where: { blockerId, blockedId },
    });

    return reply.send({ success: true });
  });
}
