import assert from 'node:assert/strict';
import test from 'node:test';
import { openDatabase } from '../src/database.js';
import { emailDelivery, notificationJobs } from '../src/notification-jobs.js';
import { notifications } from '../src/notifications.js';

test('reminders use the calendar, retry email, and keep a private local preview', async (t) => {
  const database = openDatabase(':memory:');
  t.after(() => database.close());
  database.exec(`
    INSERT INTO users (id, email, nickname, avatar_url, salt, password_hash)
    VALUES ('anna', 'anna@example.test', 'Anna', '', 'salt', 'hash');
    INSERT INTO groups (id, owner_id, title, budget, currency, draw_date, gift_date, max_members, status, invite_code)
    VALUES ('soon', 'anna', 'Coming up', 100, 'KZT', '2026-12-25', '2026-12-29', 3, 'drawn', 'one'),
           ('later', 'anna', 'Later', 100, 'KZT', '2026-12-25', '2026-12-30', 3, 'drawn', 'two'),
           ('past', 'anna', 'Past', 100, 'KZT', '2026-12-25', '2026-12-27', 3, 'drawn', 'three'),
           ('lobby', 'anna', 'Waiting', 100, 'KZT', '2026-12-25', '2026-12-28', 3, 'lobby', 'four'),
           ('closed', 'anna', 'Closed', 100, 'KZT', '2026-12-25', '2026-12-28', 3, 'drawn', 'five');
    UPDATE groups SET closed_at = 1 WHERE id = 'closed';
    INSERT INTO members VALUES ('soon', 'anna'), ('later', 'anna'), ('past', 'anna'), ('lobby', 'anna'), ('closed', 'anna');
  `);
  const store = notifications(database);
  let clock = Date.UTC(2026, 11, 27, 20);
  store.forDraw('soon', clock);
  store.forDraw('soon', clock);
  store.forDraw('closed', clock);
  store.forGiftSent('anna', 'soon', clock);
  store.forGiftSent('anna', 'soon', clock);
  const capture = emailDelivery({});
  const attempted = [];
  let errors = 0;
  const run = notificationJobs(store, async (job) => {
    attempted.push(job);
    if (job.type === 'draw' && job.attempts === 1) throw new Error('temporary mail error');
    return capture(job);
  }, { now: () => clock, timeZone: 'Asia/Qyzylorda', onDeliveryError: () => { errors += 1; } });

  await run();
  assert.equal(errors, 1);
  assert.deepEqual(attempted.map(({ type }) => type), ['draw', 'gift_sent', 'gift']);
  assert.deepEqual(store.list('anna').entries.map(({ type, groupId }) => [type, groupId]), [
    ['gift', 'soon'], ['gift_sent', 'soon'], ['draw', 'closed'], ['draw', 'soon'],
  ]);
  assert.equal(store.list('anna').unreadCount, 4);
  await run();
  assert.equal(attempted.length, 3);
  clock += 60_000;
  await run();
  assert.equal(attempted.length, 4);
  assert.equal(attempted[3].id, attempted[0].id);
  assert.equal(attempted[3].attempts, 2);
  assert.equal(database.prepare("SELECT email_sent_at FROM notifications WHERE group_id = 'closed'").get().email_sent_at, null);
  const previews = database.prepare('SELECT email_preview AS preview FROM notifications WHERE email_preview IS NOT NULL ORDER BY rowid').all();
  assert.match(previews[0].preview, /Жеребьёвка проведена/);
  assert.match(previews[1].preview, /Тайный Санта отправил тебе подарок/);
  assert.match(previews[2].preview, /Приближается вручение подарков/);
  assert.ok(previews.every(({ preview }) => !preview.includes('anna') && !preview.includes('Coming up')));
});

test('configured email sends a generic body and a stable provider idempotency key', async () => {
  const requests = [];
  const deliver = emailDelivery({
    SANTA_EMAIL_MODE: 'resend',
    RESEND_API_KEY: 'test-only-key',
    SANTA_EMAIL_FROM: 'santa@example.test',
  }, async (url, options) => {
    requests.push({ url, options });
    return new Response('{}', { status: requests.length === 1 ? 503 : 200 });
  });
  const job = { id: 'notification-one', type: 'message', email: 'recipient@example.test', chatId: 'hidden-chat' };
  await assert.rejects(deliver(job), /HTTP 503/);
  assert.equal(await deliver(job), null);
  assert.equal(requests.length, 2);
  for (const { url, options } of requests) {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(options.headers['Idempotency-Key'], 'santa-notification/notification-one');
    assert.deepEqual(Object.keys(JSON.parse(options.body)).sort(), ['from', 'subject', 'text', 'to']);
    assert.deepEqual(JSON.parse(options.body).to, ['recipient@example.test']);
    assert.ok(!options.body.includes(job.chatId));
  }
});
