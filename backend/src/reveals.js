import { ApiError } from './validation.js';

export function reveals(database) {
  const incoming = database.prepare(`
    SELECT assignments.chat_id AS chatId, requested_at AS requestedAt,
      CASE WHEN revealed_at IS NOT NULL THEN users.nickname END AS santaName
    FROM assignments JOIN users ON users.id = assignments.giver_id
    LEFT JOIN santa_reveals ON santa_reveals.chat_id = assignments.chat_id
    WHERE assignments.group_id = ? AND assignments.receiver_id = ?
  `);
  const outgoing = database.prepare(`
    SELECT assignments.chat_id AS chatId, requested_at AS requestedAt, revealed_at AS revealedAt
    FROM assignments LEFT JOIN santa_reveals ON santa_reveals.chat_id = assignments.chat_id
    WHERE assignments.group_id = ? AND assignments.giver_id = ?
  `);
  const request = database.prepare(`
    INSERT INTO santa_reveals (chat_id, requested_at) VALUES (?, ?)
    ON CONFLICT (chat_id) DO UPDATE SET requested_at = excluded.requested_at
    WHERE santa_reveals.requested_at IS NULL AND santa_reveals.revealed_at IS NULL
  `);
  const reveal = database.prepare(`
    INSERT INTO santa_reveals (chat_id, revealed_at) VALUES (?, ?)
    ON CONFLICT (chat_id) DO UPDATE SET revealed_at = excluded.revealed_at WHERE santa_reveals.revealed_at IS NULL
  `);

  function assignment(query, groupId, actorId) {
    const row = query.get(groupId, actorId);
    if (!row) throw new ApiError(404, 'REVEAL_NOT_FOUND', 'Назначение для раскрытия недоступно.');
    return row;
  }

  return {
    view(groupId, actorId) {
      const ownSanta = assignment(incoming, groupId, actorId);
      const ownRecipient = assignment(outgoing, groupId, actorId);
      return {
        available: true,
        incoming: { requested: ownSanta.requestedAt !== null, santaName: ownSanta.santaName },
        outgoing: { requested: ownRecipient.requestedAt !== null, revealed: ownRecipient.revealedAt !== null },
      };
    },
    request(groupId, actorId) {
      request.run(assignment(incoming, groupId, actorId).chatId, Date.now());
    },
    disclose(groupId, actorId) {
      reveal.run(assignment(outgoing, groupId, actorId).chatId, Date.now());
    },
  };
}
