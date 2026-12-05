// Базовый URL API. Поменяй, когда друг даст адрес.
// Если фронт и бэк на одном хосте — оставь '/api' или ''.
export const BASE_URL = 'http://localhost:8000';

// Заголовки. Пока без токена (TODO: auth).
export function authHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('token');
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

// Имена полей — «рабочий вариант», TODO: подтвердить с бэком.
export const FIELDS = {
  group: {
    id: 'id',
    title: 'title',
    budget: 'budget',
    drawDate: 'drawDate',
    giftDate: 'giftDate',
    maxMembers: 'maxMembers',
    inviteCode: 'inviteCode',
    role: 'role',          // 'org' | 'member'
    status: 'status',      // 'draft' | 'drawn' | 'finished'
  },
  user: {
    id: 'id',
    nickname: 'nickname',
    avatar: 'avatar',
    phone: 'phone',
    email: 'email',
  },
};