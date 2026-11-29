import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CalendarExporter } from '../src/export/calendarExporter';
import { DataPrivacyManager, type IShredCapableStorageDriver } from '../src/export/dataPrivacy';
import type { IStorageDriver } from '@blocko/pal';
import { RemoteConfigManager } from '../src/config/remoteConfig';
import { BetterSqliteDriver } from './betterSqliteDriver';
import { MigrationRunner } from '../src/storage/migration';
import { ALL_MIGRATIONS } from '../src/storage/schema';
import type { CalendarEvent } from '../src/models/event';

describe('CP 8.1 GDPR Data Sovereignty, Portability & Remote Config', () => {
  describe('CalendarExporter (RFC 5545 iCalendar & JSON)', () => {
    const mockEvents: CalendarEvent[] = [
      {
        id: 'ev-1111-2222-3333-4444',
        title: '产品发布全员会',
        notes: '演示跨平台各端运行效果',
        start_timestamp: Date.UTC(2026, 8, 22, 10, 0, 0),
        end_timestamp: Date.UTC(2026, 8, 22, 11, 30, 0),
        is_all_day: false,
        rrule: 'FREQ=WEEKLY;INTERVAL=1;BYDAY=TU',
        category_id: 'work',
        status: 'CONFIRMED',
        reminders: [{ minutes_before: 15 }],
        created_at: Date.UTC(2026, 8, 20, 8, 0, 0),
        updated_at: Date.UTC(2026, 8, 20, 8, 0, 0),
        is_deleted: 0
      }
    ];

    it('exports standard RFC 5545 iCalendar format compatible with Apple/Google Calendar', () => {
      const ics = CalendarExporter.exportToIcs(mockEvents);

      expect(ics).toContain('BEGIN:VCALENDAR');
      expect(ics).toContain('VERSION:2.0');
      expect(ics).toContain('PRODID:-//FlexCal Studio//Blocko Calendar//CN');
      expect(ics).toContain('BEGIN:VEVENT');
      expect(ics).toContain('UID:ev-1111-2222-3333-4444');
      expect(ics).toContain('SUMMARY:产品发布全员会');
      expect(ics).toContain('DESCRIPTION:演示跨平台各端运行效果');
      expect(ics).toContain('DTSTART:20260922T100000Z');
      expect(ics).toContain('DTEND:20260922T113000Z');
      expect(ics).toContain('RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=TU');
      expect(ics).toContain('STATUS:CONFIRMED');
      expect(ics).toContain('END:VEVENT');
      expect(ics).toContain('END:VCALENDAR');
    });

    it('exports portable structured JSON format for GDPR portability', () => {
      const jsonStr = CalendarExporter.exportToJson({ events: mockEvents });
      const parsed = JSON.parse(jsonStr);

      expect(parsed.version).toBe('1.0.0');
      expect(parsed.events).toHaveLength(1);
      expect(parsed.events[0].id).toBe('ev-1111-2222-3333-4444');
      expect(parsed.exportedAt).toBeDefined();
    });
  });

  describe('DataPrivacyManager (Right to be Forgotten & Physical Shredding)', () => {
    let driver: BetterSqliteDriver;
    let runner: MigrationRunner;
    let privacyManager: DataPrivacyManager;

    beforeEach(async () => {
      driver = new BetterSqliteDriver(':memory:');
      await driver.init();
      runner = new MigrationRunner(driver);
      await runner.runMigrations(ALL_MIGRATIONS);
      privacyManager = new DataPrivacyManager(driver);

      // Seed data into categories and events
      await driver.execute(
        'INSERT INTO categories (id, name, color, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
        ['cat-1', '生活', '#10b981', 1, Date.now(), Date.now()]
      );
      await driver.execute(
        `INSERT INTO events (
          id, title, notes, start_timestamp, end_timestamp, is_all_day,
          rrule, category_id, status, created_at, updated_at, is_deleted
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        ['ev-1', '健身', null, Date.now(), Date.now() + 3600000, 0, null, 'cat-1', 'CONFIRMED', Date.now(), Date.now(), 0]
      );
      await driver.execute(
        `INSERT INTO reminders (id, event_id, minutes_before, sound, created_at)
         VALUES (?, ?, ?, ?, ?);`,
        ['rem-1', 'ev-1', 15, null, Date.now()]
      );
      await driver.execute(
        `INSERT INTO canvas_blocks (
          id, type, x, y, width, height, z_index, flow_col_span, content, created_at, updated_at, is_deleted
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        ['blk-1', 'note_card', 10, 20, 200, 120, 1, 12, '{"text":"secret"}', Date.now(), Date.now(), 0]
      );
    });

    afterEach(async () => {
      await driver.close();
      vi.unstubAllGlobals();
    });

    it('physically shreds all database records and resets user_version upon request', async () => {
      // Assert data exists before shredding
      const eventsBefore = await driver.query('SELECT * FROM events;');
      expect(eventsBefore).toHaveLength(1);
      const blocksBefore = await driver.query('SELECT * FROM canvas_blocks;');
      expect(blocksBefore).toHaveLength(1);
      const remindersBefore = await driver.query('SELECT * FROM reminders;');
      expect(remindersBefore).toHaveLength(1);

      // Execute complete physical wipe
      await privacyManager.shredAllLocalData();

      const eventsAfter = await driver.query('SELECT * FROM events;');
      expect(eventsAfter).toHaveLength(0);

      const blocksAfter = await driver.query('SELECT * FROM canvas_blocks;');
      expect(blocksAfter).toHaveLength(0);

      const remindersAfter = await driver.query('SELECT * FROM reminders;');
      expect(remindersAfter).toHaveLength(0);

      const categoriesAfter = await driver.query('SELECT * FROM categories;');
      expect(categoriesAfter).toHaveLength(0);

      const versionAfter = await runner.getCurrentVersion();
      expect(versionAfter).toBe(0);
    });

    it('shreds IndexedDB / shred-capable drivers, additional drivers, and browser storages cleanly', async () => {
      const shredMock = vi.fn().mockResolvedValue(undefined);
      const idbLikeDriver: IShredCapableStorageDriver = {
        shredAll: shredMock
      };

      const deletedDbNames: string[] = [];
      vi.stubGlobal('indexedDB', {
        deleteDatabase: (name: string) => {
          deletedDbNames.push(name);
          const req: {
            onsuccess: ((ev: unknown) => void) | null;
            onerror: ((ev: unknown) => void) | null;
            onblocked: ((ev: unknown) => void) | null;
          } = { onsuccess: null, onerror: null, onblocked: null };
          queueMicrotask(() => req.onsuccess?.({}));
          return req;
        }
      });

      const localMap = new Map<string, string>([
        ['blocko_events_v1', '[{"id":"secret"}]'],
        ['blocko_custom_skins', '[]']
      ]);
      const sessionMap = new Map<string, string>([['temp_key', 'secret']]);
      vi.stubGlobal('localStorage', {
        removeItem: (k: string) => localMap.delete(k),
        clear: () => localMap.clear()
      });
      vi.stubGlobal('sessionStorage', {
        clear: () => sessionMap.clear()
      });

      await privacyManager.shredAllLocalData({
        additionalDrivers: [idbLikeDriver],
        indexedDbNames: ['BlockoLocalDB'],
        clearLocalStorage: true,
        clearSessionStorage: true
      });

      // SQLite shredded
      expect(await driver.query('SELECT * FROM events;')).toHaveLength(0);
      expect(await driver.query('SELECT * FROM canvas_blocks;')).toHaveLength(0);
      // Additional IndexedDB-like driver shredded
      expect(shredMock).toHaveBeenCalledTimes(1);
      // Named IndexedDB deleted
      expect(deletedDbNames).toEqual(['BlockoLocalDB']);
      // Browser storages cleared
      expect(localMap.size).toBe(0);
      expect(sessionMap.size).toBe(0);
    });

    it('works with a generic non-SQLite IStorageDriver and fallback localStorage key removal', async () => {
      const executedSql: string[] = [];
      const genericDriver: IStorageDriver = {
        init: async () => {},
        close: async () => {},
        execute: async (sql: string) => {
          executedSql.push(sql);
          if (sql.startsWith('VACUUM')) {
            throw new Error('VACUUM unsupported');
          }
        },
        query: async () => [],
        transaction: async (action) => action()
      };

      const localMap = new Map<string, string>([
        ['blocko_events_v1', '[{"id":"1"}]'],
        ['blocko_freeboard_positions', '{"a":{"x":1}}']
      ]);
      // Mock localStorage without .clear()
      vi.stubGlobal('localStorage', {
        removeItem: (k: string) => localMap.delete(k)
      });

      const manager = new DataPrivacyManager(genericDriver);
      await manager.shredAllLocalData({
        clearLocalStorage: true,
        fallbackLocalStorageKeys: ['blocko_events_v1', 'blocko_freeboard_positions']
      });

      expect(executedSql).toContain('DELETE FROM events;');
      expect(executedSql).toContain('DELETE FROM canvas_blocks;');
      expect(localMap.size).toBe(0);
    });
  });

  describe('RemoteConfigManager (Dynamic Circuit Breaker)', () => {
    it('notifies subscribers immediately when skin store circuit breaker trips', () => {
      const manager = new RemoteConfigManager({ enableSkinStore: true });
      let currentEnabled = true;

      manager.subscribe((config) => {
        currentEnabled = config.enableSkinStore;
      });

      expect(currentEnabled).toBe(true);

      // Trip breaker
      manager.tripSkinStoreBreaker();
      expect(currentEnabled).toBe(false);
      expect(manager.getConfig().enableSkinStore).toBe(false);
    });
  });
});
