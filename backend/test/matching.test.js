import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import test from 'node:test';
import { matchParticipants } from '../../shared/matching.mjs';

function hasSolution(members, blocked, index = 0, used = new Set()) {
  if (index === members.length) return true;
  const giver = members[index];
  return members.some((receiver) => {
    if (giver === receiver || used.has(receiver) || blocked.has(giver + ':' + receiver)) return false;
    used.add(receiver);
    const found = hasSolution(members, blocked, index + 1, used);
    used.delete(receiver);
    return found;
  });
}

test('random directed graphs agree with exhaustive search and preserve all pairing invariants', () => {
  for (const count of [3, 4, 5, 6]) {
    const members = Array.from({ length: count }, (_, index) => String(index));
    for (let trial = 0; trial < 60; trial++) {
      const exclusions = [];
      for (const giverId of members) {
        for (const receiverId of members) {
          if (giverId !== receiverId && randomInt(100) < trial) exclusions.push({ giverId, receiverId });
        }
      }
      const blocked = new Set(exclusions.map(({ giverId, receiverId }) => giverId + ':' + receiverId));
      if (!hasSolution(members, blocked)) {
        assert.throws(() => matchParticipants(members, exclusions, randomInt), { code: 'DRAW_IMPOSSIBLE' });
        continue;
      }
      const pairs = matchParticipants(members, exclusions, randomInt);
      assert.equal(pairs.length, count);
      assert.deepEqual(pairs.map(({ giverId }) => giverId).sort(), members);
      assert.deepEqual(pairs.map(({ receiverId }) => receiverId).sort(), members);
      assert.ok(pairs.every(({ giverId, receiverId }) => (
        giverId !== receiverId && !blocked.has(giverId + ':' + receiverId)
      )));
    }
  }
});
