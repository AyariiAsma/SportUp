import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { FastifyInstance } from 'fastify';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';
import {
  setGoogleTokenVerifierForTests,
  GoogleTokenInvalidError,
} from '../../lib/googleAuth';

describe('Google OAuth Sign-In & Connected Accounts Routes', () => {
  let app: FastifyInstance;
  const createdUserIds: string[] = [];

  before(async () => {
    process.env.NODE_ENV = 'test';
    app = await buildServer();
    await app.ready();
  });

  beforeEach(() => {
    setGoogleTokenVerifierForTests(null);
  });

  after(async () => {
    setGoogleTokenVerifierForTests(null);
    if (createdUserIds.length > 0) {
      await prisma.oAuthAccount.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.refreshToken.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await app.close();
    await prisma.$disconnect();
    setTimeout(() => process.exit(0), 100);
  });

  it('POST /api/v1/auth/google - creates verified new user with OAuthAccount and issues tokens', async () => {
    const sub = `google_sub_${Date.now()}`;
    const email = `new_google_${Date.now()}@test.sportup.app`;

    setGoogleTokenVerifierForTests(async (token) => {
      assert.equal(token, 'valid-new-user-id-token');
      return {
        sub,
        email,
        emailVerified: true,
        name: 'Google Runner',
        picture: 'https://example.com/avatar.jpg',
      };
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'valid-new-user-id-token' },
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.success, true);
    assert.equal(body.data.isNewUser, true);
    assert.equal(body.data.user.email, email);
    assert.equal(body.data.user.isVerified, true);
    assert.ok(body.data.tokens.accessToken);
    assert.ok(body.data.tokens.refreshToken);

    createdUserIds.push(body.data.user.id);

    const oauth = await prisma.oAuthAccount.findUnique({
      where: { provider_providerId: { provider: 'google', providerId: sub } },
    });
    assert.ok(oauth);
    assert.equal(oauth.userId, body.data.user.id);
  });

  it('POST /api/v1/auth/google - links existing email user without creating duplicate account', async () => {
    const email = `existing_email_${Date.now()}@test.sportup.app`;
    const sub = `google_sub_existing_${Date.now()}`;
    const passwordHash = await bcrypt.hash('ExistingPass1', 10);

    const existing = await prisma.user.create({
      data: {
        email,
        name: 'Existing User',
        username: `exist_${Date.now()}`,
        passwordHash,
      },
    });
    createdUserIds.push(existing.id);

    setGoogleTokenVerifierForTests(async () => ({
      sub,
      email,
      emailVerified: true,
      name: 'Existing User',
    }));

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'valid-existing-email-token' },
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.data.isNewUser, false);
    assert.equal(body.data.user.id, existing.id);
    assert.equal(body.data.user.isVerified, true);

    const linked = await prisma.oAuthAccount.findUnique({
      where: { provider_providerId: { provider: 'google', providerId: sub } },
    });
    assert.ok(linked);
    assert.equal(linked.userId, existing.id);
  });

  it('POST /api/v1/auth/google - rejects invalid or expired token with 401', async () => {
    setGoogleTokenVerifierForTests(async () => {
      throw new GoogleTokenInvalidError('Token audience mismatch');
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'bad-token-value-12345' },
    });

    assert.equal(res.statusCode, 401);
  });

  it('GET/POST/DELETE connected-accounts - blocks unlink if only login method, allows when password exists', async () => {
    const googleSub = `google_only_${Date.now()}`;
    const email = `only_google_${Date.now()}@test.sportup.app`;

    setGoogleTokenVerifierForTests(async () => ({
      sub: googleSub,
      email,
      emailVerified: true,
      name: 'Only Google',
    }));

    const signupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'valid-google-only-token' },
    });
    const signupBody = JSON.parse(signupRes.body);
    const googleUserId = signupBody.data.user.id as string;
    const googleAccessToken = signupBody.data.tokens.accessToken as string;
    createdUserIds.push(googleUserId);

    // Connected accounts lists Google with hasPassword=false
    const connRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/connected-accounts',
      headers: { authorization: `Bearer ${googleAccessToken}` },
    });
    assert.equal(connRes.statusCode, 200);
    const connBody = JSON.parse(connRes.body);
    assert.equal(connBody.data.hasPassword, false);
    assert.equal(connBody.data.accounts.length, 1);
    assert.equal(connBody.data.accounts[0].provider, 'google');

    // Attempt to unlink without password must fail with 400
    const blockedUnlink = await app.inject({
      method: 'DELETE',
      url: '/api/v1/auth/google/unlink',
      headers: { authorization: `Bearer ${googleAccessToken}` },
    });
    assert.equal(blockedUnlink.statusCode, 400);

    // Another user with a password cannot steal the same Google account (409),
    // can link their own Google account, and then can unlink cleanly.
    const pwdUser = await prisma.user.create({
      data: {
        email: `pwd_user_${Date.now()}@test.sportup.app`,
        name: 'Password User',
        username: `pwd_${Date.now()}`,
        passwordHash: await bcrypt.hash('StrongPass1', 10),
      },
    });
    createdUserIds.push(pwdUser.id);
    const pwdAccessToken = app.jwt.sign({
      id: pwdUser.id,
      email: pwdUser.email,
      tokenVersion: 0,
    });

    // Steal check -> 409
    const conflictRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google/link',
      headers: { authorization: `Bearer ${pwdAccessToken}` },
      payload: { idToken: 'valid-google-only-token' },
    });
    assert.equal(conflictRes.statusCode, 409);

    // Link own Google account
    const ownSub = `google_own_${Date.now()}`;
    setGoogleTokenVerifierForTests(async () => ({
      sub: ownSub,
      email: pwdUser.email,
      emailVerified: true,
      name: 'Password User',
    }));

    const linkRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google/link',
      headers: { authorization: `Bearer ${pwdAccessToken}` },
      payload: { idToken: 'valid-own-google-token' },
    });
    assert.equal(linkRes.statusCode, 200);

    // Unlink allowed because user has password
    const unlinkRes = await app.inject({
      method: 'DELETE',
      url: '/api/v1/auth/google/unlink',
      headers: { authorization: `Bearer ${pwdAccessToken}` },
    });
    assert.equal(unlinkRes.statusCode, 200);
  });
});
