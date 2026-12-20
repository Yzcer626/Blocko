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

    it('exports a moved occurrence under its series UID and excludes only skipped dates', () => {
      const moved = Date.UTC(2026, 11, 10, 6);
      const skipped = Date.UTC(2026, 11, 17, 6);
      const series = { ...mockEvents[0]!, start_timestamp: Date.UTC(2026, 11, 3, 6),
        end_timestamp: Date.UTC(2026, 11, 3, 7), rrule: 'FREQ=WEEKLY',
        recurrence: { excluded_starts: [moved, skipped] } };
      const child = { ...series, id: 'guest-session', rrule: undefined,
        start_timestamp: Date.UTC(2026, 11, 11, 8, 20), end_timestamp: Date.UTC(2026, 11, 11, 9, 20),
        recurrence: { parent_id: series.id, original_start: moved } };
      const deleted = { ...child, id: 'skipped-session', is_deleted: 1 as const,
        recurrence: { parent_id: series.id, original_start: skipped } };

      const lines = CalendarExporter.exportToIcs([child, deleted, series]).split('\r\n');
      expect(lines.filter(line => line.startsWith('UID:'))).toEqual([`UID:${series.id}`, `UID:${series.id}`]);
      expect(lines.filter(line => line.startsWith('RECURRENCE-ID:'))).toEqual(['RECURRENCE-ID:20261210T060000Z']);
      expect(lines).toContain('DTSTART:20261211T082000Z');
      expect(lines).toContain('DTEND:20261211T092000Z');
      expect(lines.filter(line => line.startsWith('EXDATE:'))).toEqual(['EXDATE:20261217T060000Z']);
    });

    it('keeps independent UIDs for missing, deleted or nonrecurring parents and unusable original starts', () => {
      const series = mockEvents[0]!;
      const ordinary = { ...series, id: 'ordinary', rrule: undefined };
      const deleted = { ...series, id: 'removed', is_deleted: 1 as const };
      const child = { ...ordinary, id: 'orphan', recurrence: { parent_id: 'missing', original_start: series.start_timestamp } };
      const events = [series, ordinary, deleted, child,
        { ...child, id: 'deleted-parent', recurrence: { ...child.recurrence, parent_id: deleted.id } },
        { ...child, id: 'ordinary-parent', recurrence: { ...child.recurrence, parent_id: ordinary.id } },
        { ...child, id: 'missing-start', recurrence: { parent_id: series.id } },
        { ...child, id: 'invalid-start', recurrence: { parent_id: series.id, original_start: 1e20 } }];

      const lines = CalendarExporter.exportToIcs(events).split('\r\n');
      expect(lines.filter(line => line.startsWith('UID:'))).toEqual(
        events.filter(event => !event.is_deleted).map(event => `UID:${event.id}`));
      expect(lines.some(line => line.startsWith('RECURRENCE-ID:'))).toBe(false);
    });

    it('exports one wall-clock zone for the rule, skip and moved instance across New York DST', () => {
      const start = Date.parse('2026-03-05T14:30Z');
      const skipped = Date.parse('2026-03-19T13:30Z');
      const moved = Date.parse('2026-03-26T13:30Z');
      const series = { ...mockEvents[0]!, start_timestamp: start, end_timestamp: start + 3600000,
        rrule: 'FREQ=WEEKLY;UNTIL=20260409T093000', recurrence: { excluded_starts: [skipped, moved] } };
      const actual = Date.parse('2026-03-27T15:15Z');
      const child = { ...series, id: 'override', rrule: undefined, start_timestamp: actual, end_timestamp: actual + 3600000,
        recurrence: { parent_id: series.id, original_start: moved } };
      const rows = [child, series];
      const lines = CalendarExporter.exportToIcs(rows, 'America/New_York').split('\r\n');
      expect(lines.filter(line => line === 'BEGIN:VTIMEZONE')).toHaveLength(1);
      expect(lines).toContain('TZID:America/New_York');
      expect(lines).toContain('BEGIN:DAYLIGHT');
      expect(lines.filter(line => line === 'UID:' + series.id)).toHaveLength(2);
      expect(lines).toContain('DTSTART;TZID=America/New_York:20260305T093000');
      expect(lines).toContain('EXDATE;TZID=America/New_York:20260319T093000');
      expect(lines).toContain('RECURRENCE-ID;TZID=America/New_York:20260326T093000');
      expect(lines).toContain('DTSTART;TZID=America/New_York:20260327T111500');
      expect(lines).toContain('DTEND;TZID=America/New_York:20260327T121500');
      expect(lines).toContain('RRULE:FREQ=WEEKLY;UNTIL=20260409T133000Z');
      expect(CalendarExporter.exportToIcs(rows, 'Invalid/Source')).toBe(CalendarExporter.exportToIcs(rows));
      expect(CalendarExporter.exportToIcs(rows, 'UTC')).not.toContain('BEGIN:VTIMEZONE');
    });

    it('retains local weekdays across the UTC date boundary and normalizes legacy all-numeric cutoffs', () => {
      const start = Date.parse('2026-09-24T00:15:00+12:45');
      const series = { ...mockEvents[0]!, start_timestamp: start, end_timestamp: start + 3600000,
        rrule: 'FREQ=WEEKLY;BYDAY=TH;UNTIL=20261015' };
      const lines = CalendarExporter.exportToIcs([series], 'Pacific/Chatham').split('\r\n');
      expect(lines).toContain('DTSTART;TZID=Pacific/Chatham:20260924T001500');
      expect(lines).toContain('RRULE:FREQ=WEEKLY;BYDAY=TH;UNTIL=20261014T101500Z');
      expect(CalendarExporter.exportToIcs([{ ...series, rrule: undefined }], 'Pacific/Chatham')).not.toContain('VTIMEZONE');
    });

    it('preserves prefixed recurrence, skipped dates, all alerts and literal text in ICS', () => {
      const ics = CalendarExporter.exportToIcs([{
        ...mockEvents[0]!,
        title: '周会,中;文\\',
        notes: '备注\r\n下一行',
        rrule: 'RRULE:FREQ=WEEKLY',
        recurrence: { excluded_starts: [Date.UTC(2026, 11, 8, 2)] },
        reminders: [{ minutes_before: 0 }, { minutes_before: 15 }]
      }]);
      const lines = ics.split('\r\n');
      expect(lines).toContain('SUMMARY:周会\\,中\\;文\\\\');
      expect(lines).toContain('DESCRIPTION:备注\\n下一行');
      expect(lines).toContain('RRULE:FREQ=WEEKLY');
      expect(lines).toContain('EXDATE:20261208T020000Z');
      expect(lines.filter((line) => line === 'BEGIN:VALARM')).toHaveLength(2);
      expect(lines).toContain('TRIGGER:PT0M');
      expect(lines).toContain('TRIGGER:-PT15M');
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
