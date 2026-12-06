import { randomUUID } from 'node:crypto';
import { transaction } from './database.js';
import { ApiError } from './validation.js';

export function notifications(database, { verifiedEmailOnly = false } = {}) {
  const enqueue = database.prepare(`
    INSERT INTO notifications (id, user_id, group_id, chat_id, type, event_key, created_at, email_due_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, event_key) DO NOTHING
  `);
  const members = database.prepare('SELECT user_id FROM members WHERE group_id = ?');
  const pendingReminders = database.prepare(`
    SELECT groups.id AS groupId, members.user_id AS userId FROM groups
    JOIN members ON members.group_id = groups.id
    WHERE groups.status = 'drawn' AND groups.closed_at IS NULL AND groups.gift_date BETWEEN ? AND ?
    AND NOT EXISTS (SELECT 1 FROM notifications
      WHERE notifications.user_id = members.user_id AND event_key = 'gift:' || groups.id)
  `);
  const inbox = database.prepare(`
    SELECT notifications.id, type, group_id AS groupId, chat_id AS chatId, groups.title, read_at AS readAt
    FROM notifications JOIN groups ON groups.id = notifications.group_id
    WHERE user_id = ? ORDER BY read_at IS NOT NULL, notifications.rowid DESC LIMIT 50
  `);
  const countUnread = database.prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL');
  const read = database.prepare('UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?');
  const nextEmail = database.prepare(`
    SELECT notifications.id, type, created_at AS createdAt, attempts, users.email AS email
    FROM notifications JOIN users ON users.id = notifications.user_id
    JOIN groups ON groups.id = notifications.group_id
    WHERE groups.closed_at IS NULL AND email_sent_at IS NULL AND email_due_at <= ?
      AND (? = 0 OR users.email_verified_at IS NOT NULL)
    ORDER BY email_due_at, notifications.rowid LIMIT 1
  `);
  const lease = database.prepare('UPDATE notifications SET attempts = ?, email_due_at = ? WHERE id = ?');
  const sent = database.prepare('UPDATE notifications SET email_sent_at = ?, email_preview = ? WHERE id = ? AND attempts = ?');
  const retry = database.prepare('UPDATE notifications SET email_due_at = ? WHERE id = ? AND attempts = ?');

  function add(userId, groupId, chatId, type, resourceId, now) {
    enqueue.run(randomUUID(), userId, groupId, chatId, type, type + ':' + resourceId, now, now);
  }

  return {
    forDraw(groupId, now = Date.now()) {
      for (const { user_id: userId } of members.all(groupId)) add(userId, groupId, null, 'draw', groupId, now);
    },
    forMessage(userId, groupId, chatId, messageId, now = Date.now()) {
      add(userId, groupId, chatId, 'message', messageId, now);
    },
    forGiftSent(userId, groupId, now = Date.now()) {
      add(userId, groupId, null, 'gift_sent', groupId, now);
    },
    scheduleReminders(today, tomorrow, now) {
      transaction(database, () => {
        for (const { userId, groupId } of pendingReminders.all(today, tomorrow)) {
          add(userId, groupId, null, 'gift', groupId, now);
        }
      });
    },
    list(userId) {
      const entries = inbox.all(userId).map(({ readAt, ...entry }) => ({ ...entry, read: readAt !== null }));
      return { entries, unreadCount: countUnread.get(userId).count };
    },
    markRead(id, userId) {
      if (read.run(Date.now(), id, userId).changes === 0) {
        throw new ApiError(404, 'NOTIFICATION_NOT_FOUND', 'Уведомление недоступно.');
      }
    },
    claimEmail(now) {
      return transaction(database, () => {
        const item = nextEmail.get(now, Number(verifiedEmailOnly));
        if (!item) return null;
        item.attempts += 1;
        lease.run(item.attempts, now + 60_000, item.id);
        return item;
      });
    },
    completeEmail(item, now, preview) {
      sent.run(now, preview, item.id, item.attempts);
    },
    retryEmail(item, now) {
      const delay = Math.min(60, 2 ** Math.min(item.attempts - 1, 6)) * 60_000;
      retry.run(now + delay, item.id, item.attempts);
    },
  };
}
