import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/database.js';
import { emailAuthSettings } from '../src/email-auth.js';
import { mailTransport } from '../src/mail.js';
import { createApiServer } from '../src/server.js';

async function fixture(t, authSettings) {
  const directory = await mkdtemp(join(tmpdir(), 'santa-profile-'));
  const path = join(directory, 'test.sqlite');
  let server;
  let origin;
  let database;
  async function start(settings) {
    database = openDatabase(path);
    server = createApiServer(database, undefined, settings);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
  }
  async function stop() {
    server.close();
    await once(server, 'close');
    database.close();
  }
  async function request(path, { method = 'GET', token, body } = {}) {
    const response = await fetch(origin + '/api' + path, {
      method, headers: {
        ...(token && { Authorization: 'Bearer ' + token }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  }
  await start(authSettings);
  t.after(async () => {
    await stop();
    await rm(directory, { recursive: true, force: true });
  });
  return {
    request,
    mail: (email) => execFileSync(process.execPath, [
      fileURLToPath(new URL('../src/mail-preview.js', import.meta.url)), email,
    ], { encoding: 'utf8', env: { ...process.env, SANTA_DB_PATH: path } }),
    get database() { return database; },
    image: (path) => fetch(origin + path),
    restart: async (settings = authSettings) => { await stop(); await start(settings); },
  };
}

const profile = { nickname: 'Анна', contact: 'anna@example.test', password: 'test password' };
const photo = {
  contentType: 'image/png',
  data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aSAAAAABJRU5ErkJggg==',
};

test('uploaded avatars persist across restart and are removed on replacement and account deletion', async (t) => {
  const app = await fixture(t);
  const { data: { token, user } } = await app.request('/auth/register', { method: 'POST', body: profile });
  const patch = (body, session = token) => app.request('/users/me', { method: 'PATCH', token: session, body });
  assert.equal((await patch({ avatar: photo }, 'invalid')).status, 401);
  const invalid = await patch({ nickname: 'Другое имя', avatar: { ...photo, contentType: 'image/svg+xml' } });
  assert.equal(invalid.status, 400);
  assert.equal((await app.request('/users/me', { token })).data.nickname, profile.nickname);
  assert.equal((await patch({ avatar: { ...photo, data: Buffer.alloc(1024 * 1024 + 1).toString('base64') } })).status, 413);

  const first = await patch({ avatar: photo });
  assert.equal(first.status, 200);
  const firstUrl = first.data.avatarUrl;
  await app.restart();
  const image = await app.image(firstUrl);
  assert.equal(image.headers.get('content-type'), photo.contentType);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), Buffer.from(photo.data, 'base64'));
  assert.equal((await patch({ nickname: 'Новое имя' })).data.avatarUrl, firstUrl);

  const replacement = await patch({ avatar: photo, userId: 'ignored' });
  const replacementUrl = replacement.data.avatarUrl;
  assert.notEqual(replacementUrl, firstUrl);
  assert.equal((await app.image(firstUrl)).status, 404);
  assert.equal((await patch({ avatar: null })).data.avatarUrl, '');
  assert.equal((await app.image(replacementUrl)).status, 404);

  const last = await patch({ avatar: photo });
  assert.equal((await app.request('/users/me', { method: 'DELETE', token })).status, 204);
  assert.equal((await app.image(last.data.avatarUrl)).status, 404);
  assert.equal(app.database.prepare('SELECT id FROM avatars WHERE user_id = ?').get(user.id), undefined);
});

test('code mode protects registration, invalidates old sessions and enforces one-time login codes', async (t) => {
  const app = await fixture(t);
  const existing = { ...profile, contact: 'old@example.test' };
  const old = await app.request('/auth/register', { method: 'POST', body: existing });
  const sessionDuration = (userId) => app.database.prepare(
    'SELECT expires_at - authenticated_at AS duration FROM sessions WHERE user_id = ?',
  ).get(userId).duration;
  const day = 24 * 60 * 60_000;
  assert.equal(sessionDuration(old.data.user.id), 7 * day);
  const settings = emailAuthSettings({ SANTA_AUTH_MODE: 'code' });
  let clock = Date.now();
  await app.restart({ ...settings, now: () => clock });
  assert.equal((await app.request('/users/me', { token: old.data.token })).status, 401);

  const post = (action, body) => app.request('/auth/' + action, { method: 'POST', body });
  function getCode(contact) {
    const row = app.database.prepare('SELECT preview, code_hash FROM email_challenges WHERE email = ?').get(contact);
    const code = /Твой код: (\d{6})/.exec(row.preview)[1];
    assert.notEqual(row.code_hash, code);
    return code;
  }

  const rememberRegistration = { ...profile, rememberMe: true };
  const request = await post('register', rememberRegistration);
  assert.equal(request.status, 202);
  assert.deepEqual(Object.keys(request.data), ['challengeId']);
  assert.equal(app.database.prepare('SELECT id FROM users WHERE email = ?').get(profile.contact), undefined);
  assert.equal((await post('register', profile)).status, 429);
  const registration = { ...rememberRegistration, ...request.data, code: getCode(profile.contact) };
  assert.ok(app.mail(profile.contact).includes(registration.code));
  const registered = await post('register', registration);
  assert.equal(registered.status, 201);
  assert.equal(sessionDuration(registered.data.user.id), 30 * day);
  assert.equal((await post('register', registration)).status, 409);
  assert.equal(app.database.prepare('SELECT id FROM email_challenges WHERE email = ?').get(profile.contact), undefined);
  assert.match(app.mail(profile.contact), /пока нет писем/);

  assert.equal((await post('login', { ...existing, password: 'wrong password' })).status, 401);
  const initial = await post('login', existing);
  assert.equal(initial.status, 202);
  const correct = getCode(existing.contact);
  const wrong = correct === '000000' ? '000001' : '000000';
  for (let attempt = 0; attempt < 5; attempt++) {
    assert.equal((await post('login', { ...existing, ...initial.data, code: wrong })).status, 400);
  }
  assert.equal((await post('login', { ...existing, ...initial.data, code: correct })).status, 400);
  clock += 60_000;
  const resent = await post('login', existing);
  assert.equal(resent.status, 202);
  assert.equal((await post('login', { ...existing, ...initial.data, code: correct })).status, 400);
  const expired = getCode(existing.contact);
  clock += 600_000;
  assert.equal((await post('login', { ...existing, ...resent.data, code: expired })).status, 400);
  const fresh = await post('login', existing);
  const credentials = { ...existing, ...fresh.data, code: getCode(existing.contact), rememberMe: true };
  const retries = await Promise.all([post('login', credentials), post('login', credentials)]);
  assert.deepEqual(retries.map(({ status }) => status).sort(), [200, 400]);
  const session = retries.find(({ status }) => status === 200).data;
  assert.equal(session.user.id, old.data.user.id);
  assert.equal((await app.request('/users/me', session)).data.id, old.data.user.id);
});

test('Brevo sends code emails over HTTPS, and production cannot start with capture', async () => {
  const configured = { SANTA_EMAIL_MODE: 'brevo', SANTA_EMAIL_FROM: 'sender@example.test', BREVO_API_KEY: 'test-key' };
  assert.throws(() => emailAuthSettings({ RENDER: 'true' }), /настрой отправку/);
  assert.throws(() => emailAuthSettings(configured), /SANTA_AUTH_CODE_SECRET/);
  assert.ok(emailAuthSettings({ ...configured, SANTA_AUTH_CODE_SECRET: 'a'.repeat(32) }));

  const calls = [];
  const send = mailTransport(configured, async (url, options) => {
    calls.push({ url, options });
    return Response.json({ messageId: 'test' }, { status: 201 });
  });
  const id = 'f21fe477-10b8-47d0-a214-2e80b1431628';
  assert.equal(await send({ id, kind: 'auth', email: profile.contact, subject: 'Код', text: 'Твой код: 123456' }), null);
  assert.equal(calls[0].url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(calls[0].options.headers['api-key'], configured.BREVO_API_KEY);
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    sender: { email: configured.SANTA_EMAIL_FROM, name: 'Тайный Санта' },
    to: [{ email: profile.contact }],
    subject: 'Код',
    textContent: 'Твой код: 123456',
    headers: { idempotencyKey: id },
  });
});
