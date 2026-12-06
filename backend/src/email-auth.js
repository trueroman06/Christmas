import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { transaction } from './database.js';
import { mailTransport } from './mail.js';
import { ApiError, invalid } from './validation.js';

const lifetime = 10 * 60_000;
const resendDelay = 60_000;
const maxAttempts = 5;
const invalidCode = () => new ApiError(400, 'INVALID_EMAIL_CODE', 'Код неверный или истёк. Проверь его или запроси новый.');

export function emailAuthSettings(environment = process.env) {
  const capture = (environment.SANTA_EMAIL_MODE || 'capture') === 'capture';
  const production = environment.RENDER === 'true' || environment.NODE_ENV === 'production';
  if (production && capture) throw new Error('На сервере настрой отправку почты через SANTA_EMAIL_MODE=brevo или resend.');
  const required = !capture || environment.SANTA_AUTH_MODE === 'code';
  const secret = environment.SANTA_AUTH_CODE_SECRET;
  if (!capture && (!secret || Buffer.byteLength(secret) < 32)) {
    throw new Error('Для кодов почты задай серверный SANTA_AUTH_CODE_SECRET длиной не менее 32 байт.');
  }
  return required ? { secret: secret || randomBytes(32), send: mailTransport(environment) } : null;
}

export function emailAuth(database, { secret, send, now = Date.now }) {
  const digest = (id, code) => createHmac('sha256', secret).update(id + ':' + code).digest('hex');
  const find = database.prepare('SELECT * FROM email_challenges WHERE email = ?');
  const remove = database.prepare('DELETE FROM email_challenges WHERE id = ?');
  const addAttempt = database.prepare('UPDATE email_challenges SET attempts = attempts + 1 WHERE id = ?');

  return async (email, purpose, { challengeId, code }) => {
    if (challengeId === undefined && code === undefined) {
      const id = randomUUID();
      const value = String(randomInt(1_000_000)).padStart(6, '0');
      const time = now();
      transaction(database, () => {
        database.prepare('DELETE FROM email_challenges WHERE expires_at <= ?').run(time);
        const previous = find.get(email);
        if (previous && time - previous.created_at < resendDelay) {
          throw new ApiError(429, 'EMAIL_COOLDOWN', 'Новый код можно запросить через минуту.');
        }
        if (previous) remove.run(previous.id);
        database.prepare(`
          INSERT INTO email_challenges (email, id, purpose, code_hash, created_at, expires_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(email, id, purpose, digest(id, value), time, time + lifetime);
      });
      try {
        const preview = await send({
          id, kind: 'auth', email, subject: 'Тайный Санта · Код подтверждения',
          text: 'Твой код: ' + value + '\n\nКод действует 10 минут. Если ты его не запрашивал(а), проигнорируй письмо.',
        });
        if (preview) database.prepare('UPDATE email_challenges SET preview = ? WHERE id = ?').run(preview, id);
      } catch {
        remove.run(id);
        console.warn('Authentication email delivery failed.');
        throw new ApiError(503, 'EMAIL_UNAVAILABLE', 'Письмо не удалось отправить. Попробуй ещё раз чуть позже.');
      }
      return { challengeId: id };
    }
    if (typeof challengeId !== 'string' || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
      invalid('Введи шестизначный код из письма.');
    }
    const proof = find.get(email);
    if (!proof || proof.id !== challengeId || proof.purpose !== purpose
        || proof.expires_at <= now() || proof.attempts >= maxAttempts) throw invalidCode();
    if (!timingSafeEqual(Buffer.from(proof.code_hash), Buffer.from(digest(proof.id, code)))) {
      addAttempt.run(proof.id);
      throw invalidCode();
    }
    return {
      consume() {
        const removed = database.prepare(`
          DELETE FROM email_challenges WHERE id = ? AND expires_at > ? AND attempts < ?
        `).run(proof.id, now(), maxAttempts);
        if (!removed.changes) throw invalidCode();
      },
    };
  };
}
