const BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const tokenKey = 'santa_token';
const sessionExpiredEvent = 'santa:session-expired';

export function avatarSource(url) {
  return url?.startsWith('/api/avatars/') ? BASE_URL + url.slice('/api'.length) : url;
}

function avatarPayload(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Object.assign(new Error('Не удалось прочитать фото.'), { status: 400 }));
    reader.onload = () => resolve({ contentType: file.type, data: reader.result.split(',')[1] });
    reader.readAsDataURL(file);
  });
}

function failureMessage(status) {
  if ([502, 503, 504].includes(status)) {
    const local = import.meta.env.DEV || ['localhost', '127.0.0.1'].includes(window.location.hostname);
    if (local) return 'Локальный API недоступен. Запусти npm run dev и открой адрес Local из терминала.';
    return 'API временно недоступен. Попробуй ещё раз позже.';
  }
  return `Ошибка сервера (${status})`;
}

export function sessionToken() {
  return sessionStorage.getItem(tokenKey) ?? localStorage.getItem(tokenKey);
}

export function setSessionToken(token, rememberMe = false) {
  if (rememberMe) {
    localStorage.setItem(tokenKey, token);
    sessionStorage.removeItem(tokenKey);
  } else {
    sessionStorage.setItem(tokenKey, token);
    localStorage.removeItem(tokenKey);
  }
}

export function clearSessionToken(token = sessionToken()) {
  if (!token) return;
  if (localStorage.getItem(tokenKey) === token) localStorage.removeItem(tokenKey);
  if (sessionStorage.getItem(tokenKey) === token) {
    // A different tab can have a remembered login. Keep this tab signed out.
    if (localStorage.getItem(tokenKey)) sessionStorage.setItem(tokenKey, '');
    else sessionStorage.removeItem(tokenKey);
  }
}

export function watchSession(onExpired) {
  function syncRememberedSession(event) {
    if (event.storageArea === localStorage && (event.key === tokenKey || event.key === null)
        && sessionStorage.getItem(tokenKey) === null) {
      window.location.reload();
    }
  }
  window.addEventListener(sessionExpiredEvent, onExpired);
  window.addEventListener('storage', syncRememberedSession);
  return () => {
    window.removeEventListener(sessionExpiredEvent, onExpired);
    window.removeEventListener('storage', syncRememberedSession);
  };
}

async function request(path, options = {}) {
  const token = sessionToken();

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorMessage = failureMessage(response.status);
    let errorCode;
    try {
      const errData = await response.json();
      errorMessage = errData.error?.message || errData.detail || errData.message || errorMessage;
      errorCode = errData.error?.code;
    } catch {
      // игнорируем, если тело ответа не JSON
    }
    if (response.status === 401 && errorCode === 'UNAUTHENTICATED' && token && sessionToken() === token) {
      clearSessionToken(token);
      window.dispatchEvent(new Event(sessionExpiredEvent));
    }
    throw Object.assign(new Error(errorMessage), { status: response.status, code: errorCode });
  }

  if (response.status === 204) return null;
  return response.json();
}

export const santaApi = {
  getNotifications: (signal) => request('/notifications', { signal }),
  readNotification: (id) => request(`/notifications/${id}/read`, { method: 'PATCH' }),
  register: (data) => request('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  signIn: (contact, password, rememberMe, proof) => request('/auth/login', {
    method: 'POST', body: JSON.stringify({ contact, password, rememberMe, ...proof }),
  }),
  signOut: () => request('/auth/logout', { method: 'POST' }),
  // 1. ПРОФИЛЬ ПОЛЬЗОВАТЕЛЯ
  getMe: () => request('/users/me'),
  updateMe: async ({ avatarFile, ...data }) => {
    if (avatarFile !== undefined) data.avatar = avatarFile ? await avatarPayload(avatarFile) : null;
    return request('/users/me', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },
  deleteMe: () =>
    request('/users/me', {
      method: 'DELETE',
    }),

  // 2. ГРУППЫ И УЧАСТНИКИ
  createGroup: (data) =>
    request('/groups', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getMyGroups: () => request('/groups'),
  getGroupById: (groupId) => request(`/groups/${groupId}`),
  closeGroup: (groupId) => request(`/groups/${groupId}/close`, { method: 'POST' }),
  deleteGroup: (groupId) => request(`/groups/${groupId}`, { method: 'DELETE' }),
  updateGroup: (groupId, data) =>
    request(`/groups/${groupId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  joinGroupByCode: (code) =>
    request('/groups/join', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  previewInvitation: (code) => request('/groups/join/preview', {
    method: 'POST', body: JSON.stringify({ code }),
  }),
  getGroupMembers: (groupId) => request(`/groups/${groupId}/members`),

  // 3. ТАЙНЫЙ САНТА И ПОДАРКИ
  saveWishlist: (groupId, data) =>
    request(`/groups/${groupId}/wishlist`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  setExclusions: (groupId, exclusions) =>
    request(`/groups/${groupId}/exclusions`, {
      method: 'PUT',
      body: JSON.stringify({ exclusions }),
    }),
  editExclusions: (groupId, exclusions, operation) => request(`/groups/${groupId}/exclusions`, {
    method: 'PATCH',
    body: JSON.stringify({ exclusions, operation }),
  }),
  runDraw: (groupId) =>
    request(`/groups/${groupId}/draw`, {
      method: 'POST',
    }),
  getRecipient: (groupId) => request(`/groups/${groupId}/recipient`),
  markGiftPurchased: (groupId) =>
    request(`/groups/${groupId}/purchased`, {
      method: 'POST',
    }),
  markGiftReceived: (groupId) =>
    request(`/groups/${groupId}/received`, {
      method: 'POST',
    }),
  getGroupProgress: (groupId) => request(`/groups/${groupId}/progress`),
  requestReveal: (groupId) => request(`/groups/${groupId}/reveal-request`, { method: 'POST' }),
  revealToRecipient: (groupId) => request(`/groups/${groupId}/reveal`, { method: 'POST' }),

  // 4. ЧАТЫ И СООБЩЕНИЯ
  getGroupChats: (groupId, signal) => request(`/groups/${groupId}/chats`, { signal }),
  getChatMessages: (chatId, { before, after, signal } = {}) => {
    const params = new URLSearchParams();
    if (before) params.set('before', before);
    if (after) params.set('after', after);
    return request(`/chats/${chatId}/messages?${params}`, { signal });
  },
  sendChatMessage: (chatId, text, requestId) =>
    request(`/chats/${chatId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text, requestId }),
    }),
};
