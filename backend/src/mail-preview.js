import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { databasePath } from './database.js';

const address = process.argv[2]?.trim().toLowerCase();
const path = databasePath();
if (!address) {
  console.log('Укажи адрес тестового аккаунта. npm run mail -- anna@example.test');
  process.exitCode = 1;
} else if (!existsSync(path)) {
  console.log('База пока не создана. Сначала запусти приложение.');
} else {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    const emails = database.prepare(`
      SELECT notifications.email_sent_at AS deliveredAt, notifications.email_preview AS content
      FROM notifications JOIN users ON users.id = notifications.user_id
      WHERE users.email = ? AND notifications.email_preview IS NOT NULL
      UNION ALL
      SELECT created_at AS deliveredAt, preview AS content FROM email_challenges
      WHERE email = ? AND preview IS NOT NULL AND expires_at > ? AND attempts < 5
      ORDER BY deliveredAt DESC LIMIT 50
    `).all(address, address, Date.now());
    if (!emails.length) console.log('Для этого аккаунта пока нет писем в локальном ящике.');
    for (const { deliveredAt, content } of emails) {
      console.log(`\n[${new Date(deliveredAt).toISOString()}]\n${content}`);
    }
  } finally {
    database.close();
  }
}
