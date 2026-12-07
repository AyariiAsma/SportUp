import { FastifyInstance } from 'fastify';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { prisma } from '../../prisma/client';
import {
  registerSchema,
  loginSchema,
  googleAuthSchema,
  forgotPasswordSchema,
  verifyResetCodeSchema,
  resetPasswordSchema,
} from '@sportup/shared';
import { resolveMailLocale, sendPasswordResetEmail } from '../../lib/mailer';
import { isBootstrapAdminEmail } from '../../lib/adminBootstrap';
import {
  verifyGoogleIdToken,
  GoogleAuthConfigError,
  GoogleTokenInvalidError,
  type VerifiedGoogleProfile,
} from '../../lib/googleAuth';

const USER_AUTH_SELECT = {
  id: true,
  email: true,
  name: true,
  username: true,
  role: true,
  avatar: true,
  bio: true,
  city: true,
  region: true,
  locality: true,
  country: true,
  lat: true,
  lng: true,
  preferredSports: true,
  isVerified: true,
  isActive: true,
  tokenVersion: true,
  createdAt: true,
} as const;

async function issueAuthTokens(
  app: FastifyInstance,
  user: { id: string; email: string; tokenVersion: number }
) {
  const accessToken = app.jwt.sign({
    id: user.id,
    email: user.email,
    tokenVersion: user.tokenVersion,
  });
  const refreshToken = crypto.randomBytes(64).toString('hex');

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      token: refreshToken,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  return { accessToken, refreshToken };
}

async function generateUniqueUsername(seedInput: string): Promise<string> {
  const cleaned = seedInput
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 20);
  const base = cleaned.length >= 3 ? cleaned : `athlete_${cleaned || 'user'}`;

  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate =
      attempt === 0 ? base : `${base.slice(0, 22)}_${crypto.randomInt(100, 9999)}`;
    const exists = await prisma.user.findUnique({
      where: { username: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
  }

  return `athlete_${crypto.randomBytes(5).toString('hex')}`;
}

async function verifyGoogleTokenOrSendError(
  idToken: string,
  reply: any
): Promise<VerifiedGoogleProfile | null> {
  try {
    return await verifyGoogleIdToken(idToken);
  } catch (err: any) {
    if (err instanceof GoogleAuthConfigError) {
      reply.status(503).send({ success: false, message: err.message });
      return null;
    }
    if (err instanceof GoogleTokenInvalidError) {
      reply.status(401).send({ success: false, message: err.message });
      return null;
    }
    reply.status(401).send({ success: false, message: 'Google authentication failed' });
    return null;
  }
}

const MAX_RESET_ATTEMPTS = 5;
const RESET_CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const EMAIL_RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const EMAIL_RATE_MAX = 3;

const emailResetTimestamps = new Map<string, number[]>();

export function clearPasswordResetRateLimits(): void {
  emailResetTimestamps.clear();
}

function isEmailResetRateLimited(email: string): boolean {
  const now = Date.now();
  const windowStart = now - EMAIL_RATE_WINDOW_MS;
  const recent = (emailResetTimestamps.get(email) || []).filter((ts) => ts > windowStart);
  if (recent.length >= EMAIL_RATE_MAX) {
    emailResetTimestamps.set(email, recent);
    return true;
  }
  recent.push(now);
  emailResetTimestamps.set(email, recent);
  return false;
}

function hashResetCode(userId: string, code: string): string {
  const secret = process.env.JWT_SECRET || 'dev-secret-change-me';
  return crypto.createHmac('sha256', secret).update(`${userId}:${code}`).digest('hex');
}

function hashesMatch(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const GENERIC_FORGOT_PASSWORD_RESPONSE = {
  success: true,
  message: 'If an account exists with this email, a 6-digit verification code has been sent.',
};

async function verifyActiveResetToken(
  email: string,
  code: string
): Promise<
  | { ok: true; userId: string; tokenId: string }
  | { ok: false; status: 400 | 429; message: string }
> {
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { id: true, isActive: true },
  });

  if (!user || !user.isActive) {
    return { ok: false, status: 400, message: 'Invalid or expired verification code' };
  }

  const tokenRecord = await prisma.passwordResetToken.findFirst({
    where: { userId: user.id, usedAt: null },
    orderBy: { createdAt: 'desc' },
  });

  if (!tokenRecord || tokenRecord.expiresAt < new Date()) {
    return { ok: false, status: 400, message: 'Invalid or expired verification code' };
  }

  if (tokenRecord.attempts >= MAX_RESET_ATTEMPTS) {
    return {
      ok: false,
      status: 429,
      message: 'Too many invalid attempts. Please request a new verification code.',
    };
  }

  const expectedHash = hashResetCode(user.id, code);
  if (!hashesMatch(tokenRecord.codeHash, expectedHash)) {
    const nextAttempts = tokenRecord.attempts + 1;
    await prisma.passwordResetToken.update({
      where: { id: tokenRecord.id },
      data: {
        attempts: nextAttempts,
        ...(nextAttempts >= MAX_RESET_ATTEMPTS ? { usedAt: new Date() } : {}),
      },
    });

    if (nextAttempts >= MAX_RESET_ATTEMPTS) {
      return {
        ok: false,
        status: 429,
        message: 'Too many invalid attempts. Please request a new verification code.',
      };
    }

    return { ok: false, status: 400, message: 'Invalid or expired verification code' };
  }

  return { ok: true, userId: user.id, tokenId: tokenRecord.id };
}

export async function authRoutes(app: FastifyInstance) {
  // ─── Register ──────────────────────────────────────────

  app.post('/register', async (request, reply) => {
    const body = registerSchema.parse(request.body);

    const normalizedEmail = body.email.trim().toLowerCase();

    // Check if email or username already taken
    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          { email: { equals: normalizedEmail, mode: 'insensitive' } },
          { username: body.username },
        ],
      },
    });

    if (existing) {
      const field = existing.email.toLowerCase() === normalizedEmail ? 'email' : 'username';
      return reply.status(409).send({
        success: false,
        message: `This ${field} is already registered`,
      });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(body.password, 12);

    // Create user
    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        name: body.name,
        username: body.username,
        passwordHash,
        role: isBootstrapAdminEmail(normalizedEmail) ? 'SUPER_ADMIN' : 'USER',
      },
      select: {
        id: true,
        email: true,
        name: true,
        username: true,
        role: true,
        avatar: true,
        bio: true,
        city: true,
        region: true,
        locality: true,
        country: true,
        lat: true,
        lng: true,
        preferredSports: true,
        isVerified: true,
        tokenVersion: true,
        createdAt: true,
      },
    });

    // Create default settings
    await prisma.userSettings.create({
      data: { userId: user.id },
    });

    // Generate tokens
    const accessToken = app.jwt.sign({
      id: user.id,
      email: user.email,
      tokenVersion: user.tokenVersion,
    });
    const refreshToken = crypto.randomBytes(64).toString('hex');

    // Store refresh token
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        token: refreshToken,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
      },
    });

    const { tokenVersion: _, ...safeUser } = user;

    return reply.status(201).send({
      success: true,
      data: {
        user: safeUser,
        tokens: { accessToken, refreshToken },
      },
    });
  });

  // ─── Login ─────────────────────────────────────────────

  app.post('/login', async (request, reply) => {
    const body = loginSchema.parse(request.body);

    const user = await prisma.user.findFirst({
      where: { email: { equals: body.email.trim(), mode: 'insensitive' } },
      select: {
        id: true,
        email: true,
        name: true,
        username: true,
        role: true,
        avatar: true,
        bio: true,
        city: true,
        region: true,
        locality: true,
        country: true,
        lat: true,
        lng: true,
        preferredSports: true,
        isVerified: true,
        isActive: true,
        tokenVersion: true,
        passwordHash: true,
        createdAt: true,
      },
    });

    if (!user || !user.passwordHash) {
      return reply.status(401).send({
        success: false,
        message: 'Invalid email or password',
      });
    }

    if (!user.isActive) {
      return reply.status(403).send({
        success: false,
        message: 'Account has been deactivated',
      });
    }

    const validPassword = await bcrypt.compare(body.password, user.passwordHash);
    if (!validPassword) {
      return reply.status(401).send({
        success: false,
        message: 'Invalid email or password',
      });
    }

    // Generate tokens
    const accessToken = app.jwt.sign({
      id: user.id,
      email: user.email,
      tokenVersion: user.tokenVersion,
    });
    const refreshToken = crypto.randomBytes(64).toString('hex');

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        token: refreshToken,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    // Mark user as online
    await prisma.user.update({
      where: { id: user.id },
      data: { isOnline: true, lastSeenAt: new Date() },
    });

    // Strip sensitive fields from response
    const { passwordHash: _, isActive: __, tokenVersion: ___, ...userData } = user;

    return reply.send({
      success: true,
      data: {
        user: userData,
        tokens: { accessToken, refreshToken },
      },
    });
  });

  // ─── Refresh Token ─────────────────────────────────────

  app.post('/refresh', async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken: string };

    if (!refreshToken) {
      return reply.status(400).send({
        success: false,
        message: 'Refresh token is required',
      });
    }

    const storedToken = await prisma.refreshToken.findUnique({
      where: { token: refreshToken },
      include: { user: true },
    });

    if (!storedToken || storedToken.expiresAt < new Date()) {
      // Delete expired token if exists
      if (storedToken) {
        await prisma.refreshToken.delete({ where: { id: storedToken.id } });
      }
      return reply.status(401).send({
        success: false,
        message: 'Invalid or expired refresh token',
      });
    }

    if (!storedToken.user.isActive) {
      await prisma.refreshToken.deleteMany({ where: { userId: storedToken.user.id } });
      return reply.status(403).send({
        success: false,
        message: 'Account has been deactivated',
      });
    }

    // Rotate refresh token (delete old, create new)
    await prisma.refreshToken.delete({ where: { id: storedToken.id } });

    const newAccessToken = app.jwt.sign({
      id: storedToken.user.id,
      email: storedToken.user.email,
      tokenVersion: storedToken.user.tokenVersion,
    });
    const newRefreshToken = crypto.randomBytes(64).toString('hex');

    await prisma.refreshToken.create({
      data: {
        userId: storedToken.user.id,
        token: newRefreshToken,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    return reply.send({
      success: true,
      data: {
        tokens: {
          accessToken: newAccessToken,
          refreshToken: newRefreshToken,
        },
      },
    });
  });

  // ─── Logout ────────────────────────────────────────────

  app.post('/logout', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const { refreshToken } = request.body as { refreshToken: string };

    // Mark user as offline immediately
    await prisma.user.update({
      where: { id: userId },
      data: { isOnline: false, lastSeenAt: new Date() },
    });

    if (refreshToken) {
      await prisma.refreshToken.deleteMany({
        where: { token: refreshToken },
      });
    }

    return reply.send({
      success: true,
      message: 'Logged out successfully',
    });
  });

  // ─── Forgot Password ──────────────────────────────────

  app.post(
    '/forgot-password',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
    },
    async (request, reply) => {
      const body = forgotPasswordSchema.parse(request.body);

      if (isEmailResetRateLimited(body.email)) {
        return reply.status(429).send({
          success: false,
          message: 'Too many password reset requests for this email. Please try again later.',
        });
      }

      const user = await prisma.user.findFirst({
        where: { email: { equals: body.email, mode: 'insensitive' } },
        select: {
          id: true,
          email: true,
          name: true,
          passwordHash: true,
          googleId: true,
          isActive: true,
        },
      });

      if (user && user.isActive) {
        // Invalidate prior active codes so only the newest code stays valid
        await prisma.passwordResetToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: new Date() },
        });

        const code = crypto.randomInt(100000, 1000000).toString();
        const codeHash = hashResetCode(user.id, code);

        await prisma.passwordResetToken.create({
          data: {
            userId: user.id,
            codeHash,
            expiresAt: new Date(Date.now() + RESET_CODE_TTL_MS),
          },
        });

        const isGoogleOnly = !user.passwordHash;
        const locale = resolveMailLocale(
          body.locale,
          request.headers['accept-language'] as string | undefined
        );

        try {
          await sendPasswordResetEmail({
            to: user.email,
            name: user.name,
            code,
            locale,
            isGoogleOnly,
            expiresInMinutes: 10,
          });
        } catch (err: any) {
          app.log.error(
            {
              err,
              errMessage: err?.message,
              statusCode: err?.statusCode,
              userId: user.id,
              email: user.email,
            },
            'Failed to send password reset email'
          );
        }
      }

      return reply.status(200).send(GENERIC_FORGOT_PASSWORD_RESPONSE);
    }
  );

  // ─── Verify Reset Code ────────────────────────────────

  app.post(
    '/verify-reset-code',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '15 minutes',
        },
      },
    },
    async (request, reply) => {
      const body = verifyResetCodeSchema.parse(request.body);
      const check = await verifyActiveResetToken(body.email, body.code);
      if (!check.ok) {
        return reply.status(check.status).send({
          success: false,
          message: check.message,
        });
      }

      return reply.status(200).send({
        success: true,
        message: 'Verification code is valid',
      });
    }
  );

  // ─── Reset Password ───────────────────────────────────

  app.post(
    '/reset-password',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '15 minutes',
        },
      },
    },
    async (request, reply) => {
      const body = resetPasswordSchema.parse(request.body);
      const check = await verifyActiveResetToken(body.email, body.code);
      if (!check.ok) {
        return reply.status(check.status).send({
          success: false,
          message: check.message,
        });
      }

      const passwordHash = await bcrypt.hash(body.newPassword, 12);

      const updated = await prisma.$transaction(async (tx) => {
        const consumed = await tx.passwordResetToken.updateMany({
          where: { id: check.tokenId, usedAt: null },
          data: { usedAt: new Date() },
        });
        if (consumed.count !== 1) {
          return false;
        }

        await tx.passwordResetToken.updateMany({
          where: { userId: check.userId, usedAt: null },
          data: { usedAt: new Date() },
        });

        await tx.user.update({
          where: { id: check.userId },
          data: {
            passwordHash,
            tokenVersion: { increment: 1 },
          },
        });

        await tx.refreshToken.deleteMany({
          where: { userId: check.userId },
        });

        return true;
      });

      if (!updated) {
        return reply.status(400).send({
          success: false,
          message: 'Invalid or expired verification code',
        });
      }

      return reply.status(200).send({
        success: true,
        message: 'Password reset successfully. Please log in with your new password.',
      });
    }
  );

  // ─── Google OAuth Sign-In / Sign-Up ───────────────────

  app.post('/google', async (request, reply) => {
    const body = googleAuthSchema.parse(request.body);
    const googleProfile = await verifyGoogleTokenOrSendError(body.idToken, reply);
    if (!googleProfile) return;

    let isNewUser = false;

    const existingOAuth = await prisma.oAuthAccount.findUnique({
      where: {
        provider_providerId: {
          provider: 'google',
          providerId: googleProfile.sub,
        },
      },
      include: {
        user: { select: USER_AUTH_SELECT },
      },
    });

    let user = existingOAuth?.user || null;

    if (!user) {
      // Check legacy googleId or existing email user to auto-link safely
      const candidateUser = await prisma.user.findFirst({
        where: {
          OR: [
            { googleId: googleProfile.sub },
            { email: { equals: googleProfile.email, mode: 'insensitive' } },
          ],
        },
        select: USER_AUTH_SELECT,
      });

      if (candidateUser) {
        if (!candidateUser.isActive) {
          return reply.status(403).send({
            success: false,
            message: 'Account has been deactivated',
          });
        }

        user = await prisma.$transaction(async (tx) => {
          await tx.oAuthAccount.upsert({
            where: {
              provider_providerId: {
                provider: 'google',
                providerId: googleProfile.sub,
              },
            },
            create: {
              userId: candidateUser.id,
              provider: 'google',
              providerId: googleProfile.sub,
              email: googleProfile.email,
            },
            update: {
              email: googleProfile.email,
            },
          });

          return tx.user.update({
            where: { id: candidateUser.id },
            data: {
              googleId: googleProfile.sub,
              isVerified: true,
              avatar: candidateUser.avatar || googleProfile.picture || undefined,
              isOnline: true,
              lastSeenAt: new Date(),
            },
            select: USER_AUTH_SELECT,
          });
        });
      } else {
        const username = await generateUniqueUsername(googleProfile.email.split('@')[0]);
        isNewUser = true;

        user = await prisma.$transaction(async (tx) => {
          const created = await tx.user.create({
            data: {
              email: googleProfile.email,
              name: googleProfile.name,
              username,
              avatar: googleProfile.picture || null,
              googleId: googleProfile.sub,
              passwordHash: null,
              role: isBootstrapAdminEmail(googleProfile.email) ? 'SUPER_ADMIN' : 'USER',
              isVerified: true,
              isOnline: true,
              lastSeenAt: new Date(),
            },
            select: USER_AUTH_SELECT,
          });

          await tx.userSettings.create({
            data: { userId: created.id },
          });

          await tx.oAuthAccount.create({
            data: {
              userId: created.id,
              provider: 'google',
              providerId: googleProfile.sub,
              email: googleProfile.email,
            },
          });

          return created;
        });
      }
    } else {
      if (!user.isActive) {
        return reply.status(403).send({
          success: false,
          message: 'Account has been deactivated',
        });
      }

      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          googleId: googleProfile.sub,
          isVerified: true,
          isOnline: true,
          lastSeenAt: new Date(),
        },
        select: USER_AUTH_SELECT,
      });
    }

    const tokens = await issueAuthTokens(app, user);
    const { isActive: _active, tokenVersion: _tv, ...safeUser } = user;

    return reply.status(200).send({
      success: true,
      data: {
        user: safeUser,
        tokens,
        isNewUser,
      },
    });
  });

  // ─── Connected OAuth Accounts ─────────────────────────

  app.get('/connected-accounts', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        passwordHash: true,
        googleId: true,
        createdAt: true,
        oauthAccounts: {
          select: {
            provider: true,
            email: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!user) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    const accounts = [...user.oauthAccounts];
    if (user.googleId && !accounts.some((a) => a.provider === 'google')) {
      accounts.push({
        provider: 'google',
        email: user.email,
        createdAt: user.createdAt,
      });
    }

    return reply.send({
      success: true,
      data: {
        hasPassword: Boolean(user.passwordHash),
        accounts,
      },
    });
  });

  app.post('/google/link', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const body = googleAuthSchema.parse(request.body);
    const googleProfile = await verifyGoogleTokenOrSendError(body.idToken, reply);
    if (!googleProfile) return;

    const existingOwner = await prisma.oAuthAccount.findUnique({
      where: {
        provider_providerId: {
          provider: 'google',
          providerId: googleProfile.sub,
        },
      },
      select: { userId: true },
    });

    if (existingOwner && existingOwner.userId !== userId) {
      return reply.status(409).send({
        success: false,
        message: 'This Google account is already linked to another SportUp account.',
      });
    }

    const legacyOwner = await prisma.user.findFirst({
      where: {
        googleId: googleProfile.sub,
        NOT: { id: userId },
      },
      select: { id: true },
    });

    if (legacyOwner) {
      return reply.status(409).send({
        success: false,
        message: 'This Google account is already linked to another SportUp account.',
      });
    }

    const userExistingGoogle = await prisma.oAuthAccount.findFirst({
      where: { userId, provider: 'google' },
      select: { id: true, providerId: true },
    });

    if (userExistingGoogle && userExistingGoogle.providerId !== googleProfile.sub) {
      return reply.status(409).send({
        success: false,
        message: 'Another Google account is already linked to your profile. Unlink it first.',
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.oAuthAccount.upsert({
        where: {
          provider_providerId: {
            provider: 'google',
            providerId: googleProfile.sub,
          },
        },
        create: {
          userId,
          provider: 'google',
          providerId: googleProfile.sub,
          email: googleProfile.email,
        },
        update: {
          email: googleProfile.email,
        },
      });

      await tx.user.update({
        where: { id: userId },
        data: {
          googleId: googleProfile.sub,
          isVerified: true,
        },
      });
    });

    return reply.send({
      success: true,
      data: {
        provider: 'google',
        email: googleProfile.email,
      },
      message: 'Google account linked successfully.',
    });
  });

  app.delete('/google/unlink', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id: userId } = request.user as { id: string };
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        passwordHash: true,
        googleId: true,
        oauthAccounts: {
          select: { id: true, provider: true },
        },
      },
    });

    if (!user) {
      return reply.status(404).send({ success: false, message: 'User not found' });
    }

    const hasGoogleLinked =
      user.oauthAccounts.some((acc) => acc.provider === 'google') || Boolean(user.googleId);

    if (!hasGoogleLinked) {
      return reply.status(404).send({
        success: false,
        message: 'No Google account is linked to your profile.',
      });
    }

    const hasPassword = Boolean(user.passwordHash);
    const otherOAuthCount = user.oauthAccounts.filter((acc) => acc.provider !== 'google').length;

    if (!hasPassword && otherOAuthCount === 0) {
      return reply.status(400).send({
        success: false,
        message:
          'Cannot unlink Google because it is your only login method. Use Forgot Password to set a password first.',
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.oAuthAccount.deleteMany({
        where: { userId, provider: 'google' },
      });

      await tx.user.update({
        where: { id: userId },
        data: { googleId: null },
      });
    });

    return reply.send({
      success: true,
      message: 'Google account unlinked.',
    });
  });
}
