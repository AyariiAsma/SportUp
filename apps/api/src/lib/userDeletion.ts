import type { Prisma } from '@prisma/client';

/**
 * Removes all non-cascading relations for a user inside a transaction before deleting the User row.
 */
export async function deleteUserAndRelatedData(
  tx: Prisma.TransactionClient,
  userId: string
): Promise<void> {
  await tx.eventInvitation.deleteMany({
    where: { OR: [{ inviterId: userId }, { inviteeId: userId }] },
  });
  await tx.report.deleteMany({ where: { reporterId: userId } });
  await tx.comment.deleteMany({ where: { authorId: userId } });
  await tx.like.deleteMany({ where: { userId } });
  await tx.reel.deleteMany({ where: { authorId: userId } });
  await tx.follow.deleteMany({
    where: { OR: [{ followerId: userId }, { followingId: userId }] },
  });
  await tx.notification.deleteMany({ where: { userId } });
  await tx.userSettings.deleteMany({ where: { userId } });
  await tx.post.deleteMany({ where: { authorId: userId } });
  await tx.eventParticipant.deleteMany({ where: { userId } });
  await tx.event.deleteMany({ where: { organizerId: userId } });
  await tx.user.delete({ where: { id: userId } });
}
