import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { transaction } from './database.js';
import { ApiError, email, password, profileFields } from './validation.js';

const deriveKey = promisify(scrypt);
const sessionDuration = 7 * 24 * 60 * 60_000;
const recentLogin = 10 * 60_000;
const dummySalt = randomBytes(16).toString('hex');
const dummyHash = Buffer.alloc(64);

const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const privateProfile = (row) => ({
  id: row.id, nickname: row.nickname, contact: row.email, avatarUrl: row.avatar_url,
});

export function accounts(database) {
  const transferOwnedGroups = database.prepare(`
    UPDATE groups AS owned SET owner_id = (
      SELECT members.user_id FROM members JOIN users ON users.id = members.user_id
      WHERE members.group_id = owned.id AND members.user_id != ? AND users.placeholder_group IS NULL
      ORDER BY members.rowid LIMIT 1
    )
    WHERE owner_id = ? AND EXISTS (
      SELECT 1 FROM members JOIN users ON users.id = members.user_id
      WHERE members.group_id = owned.id AND members.user_id != ? AND users.placeholder_group IS NULL
    )
  `);
  const drawnGroups = database.prepare(`
    SELECT groups.id FROM groups JOIN members ON members.group_id = groups.id
    WHERE groups.status = 'drawn' AND members.user_id = ? AND groups.owner_id != ?
  `);
  const insertPlaceholder = database.prepare(`
    INSERT INTO users (id, email, nickname, avatar_url, salt, password_hash, placeholder_group)
    VALUES (?, ?, 'Удалённый участник', '', '', '', ?)
  `);
  const addPlaceholder = database.prepare('INSERT INTO members (group_id, user_id) VALUES (?, ?)');
  const replaceGiver = database.prepare('UPDATE assignments SET giver_id = ? WHERE group_id = ? AND giver_id = ?');
  const replaceReceiver = database.prepare('UPDATE assignments SET receiver_id = ? WHERE group_id = ? AND receiver_id = ?');
  const archive = database.prepare(`
    UPDATE groups SET closed_at = COALESCE(closed_at, ?), history_revision = history_revision + 1 WHERE id = ?
  `);
  const authoredMessages = `
    SELECT messages.id FROM messages JOIN assignments ON assignments.chat_id = messages.chat_id
    WHERE (messages.sender_role = 'giver' AND assignments.giver_id = ?)
      OR (messages.sender_role = 'receiver' AND assignments.receiver_id = ?)
  `;
  const deleteMessageNotices = database.prepare(`
    DELETE FROM notifications WHERE type = 'message' AND event_key IN (
      SELECT 'message:' || id FROM (${authoredMessages})
    )
  `);
  const deleteMessages = database.prepare(`DELETE FROM messages WHERE id IN (${authoredMessages})`);

  function issueSession(id) {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
    database.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(hashToken(token), id, now + sessionDuration, now);
    return token;
  }

  return {
    async register(data) {
      const contact = email(data.contact);
      const secret = password(data.password);
      const { nickname, avatarUrl } = profileFields(data);
      const salt = randomBytes(16).toString('hex');
      const hash = (await deriveKey(secret, salt, 64)).toString('hex');
      return transaction(database, () => {
        if (database.prepare('SELECT id FROM users WHERE email = ?').get(contact)) {
          throw new ApiError(409, 'EMAIL_IN_USE', 'Профиль с такой почтой уже есть.');
        }
        const id = randomUUID();
        database.prepare('INSERT INTO users (id, email, nickname, avatar_url, salt, password_hash) VALUES (?, ?, ?, ?, ?, ?)')
          .run(id, contact, nickname, avatarUrl, salt, hash);
        return { token: issueSession(id), user: { id, nickname, contact, avatarUrl } };
      });
    },

    async login(data) {
      const contact = email(data.contact);
      const secret = password(data.password);
      const user = database.prepare('SELECT * FROM users WHERE email = ? AND placeholder_group IS NULL').get(contact);
      const stored = user ? Buffer.from(user.password_hash, 'hex') : dummyHash;
      const supplied = await deriveKey(secret, user?.salt ?? dummySalt, 64);
      if (!timingSafeEqual(stored, supplied) || !user) {
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'Неверная почта или пароль.');
      }
      return transaction(database, () => {
        if (!database.prepare('SELECT id FROM users WHERE id = ?').get(user.id)) {
          throw new ApiError(401, 'INVALID_CREDENTIALS', 'Неверная почта или пароль.');
        }
        return { token: issueSession(user.id), user: privateProfile(user) };
      });
    },

    authenticate(authorization) {
      const token = /^Bearer ([\w-]{43})$/i.exec(authorization ?? '')?.[1];
      const session = token && database.prepare(`
        SELECT users.*, sessions.token_hash, sessions.authenticated_at FROM sessions
        JOIN users ON users.id = sessions.user_id
        WHERE token_hash = ? AND expires_at > ? AND users.placeholder_group IS NULL
      `).get(hashToken(token), Date.now());
      if (!session) throw new ApiError(401, 'UNAUTHENTICATED', 'Войди в аккаунт.');
      return { user: privateProfile(session), tokenHash: session.token_hash, authenticatedAt: session.authenticated_at };
    },

    update(user, data) {
      const fields = profileFields(data, user);
      database.prepare('UPDATE users SET nickname = ?, avatar_url = ? WHERE id = ?')
        .run(fields.nickname, fields.avatarUrl, user.id);
      return { ...user, ...fields };
    },

    logout(session) {
      database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(session.tokenHash);
    },

    remove(session) {
      if (Date.now() - session.authenticatedAt > recentLogin) {
        throw new ApiError(403, 'RECENT_LOGIN_REQUIRED', 'Для удаления снова войди в аккаунт.');
      }
      transaction(database, () => {
        const { id } = session.user;
        const now = Date.now();
        transferOwnedGroups.run(id, id, id);
        deleteMessageNotices.run(id, id);
        deleteMessages.run(id, id);
        for (const { id: groupId } of drawnGroups.all(id, id)) {
          const placeholder = randomUUID();
          insertPlaceholder.run(placeholder, 'deleted:' + placeholder, groupId);
          addPlaceholder.run(groupId, placeholder);
          replaceGiver.run(placeholder, groupId, id);
          replaceReceiver.run(placeholder, groupId, id);
          archive.run(now, groupId);
        }
        database.prepare('DELETE FROM users WHERE id = ?').run(id);
      });
    },
  };
}
