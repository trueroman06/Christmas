export class DrawError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function validateExclusions(memberIds, exclusions) {
  const members = new Set(memberIds);
  if (!Array.isArray(exclusions) || exclusions.length > members.size * (members.size - 1)
    || exclusions.some((pair) => !pair || pair.giverId === pair.receiverId
      || !members.has(pair.giverId) || !members.has(pair.receiverId))) {
    throw new DrawError('INVALID_EXCLUSIONS', 'Проверь участников в исключениях. Выбери двух разных участников группы.');
  }
}

function shuffle(values, randomIndex) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const other = randomIndex(index + 1);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function matchParticipants(memberIds, exclusions, randomIndex) {
  if (memberIds.length < 3) {
    throw new DrawError('DRAW_TOO_SMALL', 'Для жеребьёвки нужно минимум три участника.');
  }
  if (new Set(memberIds).size !== memberIds.length) {
    throw new DrawError('DRAW_DUPLICATE_MEMBERS', 'В составе есть дубликаты.');
  }
  validateExclusions(memberIds, exclusions);

  const blocked = new Map(memberIds.map((id) => [id, new Set([id])]));
  for (const { giverId, receiverId } of exclusions) blocked.get(giverId).add(receiverId);
  const allowed = new Map(memberIds.map((giverId) => [
    giverId, shuffle(memberIds.filter((receiverId) => !blocked.get(giverId).has(receiverId)), randomIndex),
  ]));
  const match = new Map();

  function assign(giverId, visited) {
    for (const receiverId of allowed.get(giverId)) {
      if (visited.has(receiverId)) continue;
      visited.add(receiverId);
      if (!match.has(receiverId) || assign(match.get(receiverId), visited)) {
        match.set(receiverId, giverId);
        return true;
      }
    }
    return false;
  }

  for (const giverId of shuffle(memberIds, randomIndex)) {
    if (!assign(giverId, new Set())) {
      throw new DrawError('DRAW_IMPOSSIBLE', 'С этими исключениями распределить подарки невозможно. Измени исключения и попробуй ещё раз.');
    }
  }

  return Array.from(match, ([receiverId, giverId]) => ({ giverId, receiverId }));
}
