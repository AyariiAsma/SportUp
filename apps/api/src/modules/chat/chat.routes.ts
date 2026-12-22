import { FastifyInstance } from 'fastify';
import { prisma } from '../../prisma/client';
import {
  blockUserSchema,
  buildDirectChatKey,
  canLeaveConversation,
  canManageGroupMembers,
  createDirectChatSchema,
  createGroupChatSchema,
  messageHistoryQuerySchema,
  reportConversationSchema,
  sendMessageSchema,
  updateGroupMembersSchema,
} from '@sportup/shared';
import { sendExpoPushBatch } from '../../lib/push';
import { requireFeature } from '../../lib/featureFlags';

// In-memory active WebSocket connections keyed by userId
const userSockets = new Map<string, Set<any>>();
// Track which conversation room each socket currently has open
const socketActiveRoom = new WeakMap<any, string | null>();

function addSocket(userId: string, socket: any) {
  let set = userSockets.get(userId);
  if (!set) {
    set = new Set();
    userSockets.set(userId, set);
  }
  set.add(socket);
}

function removeSocket(userId: string, socket: any) {
  socketActiveRoom.delete(socket);
  const set = userSockets.get(userId);
  if (!set) return;
  set.delete(socket);
  if (set.size === 0) userSockets.delete(userId);
}

function isUserViewingRoom(userId: string, conversationId: string): boolean {
  const sockets = userSockets.get(userId);
  if (!sockets) return false;
  for (const sock of sockets) {
    if (sock.readyState === 1 && socketActiveRoom.get(sock) === conversationId) {
      return true;
    }
  }
  return false;
}

export async function computeUnreadSummary(userId: string) {
  const [memberships, blocks] = await Promise.all([
    prisma.conversationMember.findMany({
      where: { userId, hiddenAt: null, muted: false },
      include: {
        conversation: {
          include: {
            members: { select: { userId: true } },
          },
        },
      },
    }),
    prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    }),
  ]);

  const blockedSet = new Set<string>();
  for (const b of blocks) {
    blockedSet.add(b.blockerId === userId ? b.blockedId : b.blockerId);
  }

  const eligible = memberships.filter((m) => {
    if (m.conversation.type === 'DIRECT') {
      const other = m.conversation.members.find((mem) => mem.userId !== userId);
      if (other && blockedSet.has(other.userId)) return false;
    }
    return true;
  });

  const conversations = await Promise.all(
    eligible.map(async (m) => {
      const cutoff = m.clearedAt && m.clearedAt > m.lastReadAt ? m.clearedAt : m.lastReadAt;
      const unread = await prisma.message.count({
        where: {
          conversationId: m.conversationId,
          senderId: { not: userId },
          createdAt: { gt: cutoff },
        },
      });
      return { conversationId: m.conversationId, unread };
    })
  );

  const nonZero = conversations.filter((c) => c.unread > 0);
  const totalUnread = nonZero.reduce((sum, c) => sum + c.unread, 0);
  return { totalUnread, conversations: nonZero };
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

const MEMBER_USER_SELECT = {
  id: true,
  name: true,
  username: true,
  avatar: true,
  isOnline: true,
  lastSeenAt: true,
} as const;

export async function chatRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireFeature('chat'));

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

        if (msg.type === 'room:enter') {
          socketActiveRoom.set(socket, msg.conversationId);
        } else if (msg.type === 'room:leave') {
          if (socketActiveRoom.get(socket) === msg.conversationId) {
            socketActiveRoom.set(socket, null);
          }
        } else if (msg.type === 'typing') {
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
          const summary = await computeUnreadSummary(userId);
          broadcastToUsers([userId], {
            type: 'unread:update',
            conversationId: msg.conversationId,
            totalUnread: summary.totalUnread,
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

  // ─── List Conversations (with optional search ?q=) ─────
  const listConversationsHandler = async (request: any, reply: any) => {
    const { id: userId } = request.user as { id: string };
    const { q } = request.query as { q?: string };

    const memberships = await prisma.conversationMember.findMany({
      where: { userId, hiddenAt: null },
      include: {
        conversation: {
          include: {
            members: {
              include: {
                user: { select: MEMBER_USER_SELECT },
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
        const effectiveReadCutoff =
          m.clearedAt && m.clearedAt > m.lastReadAt ? m.clearedAt : m.lastReadAt;

        const unreadCount = await prisma.message.count({
          where: {
            conversationId: m.conversationId,
            senderId: { not: userId },
            createdAt: { gt: effectiveReadCutoff },
          },
        });

        const latestMsg = m.conversation.messages[0] ?? null;
        const visibleLastMessage =
          latestMsg && (!m.clearedAt || latestMsg.createdAt > m.clearedAt) ? latestMsg : null;

        return {
          ...m.conversation,
          myRole: m.role,
          muted: m.muted,
          lastReadAt: m.lastReadAt,
          unreadCount,
          lastMessage: visibleLastMessage,
          messages: undefined,
        };
      })
    );

    const search = q?.trim().toLowerCase();
    const filtered = search
      ? data.filter((conv) => {
          if (conv.title?.toLowerCase().includes(search)) return true;
          if (conv.lastMessage?.text?.toLowerCase().includes(search)) return true;
          return conv.members.some(
            (mem) =>
              mem.userId !== userId &&
              (mem.user.name.toLowerCase().includes(search) ||
                mem.user.username.toLowerCase().includes(search))
          );
        })
      : data;

    return reply.send({ success: true, data: filtered });
  };

  app.get('/conversations', { preHandler: [app.authenticate] }, listConversationsHandler);

  // ─── Aggregate Unread Message Badge Count ───────────────
  app.get('/conversations/unread-count', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const summary = await computeUnreadSummary(userId);
    return reply.send({ success: true, data: summary });
  });

  // ─── Get Single Conversation Details ───────────────────
  const getConversationHandler = async (request: any, reply: any) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    const membership = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: id, userId } },
    });
    if (!membership) {
      return reply.status(403).send({ success: false, message: 'Forbidden' });
    }

    const conversation = await prisma.conversation.findUnique({
      where: { id },
      include: {
        members: {
          include: {
            user: { select: MEMBER_USER_SELECT },
          },
        },
      },
    });
    if (!conversation) {
      return reply.status(404).send({ success: false, message: 'Conversation not found' });
    }

    let isBlockedByMe = false;
    if (conversation.type === 'DIRECT') {
      const other = conversation.members.find((m) => m.userId !== userId);
      if (other) {
        const block = await prisma.userBlock.findUnique({
          where: { blockerId_blockedId: { blockerId: userId, blockedId: other.userId } },
        });
        isBlockedByMe = Boolean(block);
      }
    }

    return reply.send({
      success: true,
      data: {
        ...conversation,
        myRole: membership.role,
        muted: membership.muted,
        isBlockedByMe,
      },
    });
  };

  app.get('/conversations/:id', { preHandler: [app.authenticate] }, getConversationHandler);

  // ─── Get or Create Direct Chat (Deduplicated, 2-member strict) ──
  const getOrCreateDirectHandler = async (request: any, reply: any) => {
    const { id: userId } = request.user as { id: string };
    const parsed = createDirectChatSchema.parse(request.body);
    const targetUserId = (parsed.userId || parsed.targetUserId)!;

    if (targetUserId === userId) {
      return reply.status(400).send({ success: false, message: 'Cannot message yourself' });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, isActive: true },
    });
    if (!targetUser || !targetUser.isActive) {
      return reply.status(404).send({ success: false, message: 'User not found' });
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
          include: { user: { select: MEMBER_USER_SELECT } },
        },
      },
    });

    if (existing) {
      // Unhide for caller if previously deleted from view
      await prisma.conversationMember.updateMany({
        where: { conversationId: existing.id, userId, hiddenAt: { not: null } },
        data: { hiddenAt: null },
      });
      return reply.send({ success: true, data: existing });
    }

    try {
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
            include: { user: { select: MEMBER_USER_SELECT } },
          },
        },
      });

      return reply.status(201).send({ success: true, data: created });
    } catch (err: any) {
      // Handle concurrent unique constraint race condition idempotently
      if (err?.code === 'P2002') {
        const raceExisting = await prisma.conversation.findUnique({
          where: { directKey },
          include: {
            members: {
              include: { user: { select: MEMBER_USER_SELECT } },
            },
          },
        });
        if (raceExisting) {
          return reply.send({ success: true, data: raceExisting });
        }
      }
      throw err;
    }
  };

  app.post('/direct', { preHandler: [app.authenticate] }, getOrCreateDirectHandler);
  app.post('/conversations/direct', { preHandler: [app.authenticate] }, getOrCreateDirectHandler);

  // ─── Create Group Chat ─────────────────────────────────
  app.post('/group', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = createGroupChatSchema.parse(request.body);

    const uniqueMembers = Array.from(new Set(body.memberIds.filter((id) => id !== userId)));
    if (uniqueMembers.length === 0) {
      return reply.status(400).send({ success: false, message: 'Select at least 1 other member' });
    }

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
          include: { user: { select: MEMBER_USER_SELECT } },
        },
      },
    });

    return reply.status(201).send({ success: true, data: created });
  });

  // ─── Add Group Members (Admin Only, forbidden on DIRECT) ─
  app.post('/group/:id/members', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };
    const { userIds } = updateGroupMembersSchema.parse(request.body);

    const conv = await prisma.conversation.findUnique({ where: { id } });
    if (!conv) return reply.status(404).send({ success: false, message: 'Conversation not found' });

    if (conv.type === 'DIRECT') {
      return reply.status(400).send({
        success: false,
        message: 'Cannot add members to a direct conversation',
      });
    }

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

  // ─── Remove Member (Admin Only) or Leave Group (forbidden on DIRECT) ──
  app.delete('/group/:id/members/:targetId', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id, targetId } = request.params as { id: string; targetId: string };
    const { id: userId } = request.user as { id: string };

    const conv = await prisma.conversation.findUnique({ where: { id } });
    if (!conv) return reply.status(404).send({ success: false, message: 'Not found' });

    if (!canLeaveConversation(conv.type as any)) {
      return reply.status(400).send({
        success: false,
        message: 'Cannot remove members from a direct or event conversation; delete your own view instead',
      });
    }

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
    if (!member) return reply.status(403).send({ success: false, message: 'Forbidden' });

    const updated = await prisma.conversationMember.update({
      where: { id: member.id },
      data: { muted: !member.muted },
    });

    return reply.send({ success: true, data: { muted: updated.muted } });
  });

  // ─── Delete Own View (Hides & clears messages for caller only) ──
  const deleteOwnViewHandler = async (request: any, reply: any) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    const member = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: id, userId } },
    });
    if (!member) return reply.status(403).send({ success: false, message: 'Forbidden' });

    const now = new Date();
    await prisma.conversationMember.update({
      where: { id: member.id },
      data: {
        hiddenAt: now,
        clearedAt: now,
        lastReadAt: now,
      },
    });

    return reply.send({ success: true, message: 'Conversation removed from your view' });
  };

  app.delete('/conversations/:id/view', { preHandler: [app.authenticate] }, deleteOwnViewHandler);
  app.delete('/conversations/:id', { preHandler: [app.authenticate] }, deleteOwnViewHandler);

  // ─── Report Conversation ───────────────────────────────
  app.post('/conversations/:id/report', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };
    const body = reportConversationSchema.parse(request.body ?? {});

    const member = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: id, userId } },
      include: { conversation: { include: { members: true } } },
    });
    if (!member) return reply.status(403).send({ success: false, message: 'Forbidden' });

    const other = member.conversation.members.find((m) => m.userId !== userId);
    const fullReason = body.details
      ? `[Chat ${id}] ${body.reason}: ${body.details}`
      : `[Chat ${id}] ${body.reason}`;
    const report = await prisma.report.create({
      data: {
        reporterId: userId,
        targetType: 'USER',
        targetId: other?.userId || id,
        reason: fullReason,
      },
    });

    return reply.status(201).send({ success: true, data: report });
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
    const summary = await computeUnreadSummary(userId);
    broadcastToUsers([userId], {
      type: 'unread:update',
      conversationId: id,
      totalUnread: summary.totalUnread,
    });

    return reply.send({ success: true, data: { lastReadAt: now.toISOString(), totalUnread: summary.totalUnread } });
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
      where: {
        conversationId: id,
        ...(member.clearedAt ? { createdAt: { gt: member.clearedAt } } : {}),
      },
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

      // Enforce DIRECT chat 2-member invariant & block checks
      if (membership.conversation.type === 'DIRECT') {
        if (allMembers.length !== 2) {
          return reply.status(400).send({
            success: false,
            message: 'Invalid direct conversation membership',
          });
        }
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

      // Idempotent offline outbox retry check
      if (body.clientMessageId) {
        const existingMsg = await prisma.message.findUnique({
          where: { clientMessageId: body.clientMessageId },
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
        if (existingMsg) {
          return reply.status(200).send({ success: true, data: existingMsg, isDuplicate: true });
        }
      }

      const now = new Date();
      const [message] = await prisma.$transaction([
        prisma.message.create({
          data: {
            clientMessageId: body.clientMessageId || null,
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
          data: { updatedAt: now },
        }),
        // Unhide conversation for all members when a new message arrives
        prisma.conversationMember.updateMany({
          where: { conversationId: id, hiddenAt: { not: null } },
          data: { hiddenAt: null },
        }),
        prisma.conversationMember.update({
          where: { id: membership.id },
          data: { lastReadAt: now, hiddenAt: null },
        }),
      ]);

      const recipientIds = allMembers.map((m) => m.userId).filter((uid) => uid !== userId);
      broadcastToUsers(recipientIds, {
        type: 'message:new',
        conversationId: id,
        message,
      });

      const activeViewers: string[] = [];
      const backgroundRecipients: typeof allMembers = [];
      for (const m of allMembers) {
        if (m.userId === userId) continue;
        if (isUserViewingRoom(m.userId, id)) {
          activeViewers.push(m.userId);
        } else {
          backgroundRecipients.push(m);
        }
      }

      if (activeViewers.length > 0) {
        await prisma.conversationMember.updateMany({
          where: { conversationId: id, userId: { in: activeViewers } },
          data: { lastReadAt: now },
        }).catch(() => {});
      }

      // Notify recipients not currently viewing the room via WS unread:update
      for (const rec of backgroundRecipients) {
        computeUnreadSummary(rec.userId)
          .then((summary) => {
            broadcastToUsers([rec.userId], {
              type: 'unread:update',
              conversationId: id,
              totalUnread: summary.totalUnread,
            });
          })
          .catch(() => {});
      }

      // Push notifications ONLY to recipients NOT actively viewing the room (respecting mute & notifyMessages)
      const pushTargets = backgroundRecipients
        .filter(
          (m) =>
            !m.muted &&
            m.user.settings?.notifyMessages !== false &&
            !!m.user.expoPushToken
        )
        .map((m) => ({
          to: m.user.expoPushToken!,
          title: membership.conversation.title || message.sender.name,
          body: message.text || (message.imageUrl ? 'Sent a photo' : 'Shared an item'),
          data: { screen: 'chat', conversationId: id, messageId: message.id },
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

/**
 * Alias plugin exposing /api/v1/conversations/* (e.g. POST /api/v1/conversations/direct)
 * delegating directly to the same chat handlers without breaking /api/v1/chat/*.
 */
export async function conversationsAliasRoutes(app: FastifyInstance) {
  await app.register(chatRoutes);
}
