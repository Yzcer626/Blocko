import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CalendarExporter } from '../src/export/calendarExporter';
import { DataPrivacyManager } from '../src/export/dataPrivacy';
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
    });

    afterEach(async () => {
      await driver.close();
    });

    it('physically shreds all database records and resets user_version upon request', async () => {
      // Assert data exists before shredding
      const eventsBefore = await driver.query('SELECT * FROM events;');
      expect(eventsBefore).toHaveLength(1);

      // Execute complete physical wipe
      await privacyManager.shredAllLocalData();

      const eventsAfter = await driver.query('SELECT * FROM events;');
      expect(eventsAfter).toHaveLength(0);

      const categoriesAfter = await driver.query('SELECT * FROM categories;');
      expect(categoriesAfter).toHaveLength(0);

      const versionAfter = await runner.getCurrentVersion();
      expect(versionAfter).toBe(0);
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
