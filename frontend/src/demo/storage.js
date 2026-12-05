import { getUser } from './exchange';

const storageKey = 'secret-santa-demo-v1';
const sessionKey = 'secret-santa-demo-user';
const emptyState = { profiles: [], groups: [], notifications: [], readNotifications: {} };

function readState() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) ?? structuredClone(emptyState);
  } catch {
    return structuredClone(emptyState);
  }
}

export function getSession() {
  return sessionStorage.getItem(sessionKey);
}

export function setSession(id) {
  if (id) sessionStorage.setItem(sessionKey, id);
  else sessionStorage.removeItem(sessionKey);
}

export function editDemo(operation, userId, ...args) {
  const state = readState();
  if (userId && !getUser(state, userId).isLoggedIn) {
    throw new Error('Демо-профиль больше недоступен. Войди ещё раз.');
  }
  const result = operation(state, ...args);
  localStorage.setItem(storageKey, JSON.stringify(state));
  return { state, result };
}

export { readState };

export function subscribeDemo(listener) {
  function handleStorage(event) {
    if (event.key === storageKey || event.key === null) listener(readState());
  }
  window.addEventListener('storage', handleStorage);
  return () => window.removeEventListener('storage', handleStorage);
}
