import { ApiError } from './validation.js';

export function gifts(database, notifications) {
  const outgoing = database.prepare('SELECT purchased, sent, received FROM assignments WHERE group_id = ? AND giver_id = ?');
  const incoming = database.prepare('SELECT sent, received FROM assignments WHERE group_id = ? AND receiver_id = ?');
  const purchase = database.prepare('UPDATE assignments SET purchased = 1 WHERE group_id = ? AND giver_id = ? AND purchased = 0');
  const receipt = database.prepare('UPDATE assignments SET received = 1 WHERE group_id = ? AND receiver_id = ? AND received = 0');
  const shipment = database.prepare(`
    UPDATE assignments SET sent = 1 WHERE group_id = ? AND giver_id = ? AND sent = 0 RETURNING receiver_id
  `);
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
      const myGift = outgoing.get(groupId, actorId);
      const santaGift = incoming.get(groupId, actorId);
      return {
        purchased: Boolean(myGift?.purchased),
        sent: Boolean(myGift?.sent),
        recipientReceived: Boolean(myGift?.received),
        incomingSent: Boolean(santaGift?.sent),
        received: Boolean(santaGift?.received),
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
    markSent(groupId, actorId) {
      const shipmentRow = shipment.get(groupId, actorId);
      if (shipmentRow) notifications.forGiftSent(shipmentRow.receiver_id, groupId);
      else if (!outgoing.get(groupId, actorId)) {
        throw new ApiError(404, 'GIFT_NOT_FOUND', 'Назначение для этого статуса недоступно.');
      }
      return { sent: true };
    },
    progress(groupId) {
      return totals.get(groupId);
    },
  };
}
