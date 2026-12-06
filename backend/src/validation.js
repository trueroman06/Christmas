export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function invalid(message) {
  throw new ApiError(400, 'INVALID_INPUT', message);
}

export function text(value, label, maxLength, optional = false) {
  if (typeof value !== 'string' || value.trim().length > maxLength || (!optional && !value.trim())) {
    invalid(`Проверь поле «${label}».`);
  }
  return value.trim();
}

export function email(value) {
  const address = text(value, 'Почта', 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) invalid('Введи корректный адрес почты.');
  return address;
}

export function password(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) {
    invalid('Пароль должен содержать от 8 до 128 символов.');
  }
  return value;
}

export function profileFields({ nickname, avatarUrl }, current = {}) {
  const name = text(nickname ?? current.nickname, 'Имя', 60);
  if (avatarUrl == null) return { nickname: name, avatarUrl: current.avatarUrl ?? '' };
  const avatar = text(avatarUrl, 'Аватар', 1000, true);
  if (avatar && !URL.canParse(avatar)) invalid('Введи корректную ссылку на аватар.');
  if (avatar && !['http:', 'https:'].includes(new URL(avatar).protocol)) {
    invalid('Ссылка на аватар должна начинаться с http или https.');
  }
  return { nickname: name, avatarUrl: avatar };
}

function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid('Проверь даты обмена.');
  const parsed = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) {
    invalid('Проверь даты обмена.');
  }
  return value;
}

export function groupFields(data) {
  const title = text(data.title, 'Название', 80);
  const drawDate = calendarDate(data.drawDate);
  const giftDate = calendarDate(data.giftDate);
  const { budget, currency, maxMembers } = data;
  if (giftDate < drawDate) invalid('Дата вручения должна быть в день жеребьёвки или позже.');
  if (!Number.isSafeInteger(budget) || budget < 0 || budget > 10_000_000_000) invalid('Проверь бюджет.');
  if (!['KZT', 'RUB'].includes(currency)) invalid('Выбери валюту KZT или RUB.');
  if (!Number.isInteger(maxMembers) || maxMembers < 3 || maxMembers > 100) {
    invalid('Лимит группы должен быть от 3 до 100 участников.');
  }
  return { title, drawDate, giftDate, budget, currency, maxMembers };
}
