/**
 * Resolves a notification or push payload to its exact Expo Router target path.
 */
export function resolveNotificationRoute(
  meta: Record<string, any> | null | undefined,
  type?: string
): string | null {
  const data = meta || {};
  if (data.conversationId) {
    return `/(app)/chat/${data.conversationId}`;
  }
  if (data.postId) {
    return data.commentId
      ? `/(app)/post/${data.postId}?commentId=${encodeURIComponent(String(data.commentId))}`
      : `/(app)/post/${data.postId}`;
  }
  if (data.partnerRequestId) {
    return `/(app)/partners/${data.partnerRequestId}`;
  }
  const activityId = data.activityId || data.runSessionId;
  if (activityId) {
    return `/(app)/run/${activityId}`;
  }
  if (data.screen === 'points' || type === 'POINTS_EARNED' || type === 'RANK_UP') {
    return '/(app)/points';
  }
  if (data.eventId) {
    return `/(app)/event/${data.eventId}`;
  }
  if (data.clubId) {
    return `/(app)/club/${data.clubId}`;
  }
  return null;
}
