import 'fastify';
import { PrismaClient, UserRole } from '@prisma/client';

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    prisma: PrismaClient;
  }

  interface FastifyRequest {
    adminUser: {
      id: string;
      email: string;
      name: string;
      role: UserRole;
    };
  }
}
