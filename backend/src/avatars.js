import { randomUUID } from 'node:crypto';
import { ApiError, invalid } from './validation.js';

export const maxAvatarSize = 1024 * 1024;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function imageType(content) {
  if (content.length < 20) return null;
  if (content.subarray(0, 8).equals(pngSignature) && content.toString('ascii', 12, 16) === 'IHDR') return 'image/png';
  if (content[0] === 255 && content[1] === 216 && content[2] === 255
      && content[content.length - 2] === 255 && content[content.length - 1] === 217) return 'image/jpeg';
  if (content.toString('ascii', 0, 4) === 'RIFF' && content.toString('ascii', 8, 12) === 'WEBP'
      && content.readUInt32LE(4) === content.length - 8) return 'image/webp';
  return null;
}

export function avatars(database) {
  return {
    replace(userId, upload) {
      if (upload === null) {
        database.prepare('DELETE FROM avatars WHERE user_id = ?').run(userId);
        return '';
      }
      if (!upload || typeof upload.data !== 'string') invalid('Выбери изображение.');
      const content = Buffer.from(upload.data, 'base64');
      if (content.length > maxAvatarSize) {
        throw new ApiError(413, 'AVATAR_TOO_LARGE', 'Фото должно занимать не больше 1 МБ.');
      }
      const contentType = imageType(content);
      if (!contentType || contentType !== upload.contentType || content.toString('base64') !== upload.data) {
        invalid('Загрузи фото в формате JPEG, PNG или WebP.');
      }
      const id = randomUUID();
      database.prepare(`
        INSERT INTO avatars (user_id, id, content_type, content) VALUES (?, ?, ?, ?)
        ON CONFLICT (user_id) DO UPDATE
          SET id = excluded.id, content_type = excluded.content_type, content = excluded.content
      `).run(userId, id, contentType, content);
      return '/api/avatars/' + id;
    },
    get(id) {
      return database.prepare('SELECT content_type AS contentType, content FROM avatars WHERE id = ?').get(id);
    },
  };
}
