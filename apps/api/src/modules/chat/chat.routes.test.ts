import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { FastifyInstance } from 'fastify';
import { buildServer } from '../../server';
import { prisma } from '../../prisma/client';

describe('Private Direct & Group Conversations API', () => {
  let app: FastifyInstance;
  let aliceId: string;
  let bobId: string;
  let charlieId: string;
  let aliceToken: string;
  let bobToken: string;
  let charlieToken: string;
  let directConvId: string;
  let groupConvId: string;
  const ts = Date.now();

  before(async () => {
    process.env.NODE_ENV = 'test';
    app = await buildServer();
    await app.ready();

    const [alice, bob, charlie] = await Promise.all([
      prisma.user.create({
        data: { email: `alice_${ts}@test.app`, name: 'Alice', username: `alice_${ts}` },
      }),
      prisma.user.create({
        data: { email: `bob_${ts}@test.app`, name: 'Bob', username: `bob_${ts}` },
      }),
      prisma.user.create({
        data: { email: `charlie_${ts}@test.app`, name: 'Charlie', username: `charlie_${ts}` },
      }),
    ]);

    aliceId = alice.id;
    bobId = bob.id;
    charlieId = charlie.id;

    aliceToken = app.jwt.sign({ id: alice.id, email: alice.email });
    bobToken = app.jwt.sign({ id: bob.id, email: bob.email });
    charlieToken = app.jwt.sign({ id: charlie.id, email: charlie.email });
  });

  after(async () => {
    const userIds = [aliceId, bobId, charlieId].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.report.deleteMany({ where: { reporterId: { in: userIds } } });
      await prisma.userBlock.deleteMany({ where: { OR: [{ blockerId: { in: userIds } }, { blockedId: { in: userIds } }] } });
      if (directConvId) await prisma.conversation.delete({ where: { id: directConvId } }).catch(() => {});
      if (groupConvId) await prisma.conversation.delete({ where: { id: groupConvId } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (app) await app.close();
    await prisma.$disconnect();
    setTimeout(() => process.exit(0), 100);
  });

  it('prevents duplicate DIRECT conversations and enforces 2 members', async () => {
    // Reject messaging self
    const selfRes = await app.inject({
      method: 'POST',
      url: '/api/v1/conversations/direct',
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { userId: aliceId },
    });
    assert.equal(selfRes.statusCode, 400);

    // Alice -> Bob
    const res1 = await app.inject({
      method: 'POST',
      url: '/api/v1/conversations/direct',
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { userId: bobId },
    });
    assert.equal(res1.statusCode, 201);
    const conv1 = JSON.parse(res1.body).data;
    directConvId = conv1.id;
    assert.equal(conv1.type, 'DIRECT');
    assert.equal(conv1.members.length, 2);

    // Bob -> Alice returns the EXACT same conversation
    const res2 = await app.inject({
      method: 'POST',
      url: '/api/v1/conversations/direct',
      headers: { authorization: `Bearer ${bobToken}` },
      payload: { userId: aliceId },
    });
    assert.equal(res2.statusCode, 200);
    const conv2 = JSON.parse(res2.body).data;
    assert.equal(conv2.id, directConvId);
    assert.equal(conv2.members.length, 2);
  });

  it('forbids adding or removing members in DIRECT chats and enforces non-member 403', async () => {
    // Cannot add Charlie to Alice-Bob DIRECT chat
    const addRes = await app.inject({
      method: 'POST',
      url: `/api/v1/chat/group/${directConvId}/members`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { userIds: [charlieId] },
    });
    assert.equal(addRes.statusCode, 400);

    // Cannot leave a DIRECT chat
    const leaveRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/chat/group/${directConvId}/members/${aliceId}`,
      headers: { authorization: `Bearer ${aliceToken}` },
    });
    assert.equal(leaveRes.statusCode, 400);

    // Non-member Charlie cannot read or send messages
    const readRes = await app.inject({
      method: 'GET',
      url: `/api/v1/chat/conversations/${directConvId}/messages`,
      headers: { authorization: `Bearer ${charlieToken}` },
    });
    assert.equal(readRes.statusCode, 403);

    const sendRes = await app.inject({
      method: 'POST',
      url: `/api/v1/chat/conversations/${directConvId}/messages`,
      headers: { authorization: `Bearer ${charlieToken}` },
      payload: { text: 'Intruder!' },
    });
    assert.equal(sendRes.statusCode, 403);
  });

  it('tracks unread counts accurately and resets on markRead', async () => {
    // Wait slightly so message createdAt > lastReadAt
    await new Promise((r) => setTimeout(r, 20));

    // Alice sends 2 messages to Bob
    const m1 = await app.inject({
      method: 'POST',
      url: `/api/v1/chat/conversations/${directConvId}/messages`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { text: 'Hey Bob!' },
    });
    assert.equal(m1.statusCode, 201);

    const m2 = await app.inject({
      method: 'POST',
      url: `/api/v1/chat/conversations/${directConvId}/messages`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { text: 'Up for a 5K run?' },
    });
    assert.equal(m2.statusCode, 201);

    // Bob's inbox should show unreadCount === 2; Alice's should show 0
    const bobInbox = JSON.parse(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/chat/conversations',
          headers: { authorization: `Bearer ${bobToken}` },
        })
      ).body
    ).data;
    const bobConv = bobInbox.find((c: any) => c.id === directConvId);
    assert.equal(bobConv.unreadCount, 2);

    const aliceInbox = JSON.parse(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/chat/conversations',
          headers: { authorization: `Bearer ${aliceToken}` },
        })
      ).body
    ).data;
    const aliceConv = aliceInbox.find((c: any) => c.id === directConvId);
    assert.equal(aliceConv.unreadCount, 0);

    // Bob marks read -> unreadCount resets to 0
    const readRes = await app.inject({
      method: 'POST',
      url: `/api/v1/chat/conversations/${directConvId}/read`,
      headers: { authorization: `Bearer ${bobToken}` },
    });
    assert.equal(readRes.statusCode, 200);

    const bobInboxAfter = JSON.parse(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/chat/conversations',
          headers: { authorization: `Bearer ${bobToken}` },
        })
      ).body
    ).data;
    assert.equal(bobInboxAfter.find((c: any) => c.id === directConvId).unreadCount, 0);
  });

  it('supports mute, delete own view, and report while keeping 2 DIRECT members', async () => {
    // Mute
    const muteRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/chat/conversations/${directConvId}/mute`,
      headers: { authorization: `Bearer ${bobToken}` },
    });
    assert.equal(muteRes.statusCode, 200);
    assert.equal(JSON.parse(muteRes.body).data.muted, true);

    // Report
    const reportRes = await app.inject({
      method: 'POST',
      url: `/api/v1/chat/conversations/${directConvId}/report`,
      headers: { authorization: `Bearer ${bobToken}` },
      payload: { reason: 'Spam messages' },
    });
    assert.equal(reportRes.statusCode, 201);

    // Delete own view for Bob
    const delViewRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/chat/conversations/${directConvId}/view`,
      headers: { authorization: `Bearer ${bobToken}` },
    });
    assert.equal(delViewRes.statusCode, 200);

    // Bob's inbox hides it; Alice's still shows it and member count stays 2
    const bobInbox = JSON.parse(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/chat/conversations',
          headers: { authorization: `Bearer ${bobToken}` },
        })
      ).body
    ).data;
    assert.equal(bobInbox.find((c: any) => c.id === directConvId), undefined);

    const memberCount = await prisma.conversationMember.count({
      where: { conversationId: directConvId },
    });
    assert.equal(memberCount, 2);

    // Alice sends a new message -> Bob sees only the new message in history, and chat reappears in Bob's inbox
    await new Promise((r) => setTimeout(r, 20));
    await app.inject({
      method: 'POST',
      url: `/api/v1/chat/conversations/${directConvId}/messages`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { text: 'New message after delete' },
    });

    const bobMsgs = JSON.parse(
      (
        await app.inject({
          method: 'GET',
          url: `/api/v1/chat/conversations/${directConvId}/messages`,
          headers: { authorization: `Bearer ${bobToken}` },
        })
      ).body
    ).data;
    assert.equal(bobMsgs.length, 1);
    assert.equal(bobMsgs[0].text, 'New message after delete');
  });

  it('blocks messaging when either user blocks the other', async () => {
    const blockRes = await app.inject({
      method: 'POST',
      url: '/api/v1/chat/block',
      headers: { authorization: `Bearer ${bobToken}` },
      payload: { blockedId: aliceId },
    });
    assert.equal(blockRes.statusCode, 200);

    // Alice cannot open direct chat or send message to Bob
    const directBlocked = await app.inject({
      method: 'POST',
      url: '/api/v1/conversations/direct',
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { userId: bobId },
    });
    assert.equal(directBlocked.statusCode, 403);

    const msgBlocked = await app.inject({
      method: 'POST',
      url: `/api/v1/chat/conversations/${directConvId}/messages`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { text: 'Blocked test' },
    });
    assert.equal(msgBlocked.statusCode, 403);

    // Unblock restores messaging
    const unblockRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/chat/block/${aliceId}`,
      headers: { authorization: `Bearer ${bobToken}` },
    });
    assert.equal(unblockRes.statusCode, 200);

    const msgAllowed = await app.inject({
      method: 'POST',
      url: `/api/v1/chat/conversations/${directConvId}/messages`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { text: 'Unblocked!' },
    });
    assert.equal(msgAllowed.statusCode, 201);
  });

  it('supports GROUP chat admin roles, adding, removing, and leaving', async () => {
    const groupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/chat/group',
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { title: 'Track Buddies', memberIds: [bobId] },
    });
    assert.equal(groupRes.statusCode, 201);
    const group = JSON.parse(groupRes.body).data;
    groupConvId = group.id;
    assert.equal(group.type, 'GROUP');

    // Member Bob cannot add Charlie
    const bobAddRes = await app.inject({
      method: 'POST',
      url: `/api/v1/chat/group/${groupConvId}/members`,
      headers: { authorization: `Bearer ${bobToken}` },
      payload: { userIds: [charlieId] },
    });
    assert.equal(bobAddRes.statusCode, 403);

    // Admin Alice can add Charlie
    const aliceAddRes = await app.inject({
      method: 'POST',
      url: `/api/v1/chat/group/${groupConvId}/members`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { userIds: [charlieId] },
    });
    assert.equal(aliceAddRes.statusCode, 200);

    // Charlie can leave
    const charlieLeave = await app.inject({
      method: 'DELETE',
      url: `/api/v1/chat/group/${groupConvId}/members/${charlieId}`,
      headers: { authorization: `Bearer ${charlieToken}` },
    });
    assert.equal(charlieLeave.statusCode, 200);
  });
});
