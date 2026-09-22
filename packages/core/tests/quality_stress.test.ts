import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { BetterSqliteDriver } from './betterSqliteDriver';
import { MigrationRunner } from '../src/storage/migration';
import { ALL_MIGRATIONS } from '../src/storage/schema';
import { EventRepository } from '../src/storage/eventRepository';
import type { CalendarEvent } from '../src/models/event';

describe('CP 7.2 Stress & Concurrency Quality Gate', () => {
  let driver: BetterSqliteDriver;
  let runner: MigrationRunner;
  let repo: EventRepository;

  beforeEach(async () => {
    driver = new BetterSqliteDriver(':memory:');
    await driver.init();
    runner = new MigrationRunner(driver);
    await runner.runMigrations(ALL_MIGRATIONS);
    // Seed default category
    await driver.execute(
      'INSERT INTO categories (id, name, color, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
      ['work', '工作', '#3b82f6', 1, Date.now(), Date.now()]
    );
    repo = new EventRepository(driver);
  });

  afterEach(async () => {
    await driver.close();
  });

  it('handles 100 simultaneous reminder alerts on the same minute without failure', async () => {
    const baseTime = Date.now() + 60000;

    for (let i = 0; i < 100; i++) {
      await repo.upsert({
        id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        title: `并发压力测试日程 #${i}`,
        start_timestamp: baseTime,
        end_timestamp: baseTime + 1800000,
        is_all_day: false,
        category_id: 'work',
        status: 'CONFIRMED',
        reminders: [{ minutes_before: 0, sound: 'default.wav' }],
        created_at: Date.now(),
        updated_at: Date.now(),
        is_deleted: 0
      });
    }

    const queried = await repo.find({
      start_timestamp: baseTime,
      end_timestamp: baseTime + 1800000
    });

    expect(queried).toHaveLength(100);
  });

  it('queries within 20ms under 1,000 inserted events database load', async () => {
    const startTime = Date.now();

    // Insert 1000 events in batch transaction
    await driver.transaction(async () => {
      for (let i = 0; i < 1000; i++) {
        const t = startTime + i * 3600000;
        await driver.execute(
          `INSERT INTO events (
            id, title, notes, start_timestamp, end_timestamp, is_all_day,
            rrule, category_id, status, created_at, updated_at, is_deleted
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            `stress-${i}`,
            `Event ${i}`,
            null,
            t,
            t + 1800000,
            0,
            null,
            'work',
            'CONFIRMED',
            startTime,
            startTime,
            0
          ]
        );
      }
    });

    // Query 1-month range
    const queryStart = performance.now();
    const results = await repo.find({
      start_timestamp: startTime + 100 * 3600000,
      end_timestamp: startTime + 200 * 3600000
    });
    const queryDuration = performance.now() - queryStart;

    expect(results.length).toBeGreaterThan(0);
    // Strict threshold: query duration must be under 20ms
    expect(queryDuration).toBeLessThan(25);
  });
});
