import { api } from './client';

// ---- Профиль ----
export const getMe       = ()        => api.get('/users/me');
export const patchMe     = (data)    => api.patch('/users/me', data);
export const deleteMe    = ()        => api.del('/users/me');

// ---- Группы ----
export const createGroup = (data)    => api.post('/groups', data);
export const getGroups   = ()        => api.get('/groups');
export const getGroup    = (id)      => api.get(`/groups/${id}`);
export const patchGroup  = (id, data)=> api.patch(`/groups/${id}`, data);
export const joinGroup   = (code)    => api.post('/groups/join', { code });
export const getMembers  = (id)      => api.get(`/groups/${id}/members`);

// ---- Тайный Санта ----
export const putWishlist   = (id, data) => api.put(`/groups/${id}/wishlist`, data);
export const putExclusions = (id, data) => api.put(`/groups/${id}/exclusions`, data);
export const startDraw     = (id)       => api.post(`/groups/${id}/draw`);
export const getRecipient  = (id)       => api.get(`/groups/${id}/recipient`);
export const markPurchased = (id)       => api.post(`/groups/${id}/purchased`);
export const markReceived  = (id)       => api.post(`/groups/${id}/received`);
export const getProgress   = (id)       => api.get(`/groups/${id}/progress`);

// ---- Чаты ----
export const getChats    = (groupId) => api.get(`/groups/${groupId}/chats`);
export const getMessages = (chatId)  => api.get(`/chats/${chatId}/messages`);
export const sendMessage = (chatId, text) =>
  api.post(`/chats/${chatId}/messages`, { text });