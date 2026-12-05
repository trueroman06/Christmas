import { randomUUID } from 'node:crypto';
import { transaction } from './database.js';
import { ApiError, invalid, text } from './validation.js';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function pagination({ before, after, limit }) {
  if ((before !== null && !uuid.test(before)) || (after !== null && !uuid.test(after)) || (before && after)) {
    invalid('Укажи одну корректную границу истории чата.');
  }
  if (limit !== null && !/^(?:[1-9]|[1-4]\d|50)$/.test(limit)) invalid('Выбери размер страницы от 1 до 50.');
  return Number(limit ?? 30);
}

export function chats(database, notifications) {
  const owned = database.prepare(`
    SELECT chat_id AS id, 'giver' AS role, users.nickname AS peerName
    FROM assignments JOIN users ON users.id = assignments.receiver_id
    WHERE group_id = ? AND giver_id = ?
    UNION ALL
    SELECT chat_id AS id, 'receiver' AS role, 'Тайный Санта' AS peerName
    FROM assignments WHERE group_id = ? AND receiver_id = ?
  `);
  const membership = database.prepare(`
    SELECT CASE WHEN giver_id = ? THEN 'giver' ELSE 'receiver' END AS role,
      assignments.group_id AS groupId, giver_id AS giverId, receiver_id AS receiverId, groups.closed_at AS closedAt
    FROM assignments JOIN groups ON groups.id = assignments.group_id
    WHERE chat_id = ? AND (giver_id = ? OR receiver_id = ?) AND groups.status = 'drawn'
  `);
  const position = database.prepare('SELECT sequence FROM messages WHERE chat_id = ? AND id = ?');
  const fields = 'id, sender_role AS senderRole, text, created_at AS createdAt';
  const latest = database.prepare(`SELECT ${fields} FROM messages WHERE chat_id = ? ORDER BY sequence DESC LIMIT ?`);
  const older = database.prepare(`SELECT ${fields} FROM messages WHERE chat_id = ? AND sequence < ? ORDER BY sequence DESC LIMIT ?`);
  const newer = database.prepare(`SELECT ${fields} FROM messages WHERE chat_id = ? AND sequence > ? ORDER BY sequence ASC LIMIT ?`);
  const prior = database.prepare(`SELECT ${fields} FROM messages WHERE chat_id = ? AND sender_role = ? AND request_id = ?`);
  const insert = database.prepare(`
    INSERT INTO messages (id, chat_id, sender_role, text, created_at, request_id) VALUES (?, ?, ?, ?, ?, ?)
  `);

  function accessFor(chatId, actorId) {
    const access = membership.get(actorId, chatId, actorId, actorId);
    if (!access) throw new ApiError(404, 'CHAT_NOT_FOUND', 'Диалог недоступен.');
    return access;
  }

  return {
    list(groupId, actorId) {
      return owned.all(groupId, actorId, groupId, actorId);
    },

    history(chatId, actorId, query) {
      accessFor(chatId, actorId);
      const limit = pagination(query);
      const { before, after } = query;
      const cursor = before || after;
      const boundary = cursor && position.get(chatId, cursor.toLowerCase());
      if (cursor && !boundary) invalid('Сообщение для продолжения истории не найдено.');
      if (after) return { messages: newer.all(chatId, boundary.sequence, limit), olderCursor: null };
      const rows = before ? older.all(chatId, boundary.sequence, limit + 1) : latest.all(chatId, limit + 1);
      const messages = rows.slice(0, limit).reverse();
      return { messages, olderCursor: rows.length > limit ? messages[0].id : null };
    },

    send(chatId, actorId, data) {
      return transaction(database, () => {
        const { role: senderRole, groupId, giverId, receiverId, closedAt } = accessFor(chatId, actorId);
        const message = text(data.text, 'Сообщение', 1000);
        let requestId = data.requestId ?? null;
        if (requestId !== null) {
          if (typeof requestId !== 'string' || !uuid.test(requestId)) invalid('Проверь идентификатор отправки.');
          requestId = requestId.toLowerCase();
          const existing = prior.get(chatId, senderRole, requestId);
          if (existing) {
            if (existing.text !== message) {
              throw new ApiError(409, 'MESSAGE_REQUEST_CONFLICT', 'Этот идентификатор уже использован для другого сообщения.');
            }
            return { created: false, message: existing };
          }
        }
        if (closedAt !== null) {
          throw new ApiError(409, 'GROUP_CLOSED', 'Группа закрыта. Переписка доступна для чтения.');
        }

        const id = randomUUID();
        const createdAt = new Date().toISOString();
        insert.run(id, chatId, senderRole, message, createdAt, requestId);
        notifications.forMessage(senderRole === 'giver' ? receiverId : giverId, groupId, chatId, id);
        return { created: true, message: { id, senderRole, text: message, createdAt } };
      });
    },
  };
}
