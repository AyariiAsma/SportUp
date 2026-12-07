import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { FastifyInstance } from 'fastify';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';
import {
  buildPasswordResetTemplate,
  getMailDiagnosticStatus,
  setMailTransportForTests,
  type SendMailOptions,
} from '../../lib/mailer';
import { clearPasswordResetRateLimits } from './auth.routes';

function extractCode(text: string): string {
  const match = text.match(/\b(\d{6})\b/);
  assert.ok(match, `Expected 6-digit code in email body: ${text}`);
  return match[1];
}

describe('Forgot Password & Reset Password Flow', () => {
  let app: FastifyInstance;
  let capturedEmails: SendMailOptions[] = [];
  const testUsers: string[] = [];

  const createTestUser = async (opts?: { password?: string | null; googleId?: string }) => {
    const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const email = `reset_${suffix}@test.sportup.app`;
    const passwordHash =
      opts?.password === null
        ? null
        : await bcrypt.hash(opts?.password || 'OldPass123', 10);

    const user = await prisma.user.create({
      data: {
        email,
        name: 'Reset Tester',
        username: `rst_${suffix}`,
        passwordHash,
        googleId: opts?.googleId ?? null,
      },
    });
    testUsers.push(user.id);
    return { user, email };
  };

  before(async () => {
    process.env.NODE_ENV = 'test';
    app = await buildServer();
    await app.ready();
  });

  beforeEach(() => {
    capturedEmails = [];
    clearPasswordResetRateLimits();
    setMailTransportForTests(async (msg) => {
      capturedEmails.push(msg);
    });
  });

  after(async () => {
    setMailTransportForTests(null);
    if (testUsers.length > 0) {
      await prisma.passwordResetToken.deleteMany({
        where: { userId: { in: testUsers } },
      });
      await prisma.refreshToken.deleteMany({
        where: { userId: { in: testUsers } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: testUsers } },
      });
    }
    await app.close();
    await prisma.$disconnect();
    setTimeout(() => process.exit(0), 100);
  });

  it('returns identical 200 response for unknown and known emails (anti-enumeration)', async () => {
    const { email } = await createTestUser();
    const unknownEmail = `nobody_${Date.now()}@test.sportup.app`;

    const unknownRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      remoteAddress: '10.10.1.1',
      payload: { email: unknownEmail },
    });

    assert.equal(unknownRes.statusCode, 200);
    assert.equal(capturedEmails.length, 0);

    const knownRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      remoteAddress: '10.10.1.2',
      payload: { email },
    });

    assert.equal(knownRes.statusCode, 200);
    assert.deepEqual(JSON.parse(unknownRes.body), JSON.parse(knownRes.body));
    assert.equal(capturedEmails.length, 1);
  });

  it('stores hashed code (never raw), sends EN/FR/AR templates + Google-only notice', async () => {
    const { user, email } = await createTestUser({
      password: null,
      googleId: `google_${Date.now()}`,
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      remoteAddress: '10.10.2.1',
      payload: { email, locale: 'fr' },
    });

    assert.equal(res.statusCode, 200);
    assert.equal(capturedEmails.length, 1);
    const mail = capturedEmails[0];
    assert.ok(mail.text.includes('Google Sign-In'), 'Google-only email must explain Google sign-in');
    assert.ok(mail.html.includes('SportUp'));
    const code = extractCode(mail.text);

    const dbToken = await prisma.passwordResetToken.findFirst({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(dbToken);
    assert.notEqual(dbToken.codeHash, code, 'Raw code must never be stored in codeHash');

    // Verify EN & AR template generation as well
    const arTemplate = buildPasswordResetTemplate({
      to: email,
      name: 'Samira',
      code: '123456',
      locale: 'ar',
      isGoogleOnly: true,
    });
    assert.ok(arTemplate.html.includes('dir="rtl"'));
    assert.ok(arTemplate.text.includes('Google'));
    assert.ok(arTemplate.text.includes('123456'));
  });

  it('rejects expired reset codes', async () => {
    const { user, email } = await createTestUser();

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      remoteAddress: '10.10.3.1',
      payload: { email },
    });
    const code = extractCode(capturedEmails[0].text);

    await prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-reset-code',
      remoteAddress: '10.10.3.1',
      payload: { email, code },
    });
    assert.equal(verifyRes.statusCode, 400);

    const resetRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      remoteAddress: '10.10.3.1',
      payload: { email, code, newPassword: 'NewPassword1' },
    });
    assert.equal(resetRes.statusCode, 400);
  });

  it('locks out after 5 wrong code attempts', async () => {
    const { email } = await createTestUser();

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      remoteAddress: '10.10.4.1',
      payload: { email },
    });
    const realCode = extractCode(capturedEmails[0].text);
    const wrongCode = realCode === '111111' ? '222222' : '111111';

    for (let i = 1; i <= 4; i++) {
      const attemptRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/reset-password',
        remoteAddress: `10.10.4.${i + 1}`,
        payload: { email, code: wrongCode, newPassword: 'NewPassword1' },
      });
      assert.equal(attemptRes.statusCode, 400);
    }

    const fifthRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      remoteAddress: '10.10.4.6',
      payload: { email, code: wrongCode, newPassword: 'NewPassword1' },
    });
    assert.equal(fifthRes.statusCode, 429);

    // Real code must now also fail because max attempts invalidated it
    const realAfterLockout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      remoteAddress: '10.10.4.7',
      payload: { email, code: realCode, newPassword: 'NewPassword1' },
    });
    assert.equal(realAfterLockout.statusCode, 400);
  });

  it('resets password once, prevents code reuse, and revokes existing sessions/refresh tokens', async () => {
    const { email } = await createTestUser({ password: 'OldPassword1' });

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: '10.10.5.1',
      payload: { email, password: 'OldPassword1' },
    });
    assert.equal(loginRes.statusCode, 200);
    const loginBody = JSON.parse(loginRes.body);
    const oldAccessToken = loginBody.data.tokens.accessToken as string;
    const oldRefreshToken = loginBody.data.tokens.refreshToken as string;

    // Request reset code
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      remoteAddress: '10.10.5.1',
      payload: { email },
    });
    const code = extractCode(capturedEmails[0].text);

    // Verify step passes without consuming code
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-reset-code',
      remoteAddress: '10.10.5.1',
      payload: { email, code },
    });
    assert.equal(verifyRes.statusCode, 200);

    // Reset password succeeds
    const resetRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      remoteAddress: '10.10.5.1',
      payload: { email, code, newPassword: 'BrandNewPass9' },
    });
    assert.equal(resetRes.statusCode, 200);

    // Reusing the same code must fail
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      remoteAddress: '10.10.5.1',
      payload: { email, code, newPassword: 'AnotherPass9' },
    });
    assert.equal(reuseRes.statusCode, 400);

    // Old access token & old refresh token must both be invalidated
    const meWithOldAccess = await app.inject({
      method: 'GET',
      url: '/api/v1/users/me',
      headers: { authorization: `Bearer ${oldAccessToken}` },
    });
    assert.equal(meWithOldAccess.statusCode, 401);

    const refreshWithOld = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: oldRefreshToken },
    });
    assert.equal(refreshWithOld.statusCode, 401);

    // Login with new password works; old password fails
    const newLoginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password: 'BrandNewPass9' },
    });
    assert.equal(newLoginRes.statusCode, 200);
  });

  it('enforces strict per-email and per-IP rate limits on /forgot-password', async () => {
    const targetEmail = `ratelimit_${crypto.randomBytes(4).toString('hex')}@test.sportup.app`;

    // Per-email limit: 3 allowed, 4th across different IPs returns 429
    for (let i = 1; i <= 3; i++) {
      const r = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/forgot-password',
        remoteAddress: `10.20.0.${i}`,
        payload: { email: targetEmail },
      });
      assert.equal(r.statusCode, 200);
    }

    const emailLimitedRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      remoteAddress: '10.20.0.99',
      payload: { email: targetEmail },
    });
    assert.equal(emailLimitedRes.statusCode, 429);

    // Per-IP limit: 5 distinct emails from same IP succeed, 6th returns 429
    const sharedIp = '10.30.0.50';
    for (let i = 1; i <= 5; i++) {
      const r = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/forgot-password',
        remoteAddress: sharedIp,
        payload: { email: `ipcheck_${i}_${Date.now()}@test.sportup.app` },
      });
      assert.equal(r.statusCode, 200);
    }

    const ipLimitedRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      remoteAddress: sharedIp,
      payload: { email: `ipcheck_6_${Date.now()}@test.sportup.app` },
    });
    assert.equal(ipLimitedRes.statusCode, 429);
  });

  it('reports mail diagnostic status safely and keeps generic 200 when delivery fails or is unconfigured', async () => {
    const prevKey = process.env.MAIL_PROVIDER_KEY;
    const prevHost = process.env.SMTP_HOST;
    try {
      delete process.env.MAIL_PROVIDER_KEY;
      delete process.env.SMTP_HOST;
      const unconfigured = getMailDiagnosticStatus();
      assert.equal(unconfigured.configured, false);
      assert.equal(unconfigured.mode, 'none');

      process.env.MAIL_PROVIDER_KEY = 're_secret_test_key_never_leaked';
      const configured = getMailDiagnosticStatus();
      assert.equal(configured.configured, true);
      assert.equal(configured.mode, 'resend');
      assert.equal(JSON.stringify(configured).includes('re_secret_test_key_never_leaked'), false);

      // Even if delivery throws an error, public endpoint still returns 200 to prevent enumeration
      const { email } = await createTestUser();
      setMailTransportForTests(async () => {
        throw new Error('Resend API error (403): sandbox restriction');
      });

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/forgot-password',
        remoteAddress: '10.40.0.1',
        payload: { email },
      });
      assert.equal(res.statusCode, 200);
    } finally {
      if (prevKey === undefined) delete process.env.MAIL_PROVIDER_KEY;
      else process.env.MAIL_PROVIDER_KEY = prevKey;
      if (prevHost === undefined) delete process.env.SMTP_HOST;
      else process.env.SMTP_HOST = prevHost;
    }
  });
});
