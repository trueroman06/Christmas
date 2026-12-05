import { ApiError } from './validation.js';

export function gifts(database) {
  const outgoing = database.prepare('SELECT purchased FROM assignments WHERE group_id = ? AND giver_id = ?');
  const incoming = database.prepare('SELECT received FROM assignments WHERE group_id = ? AND receiver_id = ?');
  const purchase = database.prepare('UPDATE assignments SET purchased = 1 WHERE group_id = ? AND giver_id = ? AND purchased = 0');
  const receipt = database.prepare('UPDATE assignments SET received = 1 WHERE group_id = ? AND receiver_id = ? AND received = 0');
  const totals = database.prepare(`
    SELECT COUNT(*) AS total, COALESCE(SUM(purchased), 0) AS purchasedCount, COALESCE(SUM(received), 0) AS receivedCount
    FROM assignments WHERE group_id = ?
  `);

  function mark(update, lookup, groupId, actorId) {
    if (update.run(groupId, actorId).changes === 0 && !lookup.get(groupId, actorId)) {
      throw new ApiError(404, 'GIFT_NOT_FOUND', 'Назначение для этого статуса недоступно.');
    }
  }

  return {
    status(groupId, actorId) {
      return {
        purchased: Boolean(outgoing.get(groupId, actorId)?.purchased),
        received: Boolean(incoming.get(groupId, actorId)?.received),
      };
    },
    markPurchased(groupId, actorId) {
      mark(purchase, outgoing, groupId, actorId);
      return { purchased: true };
    },
    markReceived(groupId, actorId) {
      mark(receipt, incoming, groupId, actorId);
      return { received: true };
    },
    progress(groupId) {
      return totals.get(groupId);
    },
  };
}
