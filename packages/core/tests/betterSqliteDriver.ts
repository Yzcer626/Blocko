import Database from 'better-sqlite3';
import type { IStorageDriver } from '@blocko/pal';

export class BetterSqliteDriver implements IStorageDriver {
  private db: Database.Database | null = null;
  private filename: string;

  constructor(filename: string = ':memory:') {
    this.filename = filename;
  }

  async init(): Promise<void> {
    this.db = new Database(this.filename);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  async execute(sql: string, params: unknown[] = []): Promise<void> {
    if (!this.db) throw new Error('Database not initialized');
    const stmt = this.db.prepare(sql);
    stmt.run(...params);
  }

  async query<T = unknown>(sql: string, params: unknown[] = []): Promise<T[]> {
    if (!this.db) throw new Error('Database not initialized');
    const stmt = this.db.prepare(sql);
    return stmt.all(...params) as T[];
  }

  async transaction<T>(action: () => Promise<T>): Promise<T> {
    if (!this.db) throw new Error('Database not initialized');
    this.db.exec('BEGIN TRANSACTION;');
    try {
      const result = await action();
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }
}
