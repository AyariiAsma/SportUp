import 'dotenv/config';
import { prisma } from '../prisma/client';
import { UserRole } from '@prisma/client';

async function main() {
  const emailArg = process.argv[2]?.trim().toLowerCase();
  if (!emailArg || !emailArg.includes('@')) {
    console.error('Usage: npm run make-admin -- user@example.com');
    process.exit(1);
  }

  const user = await prisma.user.findFirst({
    where: { email: { equals: emailArg, mode: 'insensitive' } },
    select: { id: true, email: true, name: true, role: true },
  });

  if (!user) {
    console.error(`❌ No user found with email "${emailArg}". Register the account first.`);
    process.exit(1);
  }

  if (user.role === UserRole.SUPER_ADMIN) {
    console.log(`ℹ️ ${user.email} (${user.name}) is already a SUPER_ADMIN.`);
    return;
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { role: UserRole.SUPER_ADMIN },
    select: { id: true, email: true, role: true },
  });

  await prisma.auditLog.create({
    data: {
      adminId: updated.id,
      action: 'CLI_MAKE_ADMIN',
      targetType: 'USER',
      targetId: updated.id,
      before: { role: user.role },
      after: { role: updated.role },
    },
  });

  console.log(`✅ Promoted ${updated.email} to SUPER_ADMIN.`);
}

main()
  .catch((err) => {
    console.error('❌ Failed to promote admin:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
