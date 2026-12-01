export type ChatMemberRole = 'ADMIN' | 'MEMBER';
export type ChatType = 'DIRECT' | 'GROUP' | 'EVENT';

export function buildDirectChatKey(userA: string, userB: string): string {
  return userA < userB ? `${userA}:${userB}` : `${userB}:${userA}`;
}

export function canManageGroupMembers(
  conversationType: ChatType,
  actorRole: ChatMemberRole | null | undefined
): boolean {
  return conversationType === 'GROUP' && actorRole === 'ADMIN';
}

export function canLeaveConversation(conversationType: ChatType): boolean {
  return conversationType === 'GROUP';
}

export function canAccessConversation(isMember: boolean): boolean {
  return isMember;
}
