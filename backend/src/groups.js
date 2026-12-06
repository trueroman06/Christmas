import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { matchParticipants, validateExclusions } from '../../shared/matching.mjs';
import { transaction } from './database.js';
import { gifts } from './gifts.js';
import { reveals } from './reveals.js';
import { ApiError, groupFields, invalid, text } from './validation.js';
import { wishlists } from './wishlists.js';

function summary(row, actorId) {
  return {
    id: row.id, title: row.title, budget: row.budget, currency: row.currency,
    drawDate: row.draw_date, giftDate: row.gift_date, maxMembers: row.max_members,
    status: row.status, closed: row.closed_at !== null, historyRevision: row.history_revision,
    role: row.owner_id === actorId ? 'organizer' : 'participant',
  };
}

function requireLobby(group) {
  requireOpen(group);
  if (group.status !== 'lobby') {
    throw new ApiError(409, 'GROUP_CLOSED', 'Состав и настройки группы уже закрыты.');
  }
}

function requireOpen(group) {
  if (group.closed_at !== null) {
    throw new ApiError(409, 'GROUP_CLOSED', 'Группа закрыта.');
  }
}

function requireDrawn(group) {
  if (group.status !== 'drawn') {
    throw new ApiError(409, 'DRAW_NOT_READY', 'Действие доступно только после жеребьёвки в активном обмене.');
  }
}

function exchangeFinished({ total, purchasedCount, receivedCount }) {
  return total > 0 && purchasedCount === total && receivedCount === total;
}

export function groups(database, chats, notifications) {
  const wishlist = wishlists(database);
  const gift = gifts(database, notifications);
  const reveal = reveals(database);
  const memberships = database.prepare('SELECT * FROM members WHERE group_id = ? AND user_id = ?');
  const countMembers = database.prepare('SELECT COUNT(*) AS count FROM members WHERE group_id = ?');
  const addMember = database.prepare('INSERT INTO members (group_id, user_id) VALUES (?, ?)');
  const memberIds = database.prepare('SELECT user_id FROM members WHERE group_id = ?');
  const exclusions = database.prepare(`
    SELECT giver_id AS giverId, receiver_id AS receiverId FROM exclusions WHERE group_id = ? ORDER BY rowid
  `);
  const addExclusion = database.prepare(`
    INSERT INTO exclusions (group_id, giver_id, receiver_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING
  `);
  const removeExclusion = database.prepare('DELETE FROM exclusions WHERE group_id = ? AND giver_id = ? AND receiver_id = ?');
  const addAssignment = database.prepare('INSERT INTO assignments (group_id, giver_id, receiver_id, chat_id) VALUES (?, ?, ?, ?)');
  const ownRecipient = database.prepare(`
    SELECT users.id, users.nickname AS name, users.avatar_url AS avatar
    FROM assignments JOIN users ON users.id = assignments.receiver_id
    WHERE assignments.group_id = ? AND assignments.giver_id = ?
  `);

  function accessibleGroup(groupId, actorId) {
    const group = database.prepare(`
      SELECT groups.* FROM groups JOIN members ON members.group_id = groups.id
      WHERE groups.id = ? AND members.user_id = ?
    `).get(groupId, actorId);
    if (!group) throw new ApiError(404, 'GROUP_NOT_FOUND', 'Комната недоступна.');
    return group;
  }

  function publicMembers(groupId) {
    return database.prepare(`
      SELECT users.id, users.nickname AS name, users.avatar_url AS avatar
      FROM members JOIN users ON users.id = members.user_id
      WHERE members.group_id = ? ORDER BY members.rowid
    `).all(groupId);
  }

  function requireOrganizer(groupId, actorId) {
    const group = accessibleGroup(groupId, actorId);
    if (group.owner_id !== actorId) {
      throw new ApiError(403, 'ORGANIZER_REQUIRED', 'Это действие доступно организатору.');
    }
    return group;
  }

  function recipientView(groupId, actorId) {
    const peer = ownRecipient.get(groupId, actorId);
    return peer ? { ...peer, wishlist: wishlist.get(groupId, peer.id) } : null;
  }

  function invitation(actorId, input) {
    const code = text(input, 'Код приглашения', 64).toUpperCase();
    const group = database.prepare('SELECT * FROM groups WHERE invite_code = ?').get(code);
    if (!group) throw new ApiError(404, 'INVITE_NOT_FOUND', 'Код приглашения не найден.');
    requireOpen(group);
    const alreadyMember = Boolean(memberships.get(group.id, actorId));
    if (!alreadyMember) {
      requireLobby(group);
      if (countMembers.get(group.id).count >= group.max_members) {
        throw new ApiError(409, 'GROUP_FULL', 'В группе больше нет свободных мест.');
      }
    }
    return { id: group.id, title: group.title, alreadyMember };
  }

  return {
    create(actorId, data) {
      const fields = groupFields(data);
      return transaction(database, () => {
        const id = randomUUID();
        const inviteCode = 'SANTA-' + randomBytes(12).toString('hex').toUpperCase();
        database.prepare(`
          INSERT INTO groups (id, owner_id, title, draw_date, gift_date, budget, currency, max_members, invite_code)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(id, actorId, fields.title, fields.drawDate, fields.giftDate, fields.budget,
          fields.currency, fields.maxMembers, inviteCode);
        addMember.run(id, actorId);
        return { ...summary(accessibleGroup(id, actorId), actorId), inviteCode };
      });
    },

    list(actorId) {
      return database.prepare(`
        SELECT groups.* FROM groups JOIN members ON members.group_id = groups.id
        WHERE members.user_id = ? ORDER BY groups.rowid DESC
      `).all(actorId).map((row) => summary(row, actorId));
    },

    get(groupId, actorId) {
      const group = accessibleGroup(groupId, actorId);
      const drawn = group.status === 'drawn';
      const dialogs = drawn ? chats.list(groupId, actorId) : [];
      const progress = drawn ? gift.progress(groupId) : null;
      return {
        ...summary(group, actorId),
        members: publicMembers(groupId),
        inviteCode: group.status === 'lobby' && group.closed_at === null ? group.invite_code : null,
        wishlist: wishlist.get(groupId, actorId),
        exclusions: group.owner_id === actorId && group.status === 'lobby' && group.closed_at === null ? exclusions.all(groupId) : [],
        recipient: drawn ? recipientView(groupId, actorId) : null,
        recipientChatId: dialogs.find(({ role }) => role === 'giver')?.id ?? null,
        santaChatId: dialogs.find(({ role }) => role === 'receiver')?.id ?? null,
        ...(drawn ? gift.status(groupId, actorId) : {}),
        progress: group.owner_id === actorId ? progress : null,
        reveal: progress && exchangeFinished(progress) ? reveal.view(groupId, actorId) : { available: false },
      };
    },

    update(groupId, actorId, data) {
      return transaction(database, () => {
        const group = requireOrganizer(groupId, actorId);
        requireLobby(group);
        const fields = groupFields({ ...summary(group, actorId), ...data });
        if (fields.maxMembers < countMembers.get(groupId).count) {
          throw new ApiError(409, 'GROUP_CAPACITY', 'Лимит меньше текущего числа участников.');
        }
        database.prepare(`
          UPDATE groups SET title = ?, draw_date = ?, gift_date = ?, budget = ?, currency = ?, max_members = ?
          WHERE id = ?
        `).run(fields.title, fields.drawDate, fields.giftDate, fields.budget, fields.currency, fields.maxMembers, groupId);
        return this.get(groupId, actorId);
      });
    },

    members(groupId, actorId) {
      accessibleGroup(groupId, actorId);
      return publicMembers(groupId);
    },

    listChats(groupId, actorId) {
      const group = accessibleGroup(groupId, actorId);
      return group.status === 'drawn' ? chats.list(groupId, actorId) : [];
    },

    getWishlist(groupId, actorId) {
      accessibleGroup(groupId, actorId);
      return wishlist.get(groupId, actorId);
    },

    saveWishlist(groupId, actorId, data) {
      return transaction(database, () => {
        const group = accessibleGroup(groupId, actorId);
        requireOpen(group);
        if (group.status === 'cancelled') {
          throw new ApiError(409, 'GROUP_CANCELLED', 'Обмен отменён. Вишлист закрыт для редактирования.');
        }
        return wishlist.save(groupId, actorId, data);
      });
    },

    editExclusions(groupId, actorId, pairs, operation) {
      return transaction(database, () => {
        requireLobby(requireOrganizer(groupId, actorId));
        if (!['replace', 'add', 'remove'].includes(operation)) invalid('Укажи действие с исключениями.');
        validateExclusions(memberIds.all(groupId).map(({ user_id }) => user_id), pairs);

        if (operation === 'replace') database.prepare('DELETE FROM exclusions WHERE group_id = ?').run(groupId);
        const statement = operation === 'remove' ? removeExclusion : addExclusion;
        for (const { giverId, receiverId } of pairs) statement.run(groupId, giverId, receiverId);
        return { exclusions: exclusions.all(groupId) };
      });
    },

    draw(groupId, actorId) {
      return transaction(database, () => {
        const group = requireOrganizer(groupId, actorId);
        if (group.status === 'drawn' && group.closed_at === null) {
          throw new ApiError(409, 'DRAW_ALREADY_DONE', 'Жеребьёвка уже проведена.');
        }
        requireLobby(group);
        const pairs = matchParticipants(
          memberIds.all(groupId).map(({ user_id }) => user_id), exclusions.all(groupId), randomInt,
        );
        for (const { giverId, receiverId } of pairs) {
          addAssignment.run(groupId, giverId, receiverId, randomUUID());
        }
        database.prepare("UPDATE groups SET status = 'drawn' WHERE id = ?").run(groupId);
        notifications.forDraw(groupId);
        return { status: 'drawn' };
      });
    },

    getRecipient(groupId, actorId) {
      requireDrawn(accessibleGroup(groupId, actorId));
      const recipient = recipientView(groupId, actorId);
      if (!recipient) throw new ApiError(404, 'RECIPIENT_NOT_FOUND', 'Получатель недоступен.');
      return { recipient };
    },

    markGift(groupId, actorId, status) {
      return transaction(database, () => {
        const group = accessibleGroup(groupId, actorId);
        requireOpen(group);
        requireDrawn(group);
        if (status === 'purchased') return gift.markPurchased(groupId, actorId);
        if (status === 'sent') return gift.markSent(groupId, actorId);
        return gift.markReceived(groupId, actorId);
      });
    },

    getProgress(groupId, actorId) {
      requireDrawn(requireOrganizer(groupId, actorId));
      return gift.progress(groupId);
    },

    changeReveal(groupId, actorId, action) {
      return transaction(database, () => {
        const group = accessibleGroup(groupId, actorId);
        requireOpen(group);
        requireDrawn(group);
        if (!exchangeFinished(gift.progress(groupId))) {
          throw new ApiError(409, 'EXCHANGE_INCOMPLETE', 'Раскрытие станет доступно, когда все подтвердят покупку и получение подарков.');
        }
        if (action === 'reveal-request') reveal.request(groupId, actorId);
        else reveal.disclose(groupId, actorId);
        return { reveal: reveal.view(groupId, actorId) };
      });
    },

    close(groupId, actorId) {
      return transaction(database, () => {
        const group = requireOrganizer(groupId, actorId);
        if (group.closed_at !== null) return { closed: true };
        if (group.status === 'cancelled') throw new ApiError(409, 'GROUP_CANCELLED', 'Обмен уже отменён.');
        database.prepare('UPDATE groups SET closed_at = ? WHERE id = ?').run(Date.now(), groupId);
        return { closed: true };
      });
    },

    remove(groupId, actorId) {
      transaction(database, () => {
        requireOrganizer(groupId, actorId);
        database.prepare('DELETE FROM groups WHERE id = ?').run(groupId);
      });
    },

    preview: invitation,

    join(actorId, code) {
      return transaction(database, () => {
        const { id, alreadyMember } = invitation(actorId, code);
        if (!alreadyMember) addMember.run(id, actorId);
        return this.get(id, actorId);
      });
    },
  };
}
