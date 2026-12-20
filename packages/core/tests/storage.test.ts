import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { BetterSqliteDriver } from './betterSqliteDriver';
import { MigrationRunner } from '../src/storage/migration';
import { ALL_MIGRATIONS, INITIAL_SCHEMA_MIGRATION } from '../src/storage/schema';
import { EventRepository } from '../src/storage/eventRepository';
import type { CalendarEvent } from '../src/models/event';

describe('Storage Engine & PAL - Module 3 Quality Gate Tests', () => {
  let driver: BetterSqliteDriver;
  let runner: MigrationRunner;
  let repo: EventRepository;

  beforeEach(async () => {
    driver = new BetterSqliteDriver(':memory:');
    await driver.init();
    runner = new MigrationRunner(driver);
    repo = new EventRepository(driver);
  });

  afterEach(async () => {
    await driver.close();
  });

  describe('CP 3.2 数据库 Schema 与平滑迁移', () => {
    it('DDL 建表与版本追踪: 初始化后 PRAGMA user_version 对应最新迁移', async () => {
      const initialVersion = await runner.getCurrentVersion();
      expect(initialVersion).toBe(0);

      const newVersion = await runner.runMigrations(ALL_MIGRATIONS);
      expect(newVersion).toBe(ALL_MIGRATIONS.at(-1)!.version);

      const checkedVersion = await runner.getCurrentVersion();
      expect(checkedVersion).toBe(newVersion);
    });

    it('模拟多版本增量升级 (V1 -> V2 -> V3)', async () => {
      await runner.runMigrations([INITIAL_SCHEMA_MIGRATION]); // V1

      const v2Migration = {
        version: 2,
        description: 'Add priority column to events',
        up: ['ALTER TABLE events ADD COLUMN priority INTEGER DEFAULT 0;']
      };

      const v3Migration = {
        version: 3,
        description: 'Add user_tags table',
        up: ['CREATE TABLE user_tags (id TEXT PRIMARY KEY, name TEXT NOT NULL);']
      };

      const finalVersion = await runner.runMigrations([
        INITIAL_SCHEMA_MIGRATION,
        v2Migration,
        v3Migration
      ]);

      expect(finalVersion).toBe(3);
      expect(await runner.getCurrentVersion()).toBe(3);

      // Verify that table and column exist
      await driver.execute('INSERT INTO user_tags (id, name) VALUES (?, ?);', ['tag1', '工作']);
      const tags = await driver.query<{ id: string; name: string }>('SELECT * FROM user_tags;');
      expect(tags).toHaveLength(1);
      expect(tags[0]?.name).toBe('工作');
    });

    it('迁移失败事务自动回滚与版本号保持不变', async () => {
      await runner.runMigrations([INITIAL_SCHEMA_MIGRATION]); // V1

      const brokenMigration = {
        version: 2,
        description: 'Broken migration test',
        up: [
          'CREATE TABLE temp_test (id INT);',
          'THIS IS INVALID SQL SYNTAX;'
        ]
      };

      await expect(runner.runMigrations([INITIAL_SCHEMA_MIGRATION, brokenMigration])).rejects.toThrow();

      // user_version must remain 1
      expect(await runner.getCurrentVersion()).toBe(1);

      // temp_test table should not exist due to rollback
      const tables = await driver.query<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='temp_test';"
      );
      expect(tables).toHaveLength(0);
    });
  });

  describe('CP 3.2 业务 CRUD、软删除与回收站机制', () => {
    beforeEach(async () => {
      await runner.runMigrations(ALL_MIGRATIONS);
      // Insert default category
      await driver.execute(
        'INSERT INTO categories (id, name, color, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
        ['work', '工作', '#3b82f6', 1, Date.now(), Date.now()]
      );
    });

    const mockEvent: CalendarEvent = {
      id: 'e1-1111-2222-3333-444455556666',
      title: '发布 Blocko v1.0',
      notes: '全平台发布与质量验收',
      start_timestamp: 1774200000000,
      end_timestamp: 1774203600000,
      is_all_day: false,
      category_id: 'work',
      status: 'CONFIRMED',
      reminders: [{ minutes_before: 10 }, { minutes_before: 30 }],
      created_at: 1774100000000,
      updated_at: 1774100000000,
      is_deleted: 0
    };

    it('keeps an excluded occurrence after a database round trip', async () => {
      const start = mockEvent.start_timestamp;
      const recurrence = { excluded_starts: [start] };
      await repo.upsert({ ...mockEvent, rrule: 'FREQ=DAILY', recurrence });
      expect((await repo.findById(mockEvent.id))?.recurrence).toEqual(recurrence);
      const occurrences = await repo.find({ start_timestamp: start, end_timestamp: start + 86400000, expand_rrule: true });
      expect(occurrences.map(e => e.start_timestamp)).toEqual([start + 86400000]);
    });

    it('事件插入与外键级联关联提醒', async () => {
      await repo.upsert(mockEvent);

      const found = await repo.findById(mockEvent.id);
      expect(found).not.toBeNull();
      expect(found?.title).toBe('发布 Blocko v1.0');
      expect(found?.reminders).toHaveLength(2);
      expect(found?.reminders[0]?.minutes_before).toBe(10);
    });

    it('软删除标记 (is_deleted = 1) 与主界面默认过滤', async () => {
      await repo.upsert(mockEvent);

      // Normal query should find it
      const listBefore = await repo.find();
      expect(listBefore).toHaveLength(1);

      // Soft delete
      await repo.softDelete(mockEvent.id);

      // Normal query should NOT find it
      const listAfter = await repo.find();
      expect(listAfter).toHaveLength(0);

      // Query with include_deleted = true should find it
      const listTrash = await repo.find({ include_deleted: true });
      expect(listTrash).toHaveLength(1);
      expect(listTrash[0]?.is_deleted).toBe(1);

      // Restore
      await repo.restore(mockEvent.id);
      const listRestored = await repo.find();
      expect(listRestored).toHaveLength(1);
      expect(listRestored[0]?.is_deleted).toBe(0);
    });

    it('30天回收站过期物理粉碎 (purgeExpiredTrash)', async () => {
      await repo.upsert(mockEvent);
      await repo.softDelete(mockEvent.id);

      // Force updated_at to 31 days ago
      const thirtyOneDaysAgo = Date.now() - 31 * 24 * 60 * 60 * 1000;
      await driver.execute('UPDATE events SET updated_at = ? WHERE id = ?;', [
        thirtyOneDaysAgo,
        mockEvent.id
      ]);

      const purgedCount = await repo.purgeExpiredTrash();
      expect(purgedCount).toBe(1);

      // Event should be completely deleted from DB
      const result = await repo.findById(mockEvent.id);
      expect(result).toBeNull();

      // Reminders should also be cascade deleted
      const reminders = await driver.query('SELECT * FROM reminders WHERE event_id = ?;', [
        mockEvent.id
      ]);
      expect(reminders).toHaveLength(0);
    });
  });
});
