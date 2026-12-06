import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openDatabase } from '../src/database.js';
import { createApiServer } from '../src/server.js';

test('local exchange API preserves privacy and gift progress across participants and restarts', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'santa-api-'));
  const path = join(directory, 'test.sqlite');
  let database;
  let server;
  let origin;

  async function start() {
    database = openDatabase(path);
    server = createApiServer(database);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = `http://127.0.0.1:${server.address().port}/api`;
  }

  async function stop() {
    if (server.listening) {
      server.close();
      await once(server, 'close');
      database.close();
    }
  }

  t.after(async () => {
    await stop();
    await rm(directory, { recursive: true, force: true });
  });
  await start();

  async function request(path, { method = 'GET', token, body } = {}) {
    const response = await fetch(origin + path, {
      method,
      headers: {
        ...(token && { Authorization: 'Bearer ' + token }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  }

  const password = 'test password';
  async function register(nickname) {
    const result = await request('/auth/register', {
      method: 'POST', body: { nickname, contact: nickname + '@example.test', password },
    });
    assert.equal(result.status, 201);
    assert.deepEqual(Object.keys(result.data.user).sort(), ['avatarUrl', 'contact', 'id', 'nickname']);
    return result.data;
  }

  const anna = await register('anna');
  const boris = await register('boris');
  const dina = await register('dina');
  const outsider = await register('outsider');
  const auth = { token: anna.token };
  const borisAuth = { token: boris.token };
  const dinaAuth = { token: dina.token };
  const outsiderAuth = { token: outsider.token };
  const inbox = async (session) => (await request('/notifications', session)).data;
  const markNotice = (session, id) => request('/notifications/' + id + '/read', { ...session, method: 'PATCH' });
  assert.equal((await request('/users/me')).status, 401);
  assert.equal((await request('/notifications')).status, 401);
  assert.equal((await request('/users/me', auth)).data.id, anna.user.id);
  const credentials = database.prepare('SELECT salt, password_hash FROM users').all();
  assert.equal(new Set(credentials.map(({ salt }) => salt)).size, 4);
  assert.ok(credentials.every(({ password_hash }) => password_hash.length === 128));
  assert.equal(database.prepare('SELECT token_hash FROM sessions WHERE token_hash = ?').get(anna.token), undefined);

  const login = (value, rememberMe) => request('/auth/login', {
    method: 'POST', body: { contact: 'ANNA@example.test', password: value, rememberMe },
  });
  const sessionHash = (token) => createHash('sha256').update(token).digest('hex');
  const storedLifetime = (token) => database.prepare(
    'SELECT expires_at - authenticated_at AS duration FROM sessions WHERE token_hash = ?',
  ).get(sessionHash(token)).duration;
  const day = 24 * 60 * 60_000;
  assert.equal((await login('wrong password')).status, 401);
  const anotherSession = await login(password);
  assert.equal(anotherSession.status, 200);
  assert.equal(storedLifetime(anotherSession.data.token), 7 * day);
  assert.equal((await request('/auth/logout', { token: anotherSession.data.token, method: 'POST' })).status, 204);
  assert.equal((await request('/users/me', { token: anotherSession.data.token })).status, 401);
  const remembered = await login(password, true);
  assert.equal(remembered.status, 200);
  assert.equal(storedLifetime(remembered.data.token), 30 * day);
  assert.equal((await request('/users/me', { token: remembered.data.token })).data.id, anna.user.id);
  database.prepare('UPDATE sessions SET expires_at = 0 WHERE token_hash = ?').run(sessionHash(remembered.data.token));
  const expired = await request('/users/me', { token: remembered.data.token });
  assert.equal(expired.status, 401);
  assert.equal(expired.data.error.code, 'UNAUTHENTICATED');

  const fields = {
    title: 'Обмен', budget: 500_075, currency: 'KZT', maxMembers: 3,
    drawDate: '2026-12-20', giftDate: '2026-12-29', ownerId: outsider.user.id,
  };
  const create = (body) => request('/groups', { ...auth, method: 'POST', body });
  assert.equal((await create({ ...fields, drawDate: '2026-02-30' })).status, 400);
  assert.equal((await create({ ...fields, budget: 12.5 })).status, 400);
  const created = await create(fields);
  assert.equal(created.status, 201);
  assert.equal(created.data.role, 'organizer');
  assert.equal(created.data.budget, 500_075);
  const otherGroup = await create({ ...fields, title: 'Вторая группа' });
  assert.equal(otherGroup.status, 201);
  assert.equal((await request('/groups', auth)).data.length, 2);

  const { id, inviteCode } = created.data;
  const room = '/groups/' + id;
  const progress = (session) => request(room + '/progress', session);
  const markGift = (session, status, body) => request(room + '/' + status, { ...session, method: 'POST', body });
  const changeReveal = (session, action, body) => request(room + '/' + action, { ...session, method: 'POST', body });
  const invite = { method: 'POST', body: { code: inviteCode.toLowerCase() } };
  assert.equal((await request(room, outsiderAuth)).status, 404);
  assert.equal((await request(room + '/members', outsiderAuth)).status, 404);
  assert.equal((await progress(auth)).data.error.code, 'DRAW_NOT_READY');
  assert.equal((await progress(outsiderAuth)).status, 404);
  assert.equal((await markGift(auth, 'purchased')).data.error.code, 'DRAW_NOT_READY');
  assert.equal((await markGift(auth, 'sent')).data.error.code, 'DRAW_NOT_READY');
  assert.equal((await markGift(auth, 'received')).data.error.code, 'DRAW_NOT_READY');
  assert.equal((await changeReveal(auth, 'reveal')).data.error.code, 'DRAW_NOT_READY');
  assert.equal((await markGift(outsiderAuth, 'received')).status, 404);
  assert.deepEqual((await request('/groups/join/preview', { ...borisAuth, ...invite })).data, {
    id, title: 'Обмен', alreadyMember: false,
  });
  assert.equal((await request(room, borisAuth)).status, 404);
  const joined = await Promise.all([borisAuth, dinaAuth, dinaAuth].map((session) => (
    request('/groups/join', { ...session, ...invite })
  )));
  assert.ok(joined.every(({ status, data }) => status === 200 && data.role === 'participant'));
  assert.equal((await request('/groups/join', { ...outsiderAuth, ...invite })).data.error.code, 'GROUP_FULL');
  const members = (await request(room + '/members', auth)).data;
  assert.deepEqual(members.map(({ name }) => name).sort(), ['anna', 'boris', 'dina']);
  assert.ok(members.every((profile) => Object.keys(profile).sort().join() === 'avatar,id,name'));
  assert.equal((await request(room, {
    ...borisAuth, method: 'PATCH', body: { title: 'Чужая правка', role: 'organizer' },
  })).status, 403);
  const profile = await request('/users/me', {
    ...borisAuth, method: 'PATCH', body: { nickname: 'Борис', id: anna.user.id },
  });
  assert.equal(profile.data.id, boris.user.id);
  assert.equal(profile.data.nickname, 'Борис');

  const wishlistPath = room + '/wishlist';
  const empty = { notes: '', sizes: '', unwantedGifts: '', items: [] };
  const gift = { id: randomUUID(), title: 'Книга', comment: 'Фантастика', url: 'https://example.test/book' };
  const privateWishlist = { notes: 'Личная анкета', sizes: 'M', unwantedGifts: 'Сладкое', items: [gift] };
  const putWishlist = (session, body) => request(wishlistPath, { ...session, method: 'PUT', body });

  assert.deepEqual((await request(wishlistPath, borisAuth)).data, empty);
  assert.equal((await request(wishlistPath)).status, 401);
  assert.equal((await request(wishlistPath, outsiderAuth)).status, 404);
  assert.equal((await putWishlist(outsiderAuth, privateWishlist)).status, 404);
  assert.deepEqual((await putWishlist(borisAuth, { ...privateWishlist, userId: anna.user.id })).data, privateWishlist);
  assert.deepEqual((await putWishlist(borisAuth, privateWishlist)).data, privateWishlist);
  assert.deepEqual((await request(room, borisAuth)).data.wishlist, privateWishlist);
  assert.deepEqual((await request(room, auth)).data.wishlist, empty);
  assert.deepEqual((await request(wishlistPath + '?userId=' + boris.user.id, auth)).data, empty);
  assert.deepEqual((await request('/groups/' + otherGroup.data.id + '/wishlist', auth)).data, empty);

  for (const payload of [
    { items: [{ ...gift, url: 'javascript:alert(1)' }] },
    { items: [{ ...gift, url: 'https://secret@example.test/book' }] },
    { items: [{ ...gift, title: '  ' }] },
    { items: [gift, { ...gift, id: gift.id.toUpperCase() }] },
    { items: Array.from({ length: 21 }, () => ({ ...gift, id: randomUUID() })) },
    { ...privateWishlist, sizes: 'л'.repeat(201) },
  ]) {
    assert.equal((await putWishlist(borisAuth, payload)).data.error.code, 'INVALID_INPUT');
  }
  assert.deepEqual((await request(wishlistPath, borisAuth)).data, privateWishlist);

  const fullWishlist = Array.from({ length: 20 }, () => ({
    id: randomUUID(), title: 'Подарок', comment: 'Я'.repeat(300), url: 'https://example.test/' + 'a'.repeat(900),
  }));
  assert.equal((await putWishlist(dinaAuth, { items: fullWishlist })).status, 200);
  assert.equal((await putWishlist(dinaAuth, { items: [], extra: 'x'.repeat(192 * 1024) })).status, 413);
  assert.deepEqual((await putWishlist(dinaAuth, { items: [] })).data, empty);

  await stop();
  await start();
  assert.equal((await request(room, dinaAuth)).data.members.length, 3);
  assert.equal((await request('/groups', dinaAuth)).data[0].id, id);
  assert.equal((await request(room, outsiderAuth)).status, 404);
  assert.deepEqual((await request(wishlistPath, borisAuth)).data, privateWishlist);
  assert.deepEqual((await request(wishlistPath, dinaAuth)).data, empty);

  const draw = (endpoint, session) => request(endpoint + '/draw', { ...session, method: 'POST' });
  const recipient = (session) => request(room + '/recipient', session);
  const exclusionPath = room + '/exclusions';
  const noBoris = { giverId: anna.user.id, receiverId: boris.user.id };
  const noAnna = { giverId: boris.user.id, receiverId: anna.user.id };
  const edit = (session, operation, exclusions) => request(exclusionPath, {
    ...session, method: 'PATCH', body: { operation, exclusions },
  });

  assert.equal((await recipient(auth)).data.error.code, 'DRAW_NOT_READY');
  assert.deepEqual((await request(room + '/chats', auth)).data, []);
  assert.equal((await recipient(outsiderAuth)).status, 404);
  assert.equal((await draw(room, borisAuth)).status, 403);
  assert.equal((await draw(room, outsiderAuth)).status, 404);
  assert.equal((await draw('/groups/' + otherGroup.data.id, auth)).data.error.code, 'DRAW_TOO_SMALL');
  assert.equal((await edit(borisAuth, 'add', [noBoris])).status, 403);
  assert.equal((await edit(auth, 'add', [{ ...noBoris, receiverId: outsider.user.id }])).status, 400);
  assert.equal((await edit(auth, 'add', [{ ...noBoris, receiverId: anna.user.id }])).status, 400);
  assert.equal((await request(exclusionPath, {
    ...auth, method: 'PUT', body: { exclusions: [] },
  })).status, 200);

  assert.ok((await Promise.all([edit(auth, 'add', [noBoris]), edit(auth, 'add', [noAnna])]))
    .every(({ status }) => status === 200));
  assert.equal((await request(room, auth)).data.exclusions.length, 2);
  assert.deepEqual((await request(room, borisAuth)).data.exclusions, []);
  assert.equal((await draw(room, auth)).data.error.code, 'DRAW_IMPOSSIBLE');
  assert.equal((await request(room, auth)).data.status, 'lobby');
  const assignmentCount = (groupId) => database.prepare(
    'SELECT COUNT(*) AS count FROM assignments WHERE group_id = ?',
  ).get(groupId).count;
  assert.equal(assignmentCount(id), 0);
  assert.deepEqual(await inbox(auth), { entries: [], unreadCount: 0 });

  assert.deepEqual((await edit(auth, 'remove', [noAnna])).data.exclusions, [noBoris]);
  const draws = await Promise.all([draw(room, auth), draw(room, auth)]);
  assert.deepEqual(draws.map(({ status }) => status).sort(), [200, 409]);
  assert.deepEqual(draws.find(({ status }) => status === 200).data, { status: 'drawn' });
  assert.equal(draws.find(({ status }) => status === 409).data.error.code, 'DRAW_ALREADY_DONE');
  assert.equal(assignmentCount(id), 3);
  const firstInbox = await inbox(auth);
  assert.equal(firstInbox.unreadCount, 1);
  assert.deepEqual(firstInbox.entries.map(({ groupId, type, read }) => ({ groupId, type, read })), [
    { groupId: id, type: 'draw', read: false },
  ]);
  assert.equal((await inbox(dinaAuth)).unreadCount, 1);
  assert.deepEqual(await inbox(outsiderAuth), { entries: [], unreadCount: 0 });
  const drawNoticeId = firstInbox.entries[0].id;
  assert.equal((await markNotice(dinaAuth, drawNoticeId)).status, 404);
  assert.equal((await markNotice(auth, drawNoticeId)).status, 204);
  assert.equal((await markNotice(auth, drawNoticeId)).status, 204);
  assert.equal((await inbox(auth)).unreadCount, 0);

  const organizerResult = await recipient(auth);
  assert.deepEqual(organizerResult.data, { recipient: { id: dina.user.id, name: 'dina', avatar: '', wishlist: empty } });
  assert.deepEqual((await recipient(dinaAuth)).data, {
    recipient: { id: boris.user.id, name: 'Борис', avatar: '', wishlist: privateWishlist },
  });
  assert.equal((await recipient(borisAuth)).data.recipient.id, anna.user.id);
  const drawnRoom = (await request(room, auth)).data;
  assert.deepEqual(drawnRoom.recipient, organizerResult.data.recipient);
  assert.equal(drawnRoom.inviteCode, null);
  assert.deepEqual(drawnRoom.exclusions, []);
  assert.ok(!Object.hasOwn(drawnRoom, 'assignments'));
  const initialProgress = { total: 3, purchasedCount: 0, receivedCount: 0 };
  assert.deepEqual(drawnRoom.progress, initialProgress);
  assert.deepEqual((await progress(auth)).data, initialProgress);
  assert.equal((await progress(borisAuth)).status, 403);
  assert.equal((await request(room, borisAuth)).data.progress, null);
  assert.equal((await request(room + '/assignments', auth)).status, 404);
  assert.equal((await request('/groups/join', { ...outsiderAuth, ...invite })).data.error.code, 'GROUP_CLOSED');
  assert.equal((await edit(auth, 'add', [noAnna])).data.error.code, 'GROUP_CLOSED');
  assert.equal((await request(room, { ...auth, method: 'PATCH', body: { title: 'Новые настройки' } })).status, 409);

  const ownChats = async (session) => (await request(room + '/chats', session)).data;
  const ownerChats = await ownChats(auth);
  const dinaChats = await ownChats(dinaAuth);
  const borisChats = await ownChats(borisAuth);
  const chatId = ownerChats.find(({ role }) => role === 'giver').id;
  const otherChatId = dinaChats.find(({ role }) => role === 'giver').id;
  const messages = '/chats/' + chatId + '/messages';
  const otherMessages = '/chats/' + otherChatId + '/messages';
  const postMessage = (endpoint, session, body) => request(endpoint, { ...session, method: 'POST', body });
  for (const list of [ownerChats, dinaChats, borisChats]) {
    assert.equal(list.length, 2);
    assert.deepEqual(list.map(({ role }) => role).sort(), ['giver', 'receiver']);
  }
  assert.deepEqual(dinaChats.find(({ id }) => id === chatId), { id: chatId, role: 'receiver', peerName: 'Тайный Санта' });
  assert.equal(drawnRoom.recipientChatId, chatId);
  assert.equal(drawnRoom.santaChatId, ownerChats.find(({ role }) => role === 'receiver').id);
  assert.ok(!JSON.stringify(drawnRoom).includes(otherChatId));
  assert.equal((await request(room + '/chats', outsiderAuth)).status, 404);
  assert.equal((await request(messages)).status, 401);
  assert.equal((await request(messages, outsiderAuth)).status, 404);
  assert.equal((await request(messages, borisAuth)).status, 404);
  assert.equal((await request(otherMessages, auth)).status, 404);
  assert.equal((await postMessage(otherMessages, auth, { text: 'Чужой диалог' })).status, 404);
  assert.equal((await postMessage(messages, outsiderAuth, { text: 'Чужой диалог' })).status, 404);
  assert.equal((await postMessage(messages, auth, { text: '   ' })).status, 400);
  assert.equal((await postMessage(messages, auth, { text: 'а'.repeat(1001) })).status, 400);

  const requestId = randomUUID();
  const firstPayload = { text: '  Привет!  ', senderRole: 'receiver', senderId: dina.user.id, requestId };
  const duplicate = await Promise.all([
    postMessage(messages, auth, firstPayload),
    postMessage(messages, auth, firstPayload),
  ]);
  assert.deepEqual(duplicate.map(({ status }) => status).sort(), [200, 201]);
  const first = duplicate[0].data;
  assert.deepEqual(first, duplicate[1].data);
  assert.deepEqual(Object.keys(first).sort(), ['createdAt', 'id', 'senderRole', 'text']);
  assert.equal(first.text, 'Привет!');
  assert.equal(first.senderRole, 'giver');
  assert.equal((await postMessage(messages, auth, { ...firstPayload, text: 'Изменённый повтор' })).status, 409);
  const second = await postMessage(messages, dinaAuth, { text: 'Привет, Санта!', senderRole: 'giver', requestId });
  assert.equal(second.status, 201);
  assert.equal(second.data.senderRole, 'receiver');
  const third = await postMessage(messages, auth, { text: 'Какой цвет тебе нравится?' });
  assert.equal(third.status, 201);
  const other = await postMessage(otherMessages, dinaAuth, { text: 'Сообщение в другом диалоге' });
  assert.equal(other.status, 201);
  const dinaInbox = await inbox(dinaAuth);
  const newChatNotices = dinaInbox.entries.filter(({ type }) => type === 'message');
  assert.equal(dinaInbox.unreadCount, 3);
  assert.equal(newChatNotices.length, 2);
  assert.ok(newChatNotices.every((entry) => (
    entry.chatId === chatId && Object.keys(entry).sort().join() === 'chatId,groupId,id,read,title,type'
  )));
  assert.equal((await inbox(auth)).unreadCount, 1);
  assert.deepEqual(await inbox(outsiderAuth), { entries: [], unreadCount: 0 });

  const newest = (await request(messages + '?limit=2', dinaAuth)).data;
  assert.deepEqual(newest, { messages: [second.data, third.data], olderCursor: second.data.id });
  assert.deepEqual((await request(messages + '?before=' + newest.olderCursor, auth)).data, {
    messages: [first], olderCursor: null,
  });
  assert.deepEqual((await request(messages + '?after=' + first.id + '&limit=1', auth)).data, {
    messages: [second.data], olderCursor: null,
  });
  assert.deepEqual((await request(messages + '?after=' + second.data.id, auth)).data, {
    messages: [third.data], olderCursor: null,
  });
  assert.equal((await request(messages + '?before=' + other.data.id, auth)).status, 400);
  assert.equal((await request(messages + '?before=' + first.id + '&after=' + second.data.id, auth)).status, 400);
  assert.equal((await request(messages + '?limit=999', auth)).status, 400);

  const secondRoom = '/groups/' + otherGroup.data.id;
  await request(secondRoom, { ...auth, method: 'PATCH', body: { maxMembers: 4 } });
  const secondInvite = { method: 'POST', body: { code: otherGroup.data.inviteCode } };
  for (const session of [borisAuth, dinaAuth]) {
    assert.equal((await request('/groups/join', { ...session, ...secondInvite })).status, 200);
  }
  const [drawRace, joinRace] = await Promise.all([
    draw(secondRoom, auth),
    request('/groups/join', { ...outsiderAuth, ...secondInvite }),
  ]);
  assert.equal(drawRace.status, 200);
  assert.ok([200, 409].includes(joinRace.status));
  const memberCount = joinRace.status === 200 ? 4 : 3;
  assert.equal((await request(secondRoom, auth)).data.members.length, memberCount);
  assert.equal(assignmentCount(otherGroup.data.id), memberCount);

  // Emulate an existing module 4 database with assignments and messages.
  const notificationsBeforeMigration = await inbox(dinaAuth);
  database.exec(`
    DROP TABLE email_challenges;
    DROP TABLE avatars;
    ALTER TABLE sessions DROP COLUMN email_verified;
    ALTER TABLE users DROP COLUMN email_verified_at;
    ALTER TABLE assignments DROP COLUMN purchased;
    ALTER TABLE assignments DROP COLUMN received;
    ALTER TABLE assignments DROP COLUMN sent;
    ALTER TABLE groups DROP COLUMN closed_at;
    ALTER TABLE groups DROP COLUMN history_revision;
    ALTER TABLE users DROP COLUMN placeholder_group;
    PRAGMA user_version = 0;
  `);
  await stop();
  await start();
  assert.deepEqual((await recipient(auth)).data, organizerResult.data);
  assert.equal(assignmentCount(id), 3);
  assert.deepEqual((await request(messages, dinaAuth)).data.messages, [first, second.data, third.data]);
  assert.deepEqual((await progress(auth)).data, initialProgress);
  assert.equal(database.prepare('PRAGMA user_version').get().user_version, 5);
  assert.deepEqual(await inbox(dinaAuth), notificationsBeforeMigration);

  assert.equal((await markGift(outsiderAuth, 'sent')).status, 404);
  assert.equal((await request(room, dinaAuth)).data.incomingSent, false);
  const shipments = await Promise.all([
    markGift(auth, 'sent', { giverId: boris.user.id, receiverId: outsider.user.id }),
    markGift(auth, 'sent'),
  ]);
  for (const response of shipments) assert.deepEqual(response, { status: 200, data: { sent: true } });
  assert.equal((await request(room, auth)).data.sent, true);
  assert.equal((await request(room, dinaAuth)).data.incomingSent, true);
  assert.equal((await request(room, borisAuth)).data.incomingSent, false);
  const shipmentNotices = (await inbox(dinaAuth)).entries.filter(({ type }) => type === 'gift_sent');
  assert.equal(shipmentNotices.length, 1);
  assert.equal(shipmentNotices[0].groupId, id);
  assert.equal(shipmentNotices[0].chatId, null);
  assert.deepEqual(Object.keys(shipmentNotices[0]).sort(), ['chatId', 'groupId', 'id', 'read', 'title', 'type']);
  for (const session of [auth, borisAuth, outsiderAuth]) {
    assert.equal((await inbox(session)).entries.some(({ type }) => type === 'gift_sent'), false);
  }

  const countsAfterReceipt = { total: 3, purchasedCount: 0, receivedCount: 1 };
  const receipts = await Promise.all([
    markGift(dinaAuth, 'received', { receiverId: boris.user.id }),
    markGift(dinaAuth, 'received'),
  ]);
  for (const response of receipts) assert.deepEqual(response, { status: 200, data: { received: true } });
  assert.deepEqual((await progress(auth)).data, countsAfterReceipt);

  const purchases = await Promise.all([
    markGift(borisAuth, 'purchased', { giverId: anna.user.id, purchased: false }),
    markGift(borisAuth, 'purchased'),
  ]);
  for (const response of purchases) assert.deepEqual(response, { status: 200, data: { purchased: true } });
  const actualCounts = { total: 3, purchasedCount: 1, receivedCount: 1 };
  assert.equal((await progress(outsiderAuth)).status, 404);
  assert.equal((await markGift(outsiderAuth, 'purchased')).status, 404);
  assert.equal((await progress(dinaAuth)).status, 403);
  assert.deepEqual((await progress(auth)).data, actualCounts);
  const ownerRoom = (await request(room, auth)).data;
  assert.equal(ownerRoom.purchased, false);
  assert.equal(ownerRoom.received, false);
  assert.equal(ownerRoom.recipientReceived, true);
  assert.deepEqual(ownerRoom.progress, actualCounts);
  const dinaRoom = (await request(room + '?userId=' + boris.user.id, dinaAuth)).data;
  assert.equal(dinaRoom.purchased, false);
  assert.equal(dinaRoom.received, true);
  assert.equal(dinaRoom.progress, null);
  const borisRoom = (await request(room, borisAuth)).data;
  assert.equal(borisRoom.purchased, true);
  assert.equal(borisRoom.received, false);
  assert.equal(borisRoom.recipientReceived, false);
  assert.equal(borisRoom.progress, null);
  assert.deepEqual(
    database.prepare('SELECT purchased, received FROM assignments WHERE group_id = ? AND giver_id = ?').get(id, anna.user.id),
    Object.assign(Object.create(null), { purchased: 0, received: 1 }),
  );
  assert.deepEqual(
    database.prepare('SELECT purchased, received FROM assignments WHERE group_id = ? AND giver_id = ?').get(id, boris.user.id),
    Object.assign(Object.create(null), { purchased: 1, received: 0 }),
  );
  await stop();
  await start();
  assert.deepEqual((await progress(auth)).data, actualCounts);
  assert.equal((await request(room, dinaAuth)).data.received, true);
  assert.equal((await request(room, dinaAuth)).data.incomingSent, true);
  assert.equal((await inbox(dinaAuth)).entries.filter(({ type }) => type === 'gift_sent').length, 1);
  assert.equal((await request(room, borisAuth)).data.purchased, true);

  assert.deepEqual((await request(room, dinaAuth)).data.reveal, { available: false });
  assert.equal((await changeReveal(dinaAuth, 'reveal-request')).data.error.code, 'EXCHANGE_INCOMPLETE');
  for (const session of [auth, dinaAuth, borisAuth]) assert.equal((await markGift(session, 'purchased')).status, 200);
  assert.equal((await changeReveal(auth, 'reveal')).data.error.code, 'EXCHANGE_INCOMPLETE');
  for (const session of [auth, borisAuth]) assert.equal((await markGift(session, 'received')).status, 200);
  assert.equal((await changeReveal(outsiderAuth, 'reveal')).status, 404);

  const revealView = async (session) => (await request(room, session)).data.reveal;
  const initialReveal = {
    available: true, incoming: { requested: false, santaName: null }, outgoing: { requested: false, revealed: false },
  };
  assert.deepEqual(await revealView(dinaAuth), initialReveal);
  const requests = await Promise.all([
    changeReveal(dinaAuth, 'reveal-request', { userId: boris.user.id }),
    changeReveal(dinaAuth, 'reveal-request'),
  ]);
  for (const response of requests) {
    assert.equal(response.status, 200);
    assert.deepEqual(response.data.reveal.incoming, { requested: true, santaName: null });
  }
  assert.deepEqual((await revealView(auth)).outgoing, { requested: true, revealed: false });
  assert.deepEqual(await revealView(borisAuth), initialReveal);

  assert.equal((await changeReveal(dinaAuth, 'reveal', { giverId: anna.user.id })).status, 200);
  assert.deepEqual((await revealView(borisAuth)).incoming, { requested: false, santaName: 'dina' });
  assert.deepEqual((await revealView(dinaAuth)).incoming, { requested: true, santaName: null });
  assert.equal((await revealView(auth)).incoming.santaName, null);
  const consent = await Promise.all([changeReveal(auth, 'reveal'), changeReveal(auth, 'reveal')]);
  assert.ok(consent.every(({ status, data }) => status === 200 && data.reveal.outgoing.revealed));
  assert.deepEqual((await revealView(dinaAuth)).incoming, { requested: true, santaName: 'anna' });
  assert.deepEqual((await revealView(borisAuth)).incoming, { requested: false, santaName: 'dina' });
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM santa_reveals').get().count, 2);
  await stop();
  await start();
  assert.equal((await revealView(dinaAuth)).incoming.santaName, 'anna');

  const burst = await Promise.all(Array.from({ length: 31 }, (_, index) => (
    postMessage(otherMessages, dinaAuth, { text: 'Проверка лимита ' + index })
  )));
  assert.equal(burst.filter(({ status }) => status === 201).length, 30);
  assert.equal(burst.filter(({ status }) => status === 429).length, 1);
  const chatFromBoris = borisChats.find(({ role }) => role === 'giver').id;
  const borisMessages = '/chats/' + chatFromBoris + '/messages';
  assert.equal((await postMessage(borisMessages, borisAuth, { text: 'Автор удалит свой профиль' })).status, 201);
  const keepMessage = await postMessage(borisMessages, auth, { text: 'Ответ остаётся в истории' });
  assert.equal(keepMessage.status, 201);

  const close = (endpoint, session) => request(endpoint + '/close', { ...session, method: 'POST' });
  const lobbyGroup = (await create({ ...fields, title: 'Закрытие до жеребьёвки' })).data;
  const lobbyRoom = '/groups/' + lobbyGroup.id;
  assert.deepEqual(await close(lobbyRoom, auth), { status: 200, data: { closed: true } });
  assert.equal((await draw(lobbyRoom, auth)).data.error.code, 'GROUP_CLOSED');
  assert.equal((await request(lobbyRoom, auth)).data.inviteCode, null);
  assert.equal((await request('/groups/join/preview', {
    ...outsiderAuth, method: 'POST', body: { code: lobbyGroup.inviteCode },
  })).data.error.code, 'GROUP_CLOSED');
  assert.equal((await request(lobbyRoom, { ...auth, method: 'PATCH', body: { title: 'Новая группа' } })).data.error.code, 'GROUP_CLOSED');

  assert.equal((await close(room, dinaAuth)).status, 403);
  assert.equal((await close(room, outsiderAuth)).status, 404);
  assert.deepEqual(await close(room, auth), { status: 200, data: { closed: true } });
  const closedAt = database.prepare('SELECT closed_at FROM groups WHERE id = ?');
  const closedTimestamp = closedAt.get(id).closed_at;
  assert.ok(closedTimestamp > 0);
  assert.deepEqual(await close(room, auth), { status: 200, data: { closed: true } });
  assert.equal(closedAt.get(id).closed_at, closedTimestamp);
  assert.equal((await request('/groups/join', { ...outsiderAuth, ...invite })).data.error.code, 'GROUP_CLOSED');
  assert.equal((await putWishlist(borisAuth, privateWishlist)).data.error.code, 'GROUP_CLOSED');
  assert.equal((await edit(auth, 'remove', [noBoris])).data.error.code, 'GROUP_CLOSED');
  assert.equal((await markGift(auth, 'purchased')).data.error.code, 'GROUP_CLOSED');
  assert.equal((await markGift(auth, 'sent')).data.error.code, 'GROUP_CLOSED');
  assert.equal((await markGift(auth, 'received')).data.error.code, 'GROUP_CLOSED');
  assert.equal((await changeReveal(auth, 'reveal')).data.error.code, 'GROUP_CLOSED');
  assert.equal((await changeReveal(auth, 'reveal-request')).data.error.code, 'GROUP_CLOSED');
  assert.equal((await postMessage(messages, borisAuth, { text: 'Чужое сообщение' })).status, 404);
  assert.equal((await postMessage(messages, auth, { text: 'Сообщение после закрытия' })).data.error.code, 'GROUP_CLOSED');
  assert.deepEqual((await request(messages, dinaAuth)).data.messages, [first, second.data, third.data]);
  assert.deepEqual((await recipient(auth)).data, organizerResult.data);
  assert.deepEqual((await progress(auth)).data, { total: 3, purchasedCount: 3, receivedCount: 3 });
  assert.equal((await revealView(dinaAuth)).incoming.santaName, 'anna');
  assert.equal((await request('/groups', dinaAuth)).data.find((group) => group.id === id).closed, true);
  await stop();
  await start();
  assert.equal((await request(room, auth)).data.closed, true);
  assert.deepEqual((await request(messages, dinaAuth)).data.messages, [first, second.data, third.data]);

  const legacy = (await create({ ...fields, title: 'Ранее отменённая группа' })).data;
  const legacyRoom = '/groups/' + legacy.id;
  assert.equal((await request('/groups/join', { ...dinaAuth, method: 'POST', body: { code: legacy.inviteCode } })).status, 200);
  database.prepare("UPDATE groups SET status = 'cancelled' WHERE id = ?").run(legacy.id);
  const deleteGroup = (endpoint, session) => request(endpoint, { ...session, method: 'DELETE' });
  assert.equal((await deleteGroup(legacyRoom, dinaAuth)).status, 403);
  assert.equal((await deleteGroup(legacyRoom, outsiderAuth)).status, 404);

  database.prepare('UPDATE sessions SET authenticated_at = 0 WHERE user_id = ?').run(dina.user.id);
  assert.equal((await request('/users/me', { ...dinaAuth, method: 'DELETE' })).status, 403);
  assert.equal((await request('/users/me', { ...borisAuth, method: 'DELETE' })).status, 204);
  assert.equal((await request('/users/me', borisAuth)).status, 401);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM wishlists WHERE user_id = ?').get(boris.user.id).count, 0);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM users WHERE id = ? OR email = ?').get(boris.user.id, boris.user.contact).count, 0);
  const archivedRoom = (await request(room, auth)).data;
  assert.equal(archivedRoom.closed, true);
  assert.equal(archivedRoom.historyRevision, 1);
  assert.equal(archivedRoom.status, 'drawn');
  assert.equal(archivedRoom.members.length, 3);
  assert.equal(archivedRoom.members.filter(({ name }) => name === 'Удалённый участник').length, 1);
  assert.equal((await markGift(auth, 'purchased')).data.error.code, 'GROUP_CLOSED');
  assert.equal((await markGift(dinaAuth, 'received')).data.error.code, 'GROUP_CLOSED');
  assert.deepEqual((await progress(auth)).data, { total: 3, purchasedCount: 3, receivedCount: 3 });
  assert.deepEqual((await recipient(auth)).data, organizerResult.data);
  const erased = (await recipient(dinaAuth)).data.recipient;
  assert.equal(erased.name, 'Удалённый участник');
  assert.notEqual(erased.id, boris.user.id);
  assert.deepEqual(erased.wishlist, empty);
  assert.equal((await ownChats(dinaAuth)).find(({ role }) => role === 'giver').peerName, 'Удалённый участник');
  assert.equal((await revealView(dinaAuth)).incoming.santaName, 'anna');
  assert.equal((await revealView(auth)).incoming.santaName, null);
  assert.equal(assignmentCount(id), 3);
  assert.deepEqual(await ownChats(auth), ownerChats);
  assert.deepEqual((await request(messages, auth)).data.messages, [first, second.data, third.data]);
  assert.deepEqual((await request(borisMessages, auth)).data.messages, [keepMessage.data]);
  assert.equal((await request('/users/me', { ...auth, method: 'DELETE' })).status, 204);
  const handedOver = (await request(room, dinaAuth)).data;
  assert.equal(handedOver.role, 'organizer');
  assert.equal(handedOver.historyRevision, 2);
  assert.equal(handedOver.reveal.incoming.santaName, 'Удалённый участник');
  assert.deepEqual((await request(messages, dinaAuth)).data.messages, [second.data]);
  assert.equal((await request(lobbyRoom, dinaAuth)).status, 404);
  assert.equal((await request(legacyRoom, dinaAuth)).data.role, 'organizer');
  assert.equal((await deleteGroup(legacyRoom, dinaAuth)).status, 204);
  assert.equal((await deleteGroup(room, dinaAuth)).status, 204);
  assert.equal((await request(room, dinaAuth)).status, 404);
  assert.equal(assignmentCount(id), 0);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM users WHERE placeholder_group = ?').get(id).count, 0);
  assert.equal((await request('/notifications', dinaAuth)).data.entries.some(({ groupId }) => groupId === id), false);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM wishlists').get().count, 0);
});
