import { z } from 'zod';

export const createDirectChatSchema = z.object({
  targetUserId: z.string().min(1),
});

export const createGroupChatSchema = z.object({
  title: z.string().min(2, 'Group name must be at least 2 characters').max(100),
  memberIds: z.array(z.string().min(1)).min(1, 'Select at least 1 member').max(50),
  avatar: z.string().url().optional(),
});

export const sendMessageSchema = z
  .object({
    text: z.string().max(4000).optional(),
    imageUrl: z.string().max(1000).optional(),
    sharedEventId: z.string().optional(),
    sharedRunId: z.string().optional(),
    replyToId: z.string().optional(),
  })
  .refine(
    (d) => !!(d.text?.trim() || d.imageUrl || d.sharedEventId || d.sharedRunId),
    'Message must contain text, image, or shared item'
  );

export const messageHistoryQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});

export const updateGroupMembersSchema = z.object({
  userIds: z.array(z.string().min(1)).min(1).max(50),
});

export const blockUserSchema = z.object({
  blockedId: z.string().min(1),
});

export type CreateDirectChatInput = z.infer<typeof createDirectChatSchema>;
export type CreateGroupChatInput = z.infer<typeof createGroupChatSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type MessageHistoryQueryInput = z.infer<typeof messageHistoryQuerySchema>;
