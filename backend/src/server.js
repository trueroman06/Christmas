import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { DrawError } from '../../shared/matching.mjs';
import { accounts } from './accounts.js';
import { avatars, maxAvatarSize } from './avatars.js';
import { chats } from './chats.js';
import { databasePath, openDatabase } from './database.js';
import { emailAuth, emailAuthSettings } from './email-auth.js';
import { groups } from './groups.js';
import { emailDelivery, notificationJobs } from './notification-jobs.js';
import { notifications } from './notifications.js';
import { ApiError, invalid } from './validation.js';

const bodyLimit = 16 * 1024;
const wishlistBodyLimit = 192 * 1024;
const exclusionsBodyLimit = 1280 * 1024;
const profileBodyLimit = 4 * Math.ceil(maxAvatarSize / 3) + bodyLimit;

const defaultOrigins = [
  'https://christmas-8c856.web.app',
  'https://christmas-8c856.firebaseapp.com',
  'http://localhost:5173',
];
const configuredOrigins = (process.env.SANTA_ALLOWED_ORIGINS || '').split(',').map((origin) => origin.trim()).filter(Boolean);
const allowedOrigins = new Set(configuredOrigins.length ? configuredOrigins : defaultOrigins);
for (const origin of allowedOrigins) {
  const url = URL.parse(origin);
  if (!url || !['https:', 'http:'].includes(url.protocol) || url.origin !== origin) {
    throw new Error('SANTA_ALLOWED_ORIGINS: укажи точные HTTP(S) origins через запятую, без пути и завершающего слэша.');
  }
}

function corsHeaders(request) {
  const origin = request.headers.origin;
  if (!origin || !allowedOrigins.has(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Vary': 'Origin',
  };
}

async function readJson(request, limit = bodyLimit) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new ApiError(415, 'JSON_REQUIRED', 'Ожидается JSON.');
  }
  const tooLarge = () => new ApiError(413, 'BODY_TOO_LARGE', 'Запрос слишком большой.');
  if (Number(request.headers['content-length']) > limit) throw tooLarge();
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw tooLarge();
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    invalid('Проверь JSON запроса.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) invalid('Ожидается объект JSON.');
  return data;
}

function send(request, response, status, data) {
  response.writeHead(status, {
    ...corsHeaders(request),
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(status === 204 ? undefined : JSON.stringify(data));
}

function rateLimit() {
  const buckets = new Map();
  return (key, limit) => {
    const now = Date.now();
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.until <= now) buckets.delete(bucketKey);
    }
    const bucket = buckets.get(key) ?? { count: 0, until: now + 60_000 };
    if (bucket.count >= limit) {
      throw new ApiError(429, 'RATE_LIMITED', 'Слишком много попыток. Повтори через минуту.');
    }
    bucket.count += 1;
    buckets.set(key, bucket);
  };
}

export function createApiServer(database, notice = notifications(database), authSettings = null) {
  const account = accounts(database, authSettings ? emailAuth(database, authSettings) : null);
  const avatarStore = avatars(database);
  const chat = chats(database, notice);
  const group = groups(database, chat, notice);
  const hit = rateLimit();
  const authenticated = (request) => account.authenticate(request.headers.authorization);

  return createServer({ requestTimeout: 15_000 }, async (request, response) => {
    if (request.method === 'OPTIONS') {
      response.writeHead(204, corsHeaders(request));
      return response.end();
    }

    const [path, query] = request.url.split('?', 2);
    const route = request.method + ' ' + path;
    try {
      if (route === 'GET /api/health') return send(request, response, 200, { status: 'ok' });
      if (route === 'POST /api/auth/register' || route === 'POST /api/auth/login') {
        hit('auth:' + request.socket.remoteAddress, 30);
        const data = await readJson(request);
        const register = route.endsWith('/register');
        const result = register ? await account.register(data) : await account.login(data);
        return send(request, response, result.challengeId ? 202 : register ? 201 : 200, result);
      }
      if (!path.startsWith('/api/')) throw new ApiError(404, 'NOT_FOUND', 'Маршрут не найден.');

      if (route === 'POST /api/auth/logout') {
        account.logout(authenticated(request));
        return send(request, response, 204);
      }
      if (route === 'GET /api/users/me') return send(request, response, 200, authenticated(request).user);
      if (route === 'PATCH /api/users/me') {
        const { user } = authenticated(request);
        const data = await readJson(request, profileBodyLimit);
        return send(request, response, 200, account.update(user, data));
      }
      const avatarId = /^\/api\/avatars\/([a-f\d-]{36})$/.exec(path)?.[1];
      if (avatarId && request.method === 'GET') {
        const image = avatarStore.get(avatarId);
        if (!image) throw new ApiError(404, 'AVATAR_NOT_FOUND', 'Фото недоступно.');
        response.writeHead(200, {
          ...corsHeaders(request),
          'Cache-Control': 'no-store',
          'Content-Type': image.contentType,
          'Content-Length': image.content.length,
          'X-Content-Type-Options': 'nosniff',
        });
        return response.end(image.content);
      }
      if (route === 'DELETE /api/users/me') {
        account.remove(authenticated(request));
        return send(request, response, 204);
      }
      if (route === 'GET /api/notifications') {
        return send(request, response, 200, notice.list(authenticated(request).user.id));
      }
      const notificationId = /^\/api\/notifications\/([a-f\d-]{36})\/read$/.exec(path)?.[1];
      if (notificationId && request.method === 'PATCH') {
        notice.markRead(notificationId, authenticated(request).user.id);
        return send(request, response, 204);
      }
      if (route === 'GET /api/groups') {
        return send(request, response, 200, group.list(authenticated(request).user.id));
      }
      if (route === 'POST /api/groups') {
        const data = await readJson(request);
        return send(request, response, 201, group.create(authenticated(request).user.id, data));
      }
      if (route === 'POST /api/groups/join/preview' || route === 'POST /api/groups/join') {
        const { code } = await readJson(request);
        const { id } = authenticated(request).user;
        hit('invite:' + id, 30);
        const result = route.endsWith('/preview') ? group.preview(id, code) : group.join(id, code);
        return send(request, response, 200, result);
      }
      const match = /^\/api\/groups\/([a-f\d-]{36})(?:\/(members|wishlist|exclusions|draw|recipient|chats|purchased|sent|received|progress|reveal-request|reveal|close))?$/.exec(path);
      if (match && request.method === 'GET') {
        const [, id, section] = match;
        const actorId = authenticated(request).user.id;
        if (section === 'members') return send(request, response, 200, group.members(id, actorId));
        if (section === 'wishlist') return send(request, response, 200, group.getWishlist(id, actorId));
        if (section === 'recipient') return send(request, response, 200, group.getRecipient(id, actorId));
        if (section === 'chats') return send(request, response, 200, group.listChats(id, actorId));
        if (section === 'progress') return send(request, response, 200, group.getProgress(id, actorId));
        if (!section) return send(request, response, 200, group.get(id, actorId));
      }
      if (match?.[2] === 'wishlist' && request.method === 'PUT') {
        const data = await readJson(request, wishlistBodyLimit);
        return send(request, response, 200, group.saveWishlist(match[1], authenticated(request).user.id, data));
      }
      if (match?.[2] === 'exclusions' && ['PUT', 'PATCH'].includes(request.method)) {
        const { id } = authenticated(request).user;
        const replace = request.method === 'PUT';
        const data = await readJson(request, replace ? exclusionsBodyLimit : bodyLimit);
        if (!replace && !['add', 'remove'].includes(data.operation)) invalid('Укажи действие с исключениями.');
        return send(request, response, 200, group.editExclusions(
          match[1], id, data.exclusions, replace ? 'replace' : data.operation,
        ));
      }
      if (match?.[2] === 'draw' && request.method === 'POST') {
        return send(request, response, 200, group.draw(match[1], authenticated(request).user.id));
      }
      if (match?.[2] === 'close' && request.method === 'POST') {
        return send(request, response, 200, group.close(match[1], authenticated(request).user.id));
      }
      if (request.method === 'POST' && ['purchased', 'sent', 'received'].includes(match?.[2])) {
        return send(request, response, 200, group.markGift(match[1], authenticated(request).user.id, match[2]));
      }
      if (request.method === 'POST' && (match?.[2] === 'reveal-request' || match?.[2] === 'reveal')) {
        return send(request, response, 200, group.changeReveal(match[1], authenticated(request).user.id, match[2]));
      }
      if (match && !match[2] && request.method === 'PATCH') {
        const data = await readJson(request);
        return send(request, response, 200, group.update(match[1], authenticated(request).user.id, data));
      }
      if (match && !match[2] && request.method === 'DELETE') {
        group.remove(match[1], authenticated(request).user.id);
        return send(request, response, 204);
      }
      const chatId = /^\/api\/chats\/([a-f\d-]{36})\/messages$/.exec(path)?.[1];
      if (chatId && request.method === 'GET') {
        const params = new URLSearchParams(query);
        return send(request, response, 200, chat.history(chatId, authenticated(request).user.id, {
          before: params.get('before'), after: params.get('after'), limit: params.get('limit'),
        }));
      }
      if (chatId && request.method === 'POST') {
        const data = await readJson(request);
        const { id } = authenticated(request).user;
        hit('chat:' + id, 30);
        const { created, message } = chat.send(chatId, id, data);
        return send(request, response, created ? 201 : 200, message);
      }
      throw new ApiError(404, 'NOT_FOUND', 'Маршрут не найден.');
    } catch (error) {
      request.resume();
      if (error instanceof ApiError) {
        return send(request, response, error.status, { error: { code: error.code, message: error.message } });
      }
      if (error instanceof DrawError) {
        const status = error.code === 'INVALID_EXCLUSIONS' ? 400 : 409;
        return send(request, response, status, { error: { code: error.code, message: error.message } });
      }
      console.error('API request failed', error.code ?? error.name);
      return send(request, response, 500, { error: { code: 'INTERNAL_ERROR', message: 'Ошибка сервера.' } });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const authSettings = emailAuthSettings();
  const deliver = emailDelivery();
  const port = Number(process.env.PORT || 8000);
  const host = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
  const database = openDatabase(databasePath());
  const notice = notifications(database, { verifiedEmailOnly: Boolean(authSettings) });
  const run = notificationJobs(notice, deliver);
  const server = createApiServer(database, notice, authSettings);
  const controller = new AbortController();
  let pending;
  let timer;
  function tick() {
    if (pending) return;
    pending = run(controller.signal).catch(() => {
      console.error('Notification processing failed.');
    }).finally(() => { pending = null; });
  }
  server.listen(port, host, () => {
    const actualPort = server.address().port;
    console.log(`Secret Santa API: http://${host}:${actualPort}/api`);
    process.send?.({ type: 'api-ready', port: actualPort });
    tick();
    timer = setInterval(tick, 5_000);
  });
  function stop() {
    if (controller.signal.aborted) return;
    clearInterval(timer);
    controller.abort();
    server.close(async () => {
      await pending;
      database.close();
    });
  }
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
