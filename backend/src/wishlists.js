import { invalid, text } from './validation.js';

function validatedWishlist(data) {
  if (!Array.isArray(data.items) || data.items.length > 20) {
    invalid('В вишлисте может быть не больше 20 подарков.');
  }
  const ids = new Set();
  const items = data.items.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) invalid('Проверь позицию вишлиста.');
    const { id } = item;
    if (typeof id !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)
      || ids.has(id.toLowerCase())) {
      invalid('У каждой позиции должен быть уникальный идентификатор.');
    }
    ids.add(id.toLowerCase());
    const title = text(item.title, 'Название подарка', 100);
    const comment = text(item.comment ?? '', 'Комментарий', 300, true);
    const url = text(item.url ?? '', 'Ссылка на подарок', 1000, true);
    if (url) {
      const parsed = /^https?:\/\//i.test(url) && URL.canParse(url) && new URL(url);
      if (!parsed || parsed.username || parsed.password) {
        invalid('Укажи ссылку на подарок в формате http или https без логина и пароля.');
      }
    }
    return { id: id.toLowerCase(), title, comment, url };
  });
  return {
    notes: text(data.notes ?? '', 'О себе', 500, true),
    sizes: text(data.sizes ?? '', 'Размеры', 200, true),
    unwantedGifts: text(data.unwantedGifts ?? '', 'Что не дарить', 500, true),
    items,
  };
}

export function wishlists(database) {
  const select = database.prepare('SELECT content FROM wishlists WHERE group_id = ? AND user_id = ?');
  const upsert = database.prepare(`
    INSERT INTO wishlists (group_id, user_id, content) VALUES (?, ?, ?)
    ON CONFLICT (group_id, user_id) DO UPDATE SET content = excluded.content
  `);

  return {
    get(groupId, userId) {
      const row = select.get(groupId, userId);
      return row ? JSON.parse(row.content) : { notes: '', sizes: '', unwantedGifts: '', items: [] };
    },
    save(groupId, userId, data) {
      const wishlist = validatedWishlist(data);
      upsert.run(groupId, userId, JSON.stringify(wishlist));
      return wishlist;
    },
  };
}
