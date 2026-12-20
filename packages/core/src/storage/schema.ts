export interface Migration {
  version: number;
  description: string;
  up: string[];
}

export const INITIAL_SCHEMA_MIGRATION: Migration = {
  version: 1,
  description: 'Initial database schema: events, reminders, categories, and canvas_blocks',
  up: [
    `CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      icon TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );`,

    `CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      notes TEXT,
      start_timestamp INTEGER NOT NULL,
      end_timestamp INTEGER NOT NULL,
      is_all_day INTEGER NOT NULL DEFAULT 0,
      rrule TEXT,
      category_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'CONFIRMED',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    );`,

    `CREATE INDEX IF NOT EXISTS idx_events_time_deleted 
      ON events(start_timestamp, end_timestamp, is_deleted);`,

    `CREATE INDEX IF NOT EXISTS idx_events_category 
      ON events(category_id);`,

    `CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      minutes_before INTEGER NOT NULL,
      sound TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    );`,

    `CREATE INDEX IF NOT EXISTS idx_reminders_event_id 
      ON reminders(event_id);`,

    `CREATE TABLE IF NOT EXISTS canvas_blocks (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      x REAL NOT NULL,
      y REAL NOT NULL,
      width REAL NOT NULL,
      height REAL NOT NULL,
      z_index INTEGER NOT NULL DEFAULT 0,
      flow_col_span INTEGER NOT NULL DEFAULT 12,
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      is_deleted INTEGER NOT NULL DEFAULT 0
    );`,

    `CREATE INDEX IF NOT EXISTS idx_canvas_blocks_deleted 
      ON canvas_blocks(is_deleted);`
  ]
};

export const ALL_MIGRATIONS: Migration[] = [INITIAL_SCHEMA_MIGRATION, {
  version: 2,
  description: 'Persist per-occurrence calendar changes',
  up: ['ALTER TABLE events ADD COLUMN recurrence TEXT;']
}];
