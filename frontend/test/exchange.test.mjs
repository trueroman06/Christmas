import assert from 'node:assert/strict';
import test from 'node:test';
import { actions, createAssignments, emptyWishlist, groupChats, groupView, register, userNotifications } from '../src/demo/exchange.js';

function fixture() {
  const state = { profiles: [], groups: [], notifications: [], readNotifications: {}, exampleCreated: true };
  const profile = (nickname) => register(state, { nickname, contact: nickname + '@example.test' });
  const owner = profile('Owner');
  const member = profile('Member');
  const other = profile('Other');
  const outsider = profile('Outsider');
  const group = actions.createGroup(state, owner, {
    title: 'Test group', drawDate: '2099-12-10', giftDate: '2099-12-20', budget: 2000, currency: 'KZT', maxMembers: 3,
  });
  return { state, owner, member, other, outsider, group };
}

test('matching assigns one gift each, honours exclusions and rejects impossible graphs', () => {
  for (const count of [3, 4, 5, 6, 50]) {
    const members = Array.from({ length: count }, (_, index) => String(index));
    const exclusions = [{ giverId: '0', receiverId: '1' }];
    if (count >= 4) exclusions.push({ giverId: '1', receiverId: '0' });
    for (let trial = 0; trial < 20; trial++) {
      const assignments = createAssignments(members, exclusions);
      assert.equal(assignments.length, count);
      assert.equal(new Set(assignments.map(({ giverId }) => giverId)).size, count);
      assert.equal(new Set(assignments.map(({ receiverId }) => receiverId)).size, count);
      for (const { giverId, receiverId } of assignments) {
        assert.notEqual(giverId, receiverId);
        assert.ok(!exclusions.some((pair) => pair.giverId === giverId && pair.receiverId === receiverId));
      }
    }
  }
  assert.throws(() => createAssignments(['0', '1', '1'], []), /дубликаты/);
  assert.throws(() => createAssignments(['0', '1'], []), /минимум три/);
  assert.throws(() => createAssignments(['0', '1', '2'], [{ giverId: '0', receiverId: '3' }]), /Проверь/);
  assert.throws(() => createAssignments(['0', '1', '2'], [
    { giverId: '0', receiverId: '1' }, { giverId: '0', receiverId: '2' },
  ]), /невозможно/);
});

test('joining, drawing and chat preserve the separate views of organizer and participants', () => {
  const { state, owner, member, other, outsider, group } = fixture();
  assert.throws(() => actions.previewJoin(state, member, 'BAD-CODE'), /не найден/);
  assert.equal(actions.previewJoin(state, member, group.inviteCode).alreadyMember, false);
  assert.equal(actions.joinGroup(state, member, group.inviteCode), group.id);
  assert.equal(actions.joinGroup(state, member, group.inviteCode), group.id);
  actions.joinGroup(state, other, group.inviteCode);
  assert.throws(() => actions.joinGroup(state, outsider, group.inviteCode), /мест/);
  assert.throws(() => actions.draw(state, member, group.id), /организатору/);
  const blockers = [{ giverId: owner, receiverId: member }, { giverId: owner, receiverId: other }];
  actions.exclusion(state, owner, group.id, blockers);
  assert.throws(() => actions.draw(state, owner, group.id), /невозможно/);
  assert.equal(groupView(state, owner, group.id).status, 'lobby');
  assert.equal(userNotifications(state, owner).length, 0);
  actions.exclusion(state, owner, group.id, blockers, true);
  actions.wishlist(state, member, group.id, { ...emptyWishlist, sizes: 'M' });
  actions.draw(state, owner, group.id);
  assert.throws(() => actions.draw(state, owner, group.id), /закрыты/);
  assert.throws(() => actions.joinGroup(state, outsider, group.inviteCode), /закрыты/);
  assert.equal(groupView(state, outsider, group.id), null);
  assert.equal(groupView(state, member, group.id).progress, null);
  const giver = [owner, other].find((id) => groupView(state, id, group.id).recipient.id === member);
  const view = groupView(state, giver, group.id);
  assert.equal(view.recipient.wishlist.sizes, 'M');
  assert.equal(groupChats(state, member, group.id).length, 2);
  assert.deepEqual(groupChats(state, outsider, group.id), []);
  const incoming = groupChats(state, member, group.id).find(({ id }) => id === view.recipientChatId);
  assert.equal(incoming.peerName, 'Тайный Санта');
  assert.throws(() => actions.sendMessage(state, outsider, group.id, incoming.id, 'test'), /недоступна/);
  actions.sendMessage(state, giver, group.id, incoming.id, 'Первое сообщение');
  actions.sendMessage(state, member, group.id, incoming.id, 'Ответ');
  const dialog = groupChats(state, member, group.id).find(({ id }) => id === incoming.id);
  assert.deepEqual(dialog.messages.map(({ senderRole }) => senderRole), ['giver', 'receiver']);
  assert.ok(!JSON.stringify(dialog).includes(giver));
  const notice = userNotifications(state, member).find(({ type }) => type === 'message');
  actions.readNotification(state, member, notice.id);
  assert.equal(userNotifications(state, member).find(({ id }) => id === notice.id).read, true);
});

test('gift statuses are idempotent and reveal is personal and limited to delivery', () => {
  const { state, owner, member, other, group } = fixture();
  for (const id of [member, other]) actions.joinGroup(state, id, group.inviteCode);
  actions.draw(state, owner, group.id);
  actions.giftStatus(state, owner, group.id, 'purchased');
  actions.giftStatus(state, owner, group.id, 'purchased');
  const recipient = groupView(state, owner, group.id).recipient.id;
  actions.giftStatus(state, owner, group.id, 'sent');
  actions.giftStatus(state, owner, group.id, 'sent');
  assert.equal(groupView(state, owner, group.id).sent, true);
  assert.equal(groupView(state, recipient, group.id).incomingSent, true);
  assert.equal(userNotifications(state, recipient).filter(({ type }) => type === 'gift_sent').length, 1);
  assert.equal(userNotifications(state, owner).some(({ type }) => type === 'gift_sent'), false);
  actions.giftStatus(state, member, group.id, 'received');
  assert.equal(groupView(state, owner, group.id).recipientReceived, recipient === member);
  assert.deepEqual(groupView(state, owner, group.id).progress, { total: 3, purchasedCount: 1, receivedCount: 1 });
  assert.throws(() => actions.finish(state, member, group.id, 'reveal'), /день вручения/);
  actions.demoDelivery(state, owner, group.id);
  assert.equal(userNotifications(state, member).filter(({ type }) => type === 'gift').length, 1);
  assert.throws(() => actions.finish(state, owner, group.id, 'reveal'), /получения/);
  actions.finish(state, member, group.id, 'reveal');
  assert.ok(groupView(state, member, group.id).santaName);
  assert.equal(groupView(state, owner, group.id).santaName, null);
  assert.throws(() => actions.finish(state, member, group.id, 'anonymous'), /уже сохранён/);
  for (const id of [owner, other]) {
    actions.giftStatus(state, id, group.id, 'received');
    actions.finish(state, id, group.id, 'anonymous');
  }
  assert.equal(groupView(state, owner, group.id).completed, true);
  assert.equal(groupView(state, other, group.id).santaName, null);
  actions.deleteProfile(state, member);
  assert.equal(groupView(state, owner, group.id).status, 'cancelled');
  assert.equal(groupChats(state, owner, group.id).length, 0);
  assert.equal(groupView(state, member, group.id), null);
});
