import { matchParticipants } from '../../../shared/matching.mjs';

const today = () => localDate(new Date());

function localDate(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
}

export function safeUrl(value) {
  const url = String(value ?? '').trim();
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (['http:', 'https:'].includes(parsed.protocol)) return parsed.href;
  } catch {
    // Invalid URLs use the same validation message as unsupported schemes.
  }
  throw new Error('Укажи ссылку, начинающуюся с http:// или https://.');
}

export const emptyWishlist = { notes: '', sizes: '', unwantedGifts: '', items: [] };

export function createAssignments(memberIds, exclusions) {
  return matchParticipants(memberIds, exclusions, (upper) => Math.floor(Math.random() * upper)).map((pair) => ({
    ...pair, chatId: crypto.randomUUID(), purchased: false, sent: false, received: false, messages: [],
  }));
}

function newGroup(data, ownerId) {
  return {
    ...data,
    id: crypto.randomUUID(),
    inviteCode: 'SANTA-' + crypto.randomUUID().slice(0, 8).toUpperCase(),
    ownerId,
    memberIds: [ownerId],
    wishlists: {},
    exclusions: [],
    assignments: [],
    choices: {},
    deliveryDemo: false,
    status: 'lobby',
  };
}

function publicProfile(profile) {
  return { id: profile.id, name: profile.nickname, avatar: profile.avatarUrl };
}

function findProfile(state, id) {
  return state.profiles.find((profile) => profile.id === id);
}

function groupFor(state, userId, groupId) {
  const group = state.groups.find(({ id, memberIds }) => id === groupId && memberIds.includes(userId));
  if (!group) throw new Error('Комната недоступна.');
  return group;
}

function requireOrganizer(group, userId) {
  if (group.ownerId !== userId) throw new Error('Это действие доступно организатору.');
}

function requireLobby(group) {
  if (group.status !== 'lobby') throw new Error('Состав и настройки уже закрыты для изменений.');
}

function requireDraw(group) {
  if (group.status !== 'drawn') throw new Error('Сначала нужно провести жеребьёвку.');
}

function giftDay(group) {
  return group.deliveryDemo || today() >= group.giftDate;
}

function notify(state, userId, groupId, type, chatId) {
  state.notifications.push({ id: crypto.randomUUID(), userId, groupId, type, chatId });
}

function findInvitation(state, userId, code) {
  const group = state.groups.find((item) => item.inviteCode === code);
  if (!group) throw new Error('Код приглашения не найден.');
  if (group.memberIds.includes(userId)) return group;
  requireLobby(group);
  if (group.memberIds.length >= group.maxMembers) throw new Error('В группе больше нет свободных мест.');
  return group;
}

function seedExample(state, userId) {
  const guests = ['Артём', 'Мария', 'Данил'].map((nickname) => ({
    id: crypto.randomUUID(), nickname, avatarUrl: '',
  }));
  const group = newGroup({
    title: 'Новогодний обмен друзей', drawDate: '2026-12-20', giftDate: '2026-12-29',
    budget: 1500, currency: 'RUB', maxMembers: 10,
  }, userId);
  group.inviteCode = 'SANTA-2026';
  group.memberIds.push(...guests.map(({ id }) => id));
  for (const { id } of guests) {
    group.wishlists[id] = {
      ...emptyWishlist, notes: 'Люблю настольные игры и уютные вечера.', sizes: 'Носки 38–40',
      unwantedGifts: 'Сладости с орехами',
      items: [{ id: crypto.randomUUID(), title: 'Листовой чай', comment: 'Например, улун', url: '' }],
    };
  }
  state.profiles.push(...guests);
  state.groups.push(group);
  state.exampleCreated = true;
}

export function register(state, { nickname, contact, avatarUrl }) {
  const email = contact.trim().toLowerCase();
  if (state.profiles.some((profile) => profile.contact === email)) {
    throw new Error('Демо-профиль с такой почтой уже есть. Войди в него.');
  }
  const profile = { id: crypto.randomUUID(), contact: email, nickname: nickname.trim(), avatarUrl: safeUrl(avatarUrl) };
  state.profiles.push(profile);
  if (!state.exampleCreated) seedExample(state, profile.id);
  return profile.id;
}

export function signIn(state, contact) {
  const profile = state.profiles.find((item) => item.contact === contact.trim().toLowerCase());
  if (!profile) throw new Error('Демо-профиль с такой почтой не найден.');
  return profile.id;
}

export function getUser(state, id) {
  const profile = findProfile(state, id);
  return profile ? { ...profile, isLoggedIn: true } : { nickname: 'Гость', avatarUrl: '', isLoggedIn: false };
}

export function groupSummaries(state, userId) {
  return state.groups.filter(({ memberIds }) => memberIds.includes(userId)).map((group) => ({
    id: group.id,
    title: group.title,
    budget: group.budget,
    currency: group.currency,
    drawDate: group.drawDate,
    giftDate: group.giftDate,
    role: group.ownerId === userId ? 'organizer' : 'participant',
    status: group.status,
  }));
}

export function groupView(state, userId, groupId) {
  const summary = groupSummaries(state, userId).find(({ id }) => id === groupId);
  if (!summary) return null;
  const group = groupFor(state, userId, groupId);
  const outgoing = group.assignments.find(({ giverId }) => giverId === userId);
  const incoming = group.assignments.find(({ receiverId }) => receiverId === userId);
  const choice = group.choices[userId];
  const organizer = summary.role === 'organizer';
  return {
    ...summary,
    members: group.memberIds.map((id) => publicProfile(findProfile(state, id))),
    inviteCode: group.status === 'lobby' ? group.inviteCode : null,
    wishlist: group.wishlists[userId] || emptyWishlist,
    exclusions: organizer && group.status === 'lobby' ? group.exclusions : [],
    recipient: outgoing ? {
      ...publicProfile(findProfile(state, outgoing.receiverId)),
      wishlist: group.wishlists[outgoing.receiverId] || emptyWishlist,
    } : null,
    purchased: outgoing?.purchased || false,
    sent: outgoing?.sent || false,
    recipientReceived: outgoing?.received || false,
    incomingSent: incoming?.sent || false,
    received: incoming?.received || false,
    recipientChatId: outgoing?.chatId,
    santaChatId: incoming?.chatId,
    isGiftDay: giftDay(group),
    choice,
    santaName: choice === 'reveal' && incoming ? findProfile(state, incoming.giverId).nickname : null,
    completed: group.status === 'drawn' && group.memberIds.every((id) => group.choices[id]),
    progress: organizer ? {
      total: group.memberIds.length,
      purchasedCount: group.assignments.filter(({ purchased }) => purchased).length,
      receivedCount: group.assignments.filter(({ received }) => received).length,
    } : null,
  };
}

export function groupChats(state, userId, groupId) {
  const group = state.groups.find(({ id, memberIds }) => id === groupId && memberIds.includes(userId));
  if (!group) return [];
  return group.assignments.flatMap(({ chatId, giverId, receiverId, messages }) => {
    if (giverId !== userId && receiverId !== userId) return [];
    const role = giverId === userId ? 'giver' : 'receiver';
    return [{
      id: chatId, role,
      peerName: role === 'giver' ? findProfile(state, receiverId).nickname : 'Тайный Санта',
      messages: messages.map(({ id, senderRole, text, createdAt }) => ({ id, senderRole, text, createdAt })),
    }];
  }).sort((left, right) => left.role.localeCompare(right.role));
}

export function userNotifications(state, userId) {
  const groups = groupSummaries(state, userId);
  const titles = new Map(groups.map(({ id, title }) => [id, title]));
  const reminders = state.groups.flatMap((group) => {
    if (!titles.has(group.id) || group.status !== 'drawn' || group.choices[userId]) return [];
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (group.giftDate > localDate(tomorrow) && !group.deliveryDemo) return [];
    return [{ id: 'gift-' + group.id, groupId: group.id, type: 'gift' }];
  });
  return [...reminders, ...state.notifications.filter((entry) => entry.userId === userId).reverse()]
    .filter(({ groupId }) => titles.has(groupId))
    .map(({ id, groupId, type, chatId }) => ({
      id, groupId, type, chatId, title: titles.get(groupId),
      read: state.readNotifications[userId]?.includes(id) ?? false,
    }));
}

export const actions = {
  editProfile(state, id, { nickname, avatarUrl }) {
    Object.assign(findProfile(state, id), { nickname: nickname.trim(), avatarUrl: safeUrl(avatarUrl) });
  },

  deleteProfile(state, id) {
    state.profiles = state.profiles.filter((profile) => profile.id !== id);
    state.groups = state.groups.filter((group) => group.ownerId !== id);
    const cancelled = new Set();
    for (const group of state.groups.filter(({ memberIds }) => memberIds.includes(id))) {
      group.memberIds = group.memberIds.filter((memberId) => memberId !== id);
      delete group.wishlists[id];
      group.exclusions = group.exclusions.filter(({ giverId, receiverId }) => giverId !== id && receiverId !== id);
      if (group.status === 'drawn') {
        group.status = 'cancelled';
        group.assignments = [];
        group.choices = {};
        cancelled.add(group.id);
      }
    }
    delete state.readNotifications[id];
    const existingGroups = new Set(state.groups.map((group) => group.id));
    state.notifications = state.notifications.filter(({ userId, groupId }) =>
      userId !== id && existingGroups.has(groupId) && !cancelled.has(groupId));
  },

  createGroup(state, id, data) {
    const group = newGroup(data, id);
    state.groups.push(group);
    return { id: group.id, title: group.title, inviteCode: group.inviteCode };
  },

  previewJoin(state, id, code) {
    const group = findInvitation(state, id, code);
    return { id: group.id, title: group.title, alreadyMember: group.memberIds.includes(id) };
  },

  joinGroup(state, id, code) {
    const group = findInvitation(state, id, code);
    if (!group.memberIds.includes(id)) group.memberIds.push(id);
    return group.id;
  },

  wishlist(state, id, groupId, wishlist) {
    const group = groupFor(state, id, groupId);
    if (group.status === 'cancelled') throw new Error('Обмен отменён.');
    group.wishlists[id] = { ...wishlist, items: wishlist.items.map((item) => ({
      ...item, title: item.title.trim(), url: safeUrl(item.url),
    })) };
  },

  exclusion(state, id, groupId, pairs, remove = false) {
    const group = groupFor(state, id, groupId);
    requireOrganizer(group, id);
    requireLobby(group);
    for (const { giverId, receiverId } of pairs) {
      if (giverId === receiverId || !group.memberIds.includes(giverId) || !group.memberIds.includes(receiverId)) {
        throw new Error('Выбери двух разных участников.');
      }
      const matches = (pair) => pair.giverId === giverId && pair.receiverId === receiverId;
      if (remove) group.exclusions = group.exclusions.filter((pair) => !matches(pair));
      else if (!group.exclusions.some(matches)) group.exclusions.push({ giverId, receiverId });
    }
  },

  draw(state, id, groupId) {
    const group = groupFor(state, id, groupId);
    requireOrganizer(group, id);
    requireLobby(group);
    group.assignments = createAssignments(group.memberIds, group.exclusions);
    group.status = 'drawn';
    group.memberIds.forEach((memberId) => notify(state, memberId, groupId, 'draw'));
  },

  giftStatus(state, id, groupId, kind) {
    const group = groupFor(state, id, groupId);
    requireDraw(group);
    if (kind === 'purchased') group.assignments.find(({ giverId }) => giverId === id).purchased = true;
    if (kind === 'received') group.assignments.find(({ receiverId }) => receiverId === id).received = true;
    if (kind === 'sent') {
      const outgoing = group.assignments.find(({ giverId }) => giverId === id);
      if (outgoing.sent) return;
      outgoing.sent = true;
      notify(state, outgoing.receiverId, groupId, 'gift_sent');
    }
  },

  demoDelivery(state, id, groupId) {
    const group = groupFor(state, id, groupId);
    requireOrganizer(group, id);
    requireDraw(group);
    group.deliveryDemo = true;
  },

  finish(state, id, groupId, choice) {
    const group = groupFor(state, id, groupId);
    requireDraw(group);
    if (!giftDay(group) || !group.assignments.some(({ receiverId, received }) => receiverId === id && received)) {
      throw new Error('Завершить участие можно в день вручения после подтверждения получения.');
    }
    if (group.choices[id]) throw new Error('Твой выбор уже сохранён.');
    if (choice !== 'reveal' && choice !== 'anonymous') throw new Error('Выбери, как завершить участие.');
    group.choices[id] = choice;
  },

  sendMessage(state, id, groupId, chatId, value) {
    const group = groupFor(state, id, groupId);
    requireDraw(group);
    const pair = group.assignments.find((assignment) => assignment.chatId === chatId
      && (assignment.giverId === id || assignment.receiverId === id));
    if (!pair) throw new Error('Диалог недоступен.');
    const text = value.trim();
    if (!text || text.length > 1000) throw new Error('Сообщение должно содержать от 1 до 1000 символов.');
    const senderRole = pair.giverId === id ? 'giver' : 'receiver';
    pair.messages.push({ id: crypto.randomUUID(), senderRole, text, createdAt: new Date().toISOString() });
    notify(state, senderRole === 'giver' ? pair.receiverId : pair.giverId, groupId, 'message', chatId);
  },

  readNotification(state, id, notificationId) {
    if (!userNotifications(state, id).some((entry) => entry.id === notificationId)) return;
    state.readNotifications[id] ??= [];
    if (!state.readNotifications[id].includes(notificationId)) state.readNotifications[id].push(notificationId);
  },
};

export function formatBudget({ budget, currency }) {
  return new Intl.NumberFormat('ru', { style: 'currency', currency, maximumFractionDigits: 2 }).format(budget);
}

export function formatDate(value) {
  return value?.split('-').reverse().join('.');
}
