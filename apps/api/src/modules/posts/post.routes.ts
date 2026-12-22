import { FastifyInstance } from 'fastify';
import { prisma } from '../../prisma/client';
import {
  createPostSchema,
  updatePostSchema,
  createCommentSchema,
  postQuerySchema,
  extractMentions,
} from '@sportup/shared';
import { enqueueFollowerNotifications } from '../../lib/jobs';
import { sendExpoPushBatch } from '../../lib/push';
import {
  resolveSportByIdOrName,
  sportSlugFromActivityType,
} from '../../lib/sportResolver';
import {
  buildPublicClubVisibilityCondition,
  canViewPrivateClubContent,
} from '../../lib/clubHelpers';
import {
  canViewActivity,
  buildActivityPostVisibilityCondition,
} from '../../lib/privacyHelpers';
import { requireFeature } from '../../lib/featureFlags';

export async function postRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireFeature('feed'));

  // ─── Feed ──────────────────────────────────────────────

  app.get('/', async (request, reply) => {
    const query = postQuerySchema.parse(request.query);
    const { page, limit, sportId, clubId, cursor } = query;

    let currentUserId: string | null = null;
    try {
      await request.jwtVerify();
      currentUserId = (request.user as { id: string }).id;
    } catch {
      // Not authenticated
    }

    const where: any = { isPublic: true };
    if (clubId) where.clubId = clubId;
    where.AND = [
      buildPublicClubVisibilityCondition(currentUserId),
      buildActivityPostVisibilityCondition(currentUserId),
    ];
    if (sportId) {
      const resolvedSport = await resolveSportByIdOrName(prisma, sportId);
      where.sportId = resolvedSport ? resolvedSport.id : sportId;
    }

    const [rows, total] = await Promise.all([
      prisma.post.findMany({
        where,
        ...(cursor
          ? { cursor: { id: cursor }, skip: 1 }
          : { skip: (page - 1) * limit }),
        take: limit + 1,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          author: {
            select: { id: true, name: true, username: true, avatar: true },
          },
          sport: true,
          event: {
            select: { id: true, title: true, startAt: true, locationName: true, sport: true },
          },
          runSession: {
            select: { id: true, title: true, distanceKm: true, durationSec: true, sportType: true, sportId: true, metadata: true },
          },
          media: true,
          _count: { select: { likes: true, comments: true } },
          tags: {
            include: {
              user: { select: { id: true, name: true, username: true } },
            },
          },
        },
      }),
      prisma.post.count({ where }),
    ]);

    const hasMore = rows.length > limit;
    const posts = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore && posts.length > 0 ? posts[posts.length - 1].id : null;

    // Check if current user liked each post
    let likedPostIds: Set<string> = new Set();
    if (currentUserId && posts.length > 0) {
      const likes = await prisma.like.findMany({
        where: {
          userId: currentUserId,
          postId: { in: posts.map((p) => p.id) },
        },
        select: { postId: true },
      });
      likedPostIds = new Set(likes.map((l) => l.postId).filter(Boolean) as string[]);
    }

    return reply.send({
      success: true,
      data: posts.map((post) => ({
        ...post,
        likesCount: post._count.likes,
        commentsCount: post._count.comments,
        isLiked: likedPostIds.has(post.id),
        _count: undefined,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        nextCursor,
        hasMore,
      },
    });
  });

  // ─── Create Post ───────────────────────────────────────

  app.post('/', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: authorId } = request.user as { id: string };
    const body = createPostSchema.parse(request.body);

    if (!body.content && (!body.mediaIds || body.mediaIds.length === 0)) {
      return reply.status(400).send({
        success: false,
        message: 'Post must have content or media',
      });
    }

    const linkedRunId = body.runSessionId || body.activityId;
    let resolvedSport: Awaited<ReturnType<typeof resolveSportByIdOrName>> = null;
    let finalEventId: string | null = null;
    let finalRunSessionId: string | null = null;

    if (linkedRunId) {
      const runSession = await prisma.runSession.findUnique({
        where: { id: linkedRunId },
        select: { id: true, sportId: true, sportType: true },
      });
      if (!runSession) {
        return reply.status(404).send({
          success: false,
          message: 'Linked activity not found',
        });
      }
      finalRunSessionId = runSession.id;
      resolvedSport = await resolveSportByIdOrName(
        prisma,
        runSession.sportId || sportSlugFromActivityType(runSession.sportType)
      );
    } else if (body.eventId) {
      const event = await prisma.event.findUnique({
        where: { id: body.eventId },
        select: { id: true, sportId: true },
      });
      if (!event) {
        return reply.status(404).send({
          success: false,
          message: 'Linked event not found',
        });
      }
      finalEventId = event.id;
      resolvedSport = await resolveSportByIdOrName(prisma, event.sportId);
    } else if (body.sportId) {
      resolvedSport = await resolveSportByIdOrName(prisma, body.sportId);
    }

    if (!resolvedSport) {
      return reply.status(400).send({
        success: false,
        message: 'Valid sport category is required',
      });
    }

    if (body.clubId) {
      const clubMember = await prisma.clubMember.findUnique({
        where: { clubId_userId: { clubId: body.clubId, userId: authorId } },
      });
      if (!clubMember || clubMember.status !== 'ACTIVE') {
        return reply.status(403).send({
          success: false,
          message: 'Must be an active club member to post to this club',
        });
      }
    }

    const post = await prisma.post.create({
      data: {
        authorId,
        content: body.content,
        category: body.category,
        sportId: resolvedSport.id,
        eventId: finalEventId,
        clubId: body.clubId || null,
        runSessionId: finalRunSessionId,
        tags: body.tags && body.tags.length > 0 ? {
          create: body.tags.map(userId => ({ userId }))
        } : undefined,
      },
      include: {
        author: {
          select: { id: true, name: true, username: true, avatar: true },
        },
        sport: true,
        event: {
          select: { id: true, title: true, startAt: true, locationName: true, sport: true },
        },
        runSession: {
          select: { id: true, title: true, distanceKm: true, durationSec: true, sportType: true, sportId: true },
        },
        media: true,
        tags: {
          include: {
            user: { select: { id: true, name: true, username: true } },
          },
        },
      },
    });

    // Link media to post if provided
    if (body.mediaIds && body.mediaIds.length > 0) {
      await prisma.media.updateMany({
        where: { id: { in: body.mediaIds } },
        data: { postId: post.id },
      });
    }

    // Notify @mentioned users in post content
    const mentionedUsernames = extractMentions(body.content);
    if (mentionedUsernames.length > 0) {
      const mentionedUsers = await prisma.user.findMany({
        where: { username: { in: mentionedUsernames }, id: { not: authorId } },
        select: {
          id: true,
          expoPushToken: true,
          settings: { select: { notifyMentions: true } },
        },
      });
      const eligible = mentionedUsers.filter((u) => u.settings?.notifyMentions !== false);
      if (eligible.length > 0) {
        await prisma.notification.createMany({
          data: eligible.map((u) => ({
            userId: u.id,
            type: 'POST_MENTION',
            title: 'You were mentioned',
            body: `${post.author.name} mentioned you in a ${post.sport.label} post`,
            data: { postId: post.id, userId: authorId, sportId: post.sport.id, sportName: post.sport.name },
          })),
        }).catch(() => {});
        sendExpoPushBatch(
          eligible
            .filter((u) => !!u.expoPushToken)
            .map((u) => ({
              to: u.expoPushToken!,
              title: 'You were mentioned',
              body: `${post.author.name} mentioned you in a ${post.sport.label} post`,
              data: { postId: post.id, sportId: post.sport.id },
            }))
        ).catch(() => {});
      }
    }

    // Async follower notification including the post's sport (non-blocking)
    enqueueFollowerNotifications({
      actorId: authorId,
      type: 'NEW_FOLLOWER_POST',
      title: `${post.author.name} posted in ${post.sport.label}`,
      body: (body.content ?? `Shared a new ${post.sport.label} post`).slice(0, 120),
      data: {
        postId: post.id,
        userId: authorId,
        sportId: post.sport.id,
        sportName: post.sport.name,
        sportLabel: post.sport.label,
      },
    });

    return reply.status(201).send({ success: true, data: post });
  });

  // ─── Get Post ──────────────────────────────────────────

  app.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    let currentUserId: string | null = null;
    try {
      await request.jwtVerify();
      currentUserId = (request.user as { id: string }).id;
    } catch { /* Not authenticated */ }

    const post = await prisma.post.findUnique({
      where: { id },
      include: {
        author: {
          select: { id: true, name: true, username: true, avatar: true },
        },
        club: { select: { id: true, name: true, slug: true, privacy: true, isPrivate: true } },
        runSession: { select: { id: true, userId: true, visibility: true } },
        media: true,
        tags: {
          include: {
            user: { select: { id: true, name: true, username: true } },
          },
        },
        _count: { select: { likes: true, comments: true } },
      },
    });

    if (!post) {
      return reply.status(404).send({ success: false, message: 'Post not found' });
    }

    if (post.club && !(await canViewPrivateClubContent(prisma, post.club, currentUserId))) {
      return reply.status(403).send({
        success: false,
        message: 'Must be an active club member to view private club post',
      });
    }

    if (post.runSession && !(await canViewActivity(prisma, post.runSession, currentUserId))) {
      return reply.status(403).send({
        success: false,
        message: 'Must follow this athlete to view followers-only activity posts',
      });
    }

    return reply.send({
      success: true,
      data: {
        ...post,
        likesCount: post._count.likes,
        commentsCount: post._count.comments,
        _count: undefined,
      },
    });
  });

  // ─── Delete Post ───────────────────────────────────────

  app.delete('/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    const post = await prisma.post.findUnique({ where: { id } });
    if (!post) {
      return reply.status(404).send({ success: false, message: 'Post not found' });
    }
    if (post.authorId !== userId) {
      return reply.status(403).send({ success: false, message: 'Not authorized' });
    }

    await prisma.post.delete({ where: { id } });
    return reply.send({ success: true, message: 'Post deleted' });
  });

  // ─── Edit Post ─────────────────────────────────────────

  app.put('/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };
    const body = updatePostSchema.parse(request.body);

    const post = await prisma.post.findUnique({ where: { id } });
    if (!post) {
      return reply.status(404).send({ success: false, message: 'Post not found' });
    }
    if (post.authorId !== userId) {
      return reply.status(403).send({ success: false, message: 'Not authorized' });
    }

    let nextSportId: string | undefined;
    if (body.sportId !== undefined) {
      const requestedSport = await resolveSportByIdOrName(prisma, body.sportId);
      if (!requestedSport) {
        return reply.status(400).send({
          success: false,
          message: 'Invalid sport category',
        });
      }
      if ((post.runSessionId || post.eventId) && requestedSport.id !== post.sportId) {
        return reply.status(400).send({
          success: false,
          message: 'Sport category is locked for posts linked to an activity or event',
        });
      }
      nextSportId = requestedSport.id;
    }

    if (body.mediaIds !== undefined) {
      await prisma.media.deleteMany({ where: { postId: id } });
      if (body.mediaIds.length > 0) {
        await prisma.media.updateMany({
          where: { id: { in: body.mediaIds } },
          data: { postId: id },
        });
      }
    }

    const updated = await prisma.post.update({
      where: { id },
      data: {
        content: body.content !== undefined ? body.content : undefined,
        category: body.category !== undefined ? body.category : undefined,
        sportId: nextSportId,
      },
      include: {
        author: {
          select: { id: true, name: true, username: true, avatar: true },
        },
        sport: true,
        media: true,
        tags: {
          include: {
            user: { select: { id: true, name: true, username: true } },
          },
        },
      },
    });

    return reply.send({ success: true, data: updated });
  });

  // ─── Like Post ─────────────────────────────────────────

  app.post('/:id/like', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: postId } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    const liker = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });

    try {
      await prisma.like.create({
        data: { userId, postId },
      });

      // Notify post author
      const post = await prisma.post.findUnique({ where: { id: postId } });
      if (post && post.authorId !== userId) {
        await prisma.notification.create({
          data: {
            userId: post.authorId,
            type: 'POST_LIKED',
            title: '❤️ Post Liked',
            body: `${liker?.name || 'Someone'} liked your post!`,
            data: { postId, userId },
          },
        }).catch(() => {});
      }
    } catch {
      // Already liked
    }

    return reply.send({ success: true, message: 'Liked' });
  });

  // ─── Unlike Post ───────────────────────────────────────

  app.delete('/:id/like', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: postId } = request.params as { id: string };
    const { id: userId } = request.user as { id: string };

    await prisma.like.deleteMany({
      where: { userId, postId },
    });

    return reply.send({ success: true, message: 'Unliked' });
  });

  // ─── Get Comments ──────────────────────────────────────

  app.get('/:id/comments', async (request, reply) => {
    const { id: postId } = request.params as { id: string };
    const { page = '1', limit = '20' } = request.query as { page?: string; limit?: string };
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [comments, total] = await Promise.all([
      prisma.comment.findMany({
        where: { postId, parentCommentId: null },
        skip,
        take: parseInt(limit),
        orderBy: { createdAt: 'desc' },
        include: {
          author: {
            select: { id: true, name: true, username: true, avatar: true },
          },
          replies: {
            include: {
              author: {
                select: { id: true, name: true, username: true, avatar: true },
              },
            },
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
      prisma.comment.count({ where: { postId, parentCommentId: null } }),
    ]);

    return reply.send({
      success: true,
      data: comments,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / parseInt(limit)),
      },
    });
  });

  // ─── Add Comment ───────────────────────────────────────

  app.post('/:id/comments', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: postId } = request.params as { id: string };
    const { id: authorId } = request.user as { id: string };
    const body = createCommentSchema.parse(request.body);

    const post = await prisma.post.findUnique({ where: { id: postId } });
    if (!post) {
      return reply.status(404).send({ success: false, message: 'Post not found' });
    }

    let targetParentId = body.parentCommentId;
    if (targetParentId) {
      const parentComment = await prisma.comment.findUnique({ where: { id: targetParentId } });
      if (parentComment && parentComment.parentCommentId) {
        targetParentId = parentComment.parentCommentId;
      }
    }

    const comment = await prisma.comment.create({
      data: { 
        authorId, 
        postId, 
        content: body.content,
        parentCommentId: targetParentId,
      },
      include: {
        author: {
          select: { id: true, name: true, username: true, avatar: true },
        },
        replies: true,
      },
    });

    // Notify post author
    if (post.authorId !== authorId) {
      await prisma.notification.create({
        data: {
          userId: post.authorId,
          type: 'POST_COMMENTED',
          title: '💬 New Comment',
          body: `${comment.author.name} commented on your post`,
          data: { postId, commentId: comment.id, userId: authorId },
        },
      }).catch(() => {});
    }

    // Notify @mentioned users
    const usernames = extractMentions(body.content);
    if (usernames.length > 0) {
      const mentionedUsers = await prisma.user.findMany({
        where: { username: { in: usernames } },
        select: {
          id: true,
          username: true,
          expoPushToken: true,
          settings: { select: { notifyMentions: true } },
        },
      });

      const eligible = mentionedUsers.filter(
        (u) => u.id !== authorId && u.id !== post.authorId && u.settings?.notifyMentions !== false
      );
      if (eligible.length > 0) {
        await prisma.notification.createMany({
          data: eligible.map((u) => ({
            userId: u.id,
            type: 'COMMENT_MENTION',
            title: '💬 You were mentioned',
            body: `${comment.author.name} mentioned you in a comment`,
            data: { postId, commentId: comment.id },
          })),
        }).catch(() => {});
        sendExpoPushBatch(
          eligible
            .filter((u) => !!u.expoPushToken)
            .map((u) => ({
              to: u.expoPushToken!,
              title: 'You were mentioned',
              body: `${comment.author.name} mentioned you in a comment`,
              data: { postId, commentId: comment.id },
            }))
        ).catch(() => {});
      }
    }

    return reply.status(201).send({ success: true, data: comment });
  });

  // ─── Edit Comment ──────────────────────────────────────

  app.put('/:id/comments/:commentId', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: postId, commentId } = request.params as { id: string; commentId: string };
    const { id: userId } = request.user as { id: string };
    const body = createCommentSchema.parse(request.body);

    const comment = await prisma.comment.findUnique({ where: { id: commentId, postId } });
    if (!comment) return reply.status(404).send({ success: false, message: 'Comment not found' });
    if (comment.authorId !== userId) return reply.status(403).send({ success: false, message: 'Not authorized' });

    const updated = await prisma.comment.update({
      where: { id: commentId },
      data: { content: body.content },
    });

    return reply.send({ success: true, data: updated });
  });

  // ─── Delete Comment ────────────────────────────────────

  app.delete('/:id/comments/:commentId', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: postId, commentId } = request.params as { id: string; commentId: string };
    const { id: userId } = request.user as { id: string };

    const comment = await prisma.comment.findUnique({ where: { id: commentId, postId } });
    if (!comment) return reply.status(404).send({ success: false, message: 'Comment not found' });
    
    const post = await prisma.post.findUnique({ where: { id: postId } });
    
    // Author of comment or author of post can delete
    if (comment.authorId !== userId && post?.authorId !== userId) {
      return reply.status(403).send({ success: false, message: 'Not authorized' });
    }

    await prisma.comment.delete({ where: { id: commentId } });
    return reply.send({ success: true, message: 'Comment deleted' });
  });

  // ─── Toggle Comment Like ───────────────────────────────
  app.post('/:id/comments/:commentId/like', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { commentId } = request.params as { id: string; commentId: string };
    const { id: userId } = request.user as { id: string };

    const existing = await prisma.like.findUnique({
      where: { userId_commentId: { userId, commentId } },
    });

    if (existing) {
      await prisma.like.delete({ where: { id: existing.id } });
      return reply.send({ success: true, data: { liked: false } });
    }

    await prisma.like.create({
      data: { userId, commentId },
    });
    return reply.send({ success: true, data: { liked: true } });
  });
}
