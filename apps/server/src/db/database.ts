import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

let dbInstance: Database.Database | null = null;

export function initDatabase(dbPath?: string): Database.Database {
  if (dbInstance) {
    return dbInstance;
  }

  const targetPath = dbPath || process.env.BLOCKO_DB_PATH || path.resolve(process.cwd(), 'data', 'blocko_server.db');

  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(targetPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  initSchema(db);

  dbInstance = db;
  return db;
}

export function getDatabase(): Database.Database {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      phone TEXT UNIQUE NOT NULL,
      password_hash TEXT,
      password_salt TEXT,
      nickname TEXT NOT NULL,
      avatar TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);

    CREATE TABLE IF NOT EXISTS verification_codes (
      id TEXT PRIMARY KEY,
      phone TEXT NOT NULL,
      code TEXT NOT NULL,
      purpose TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_codes_phone_exp ON verification_codes(phone, expires_at, used);

    CREATE TABLE IF NOT EXISTS user_events (
      id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      notes TEXT,
      start_timestamp INTEGER NOT NULL,
      end_timestamp INTEGER NOT NULL,
      is_all_day INTEGER NOT NULL DEFAULT 0,
      rrule TEXT,
      category_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'CONFIRMED',
      reminders TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (id, user_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_user_events_sync 
      ON user_events(user_id, updated_at, is_deleted);

    CREATE TABLE IF NOT EXISTS user_sync_meta (
      user_id TEXT PRIMARY KEY,
      active_skin_id TEXT,
      last_synced_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS user_sync_receipts (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      digest TEXT NOT NULL,
      PRIMARY KEY (user_id, digest)
    );
  `);
  const columns = db.pragma('table_info(user_events)') as Array<{ name: string }>;
  if (!columns.some(column => column.name === 'recurrence')) {
    db.exec('ALTER TABLE user_events ADD COLUMN recurrence TEXT');
  }
  if (!columns.some(column => column.name === 'cloud_written_at')) {
    db.exec('ALTER TABLE user_events ADD COLUMN cloud_written_at INTEGER');
  }
}
