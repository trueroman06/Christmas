import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const notificationTable = (name) => `
  CREATE TABLE IF NOT EXISTS ${name} (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    chat_id TEXT REFERENCES assignments(chat_id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('draw', 'message', 'gift', 'gift_sent')),
    event_key TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    read_at INTEGER,
    email_due_at INTEGER NOT NULL,
    email_sent_at INTEGER,
    email_preview TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    UNIQUE (user_id, event_key)
  ) STRICT;
`;
const notificationIndexes = `
  CREATE INDEX IF NOT EXISTS notifications_inbox ON notifications(user_id, read_at, created_at);
  CREATE INDEX IF NOT EXISTS notifications_due ON notifications(email_due_at) WHERE email_sent_at IS NULL;
`;

export function databasePath() {
  const backendDirectory = fileURLToPath(new URL('../', import.meta.url));
  return resolve(backendDirectory, process.env.SANTA_DB_PATH || 'data/santa.sqlite');
}

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const database = new DatabaseSync(path);
  database.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, nickname TEXT NOT NULL,
      avatar_url TEXT NOT NULL, salt TEXT NOT NULL, password_hash TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL, authenticated_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL, budget INTEGER NOT NULL CHECK (budget >= 0),
      currency TEXT NOT NULL CHECK (currency IN ('KZT', 'RUB')),
      draw_date TEXT NOT NULL, gift_date TEXT NOT NULL, max_members INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'lobby' CHECK (status IN ('lobby', 'drawn', 'cancelled')),
      invite_code TEXT NOT NULL UNIQUE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS members (
      group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (group_id, user_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS members_by_user ON members(user_id);
    CREATE TABLE IF NOT EXISTS wishlists (
      group_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      content TEXT NOT NULL CHECK (json_valid(content)),
      PRIMARY KEY (group_id, user_id),
      FOREIGN KEY (group_id, user_id) REFERENCES members(group_id, user_id) ON DELETE CASCADE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS exclusions (
      group_id TEXT NOT NULL,
      giver_id TEXT NOT NULL,
      receiver_id TEXT NOT NULL CHECK (giver_id <> receiver_id),
      PRIMARY KEY (group_id, giver_id, receiver_id),
      FOREIGN KEY (group_id, giver_id) REFERENCES members(group_id, user_id) ON DELETE CASCADE,
      FOREIGN KEY (group_id, receiver_id) REFERENCES members(group_id, user_id) ON DELETE CASCADE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS assignments (
      group_id TEXT NOT NULL,
      giver_id TEXT NOT NULL,
      receiver_id TEXT NOT NULL CHECK (giver_id <> receiver_id),
      chat_id TEXT NOT NULL UNIQUE,
      PRIMARY KEY (group_id, giver_id),
      UNIQUE (group_id, receiver_id),
      FOREIGN KEY (group_id, giver_id) REFERENCES members(group_id, user_id) ON DELETE CASCADE,
      FOREIGN KEY (group_id, receiver_id) REFERENCES members(group_id, user_id) ON DELETE CASCADE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS messages (
      sequence INTEGER PRIMARY KEY,
      id TEXT NOT NULL UNIQUE,
      chat_id TEXT NOT NULL REFERENCES assignments(chat_id) ON DELETE CASCADE,
      sender_role TEXT NOT NULL CHECK (sender_role IN ('giver', 'receiver')),
      text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 1000),
      created_at TEXT NOT NULL,
      request_id TEXT,
      UNIQUE (chat_id, sender_role, request_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS santa_reveals (
      chat_id TEXT PRIMARY KEY REFERENCES assignments(chat_id) ON DELETE CASCADE,
      requested_at INTEGER,
      revealed_at INTEGER
    ) STRICT;
    CREATE INDEX IF NOT EXISTS messages_by_chat ON messages(chat_id, sequence);
    ${notificationTable('notifications')}
    ${notificationIndexes}
  `);
  transaction(database, () => {
    const { user_version: version } = database.prepare('PRAGMA user_version').get();
    if (version < 1) {
      database.exec(`
        ALTER TABLE assignments ADD COLUMN purchased INTEGER NOT NULL DEFAULT 0 CHECK (purchased IN (0, 1));
        ALTER TABLE assignments ADD COLUMN received INTEGER NOT NULL DEFAULT 0 CHECK (received IN (0, 1));
        PRAGMA user_version = 1;
      `);
    }
    if (version < 2) {
      database.exec(`
        ALTER TABLE groups ADD COLUMN closed_at INTEGER;
        PRAGMA user_version = 2;
      `);
    }
    if (version < 3) {
      database.exec(`
        ALTER TABLE users ADD COLUMN placeholder_group TEXT REFERENCES groups(id) ON DELETE CASCADE;
        ALTER TABLE groups ADD COLUMN history_revision INTEGER NOT NULL DEFAULT 0;
        PRAGMA user_version = 3;
      `);
    }
    if (version < 4) {
      database.exec(`
        ALTER TABLE users ADD COLUMN email_verified_at INTEGER;
        ALTER TABLE sessions ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1));
        CREATE TABLE avatars (
          user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          id TEXT NOT NULL UNIQUE,
          content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
          content BLOB NOT NULL CHECK (length(content) BETWEEN 1 AND 1048576)
        ) STRICT;
        CREATE TABLE email_challenges (
          email TEXT PRIMARY KEY,
          id TEXT NOT NULL UNIQUE,
          purpose TEXT NOT NULL CHECK (purpose IN ('register', 'login')),
          code_hash TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          preview TEXT
        ) STRICT;
        PRAGMA user_version = 4;
      `);
    }
    if (version < 5) {
      database.exec(`
        ALTER TABLE assignments ADD COLUMN sent INTEGER NOT NULL DEFAULT 0 CHECK (sent IN (0, 1));
        ${notificationTable('notifications_next')}
        INSERT INTO notifications_next
          SELECT id, user_id, group_id, chat_id, type, event_key, created_at,
            read_at, email_due_at, email_sent_at, email_preview, attempts
          FROM notifications ORDER BY rowid;
        DROP TABLE notifications;
        ALTER TABLE notifications_next RENAME TO notifications;
        ${notificationIndexes}
        PRAGMA user_version = 5;
      `);
    }
  });
  return database;
}

export function transaction(database, operation) {
  database.exec('BEGIN IMMEDIATE');
  try {
    const value = operation();
    database.exec('COMMIT');
    return value;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}
