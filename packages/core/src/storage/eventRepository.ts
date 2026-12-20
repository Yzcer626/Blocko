import type { IStorageDriver } from '@blocko/pal';
import type { CalendarEvent, Reminder } from '../models/event';
import { expandOccurrences } from '../rrule/expander';

export interface EventFilter {
  start_timestamp?: number;
  end_timestamp?: number;
  category_id?: string;
  include_deleted?: boolean;
  keyword?: string;
  exclude_cancelled?: boolean;
  expand_rrule?: boolean;
}

interface EventRow {
  id: string;
  title: string;
  notes: string | null;
  start_timestamp: number;
  end_timestamp: number;
  is_all_day: number;
  rrule: string | null;
  recurrence: string | null;
  category_id: string;
  status: string;
  created_at: number;
  updated_at: number;
  is_deleted: number;
}

interface ReminderRow {
  id: string;
  event_id: string;
  minutes_before: number;
  sound: string | null;
  created_at: number;
}

export class EventRepository {
  private driver: IStorageDriver;

  constructor(driver: IStorageDriver) {
    this.driver = driver;
  }

  /**
   * Insert or update an event and its associated reminders in a transaction
   */
  async upsert(event: CalendarEvent): Promise<void> {
    await this.driver.transaction(async () => {
      const sql = `
        INSERT INTO events (
          id, title, notes, start_timestamp, end_timestamp, 
          is_all_day, rrule, recurrence, category_id, status, created_at, updated_at, is_deleted
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          notes = excluded.notes,
          start_timestamp = excluded.start_timestamp,
          end_timestamp = excluded.end_timestamp,
          is_all_day = excluded.is_all_day,
          rrule = excluded.rrule,
          recurrence = excluded.recurrence,
          category_id = excluded.category_id,
          status = excluded.status,
          updated_at = excluded.updated_at,
          is_deleted = excluded.is_deleted;
      `;

      await this.driver.execute(sql, [
        event.id,
        event.title,
        event.notes ?? null,
        event.start_timestamp,
        event.end_timestamp,
        event.is_all_day ? 1 : 0,
        event.rrule ?? null,
        event.recurrence ? JSON.stringify(event.recurrence) : null,
        event.category_id,
        event.status,
        event.created_at,
        event.updated_at,
        event.is_deleted
      ]);

      // Remove existing reminders for this event
      await this.driver.execute('DELETE FROM reminders WHERE event_id = ?;', [event.id]);

      // Insert new reminders
      if (event.reminders && event.reminders.length > 0) {
        for (let i = 0; i < event.reminders.length; i++) {
          const reminder = event.reminders[i];
          if (!reminder) continue;
          const reminderId = `${event.id}_rem_${i}`;
          await this.driver.execute(
            'INSERT INTO reminders (id, event_id, minutes_before, sound, created_at) VALUES (?, ?, ?, ?, ?);',
            [reminderId, event.id, reminder.minutes_before, reminder.sound ?? null, Date.now()]
          );
        }
      }
    });
  }

  /**
   * Find event by ID
   */
  async findById(id: string): Promise<CalendarEvent | null> {
    const rows = await this.driver.query<EventRow>('SELECT * FROM events WHERE id = ?;', [id]);
    const row = rows[0];
    if (!row) {
      return null;
    }

    const reminders = await this.getRemindersForEvent(id);
    return this.rowToEvent(row, reminders);
  }

  /**
   * Query events with filtering options
   */
  async find(filter: EventFilter = {}): Promise<CalendarEvent[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (!filter.include_deleted) {
      conditions.push('is_deleted = 0');
    }

    if (filter.exclude_cancelled) {
      conditions.push("status != 'CANCELLED'");
    }

    if (filter.category_id) {
      conditions.push('category_id = ?');
      params.push(filter.category_id);
    }

    const keyword = filter.keyword?.trim();
    if (keyword) {
      const escaped = keyword.replace(/[\\%_]/g, '\\$&');
      const pattern = `%${escaped}%`;
      conditions.push("(title LIKE ? ESCAPE '\\' OR COALESCE(notes, '') LIKE ? ESCAPE '\\')");
      params.push(pattern, pattern);
    }

    if (filter.start_timestamp !== undefined) {
      if (filter.expand_rrule) {
        conditions.push("(end_timestamp >= ? OR (rrule IS NOT NULL AND rrule != ''))");
      } else {
        conditions.push('end_timestamp >= ?');
      }
      params.push(filter.start_timestamp);
    }

    if (filter.end_timestamp !== undefined) {
      conditions.push('start_timestamp <= ?');
      params.push(filter.end_timestamp);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `SELECT * FROM events ${whereClause} ORDER BY start_timestamp ASC;`;
    const rows = await this.driver.query<EventRow>(sql, params);

    const results: CalendarEvent[] = [];
    for (const row of rows) {
      const reminders = await this.getRemindersForEvent(row.id);
      results.push(this.rowToEvent(row, reminders));
    }

    if (
      filter.expand_rrule &&
      filter.start_timestamp !== undefined &&
      filter.end_timestamp !== undefined
    ) {
      if (filter.start_timestamp > filter.end_timestamp) {
        return [];
      }
      const expanded: CalendarEvent[] = [];
      for (const ev of results) {
        const occs = expandOccurrences(ev, filter.start_timestamp, filter.end_timestamp);
        for (const occ of occs) {
          expanded.push({
            ...ev,
            start_timestamp: occ.start_timestamp,
            end_timestamp: occ.end_timestamp
          });
        }
      }
      expanded.sort((a, b) => a.start_timestamp - b.start_timestamp);
      return expanded;
    }

    return results;
  }

  /**
   * Soft delete an event (is_deleted = 1)
   */
  async softDelete(id: string): Promise<void> {
    await this.driver.execute(
      'UPDATE events SET is_deleted = 1, updated_at = ? WHERE id = ?;',
      [Date.now(), id]
    );
  }

  /**
   * Restore a soft-deleted event (is_deleted = 0)
   */
  async restore(id: string): Promise<void> {
    await this.driver.execute(
      'UPDATE events SET is_deleted = 0, updated_at = ? WHERE id = ?;',
      [Date.now(), id]
    );
  }

  /**
   * Hard delete / shred items soft-deleted for more than X milliseconds (default 30 days)
   */
  async purgeExpiredTrash(retentionMs: number = 30 * 24 * 60 * 60 * 1000): Promise<number> {
    const thresholdTimestamp = Date.now() - retentionMs;
    const toDelete = await this.driver.query<{ id: string }>(
      'SELECT id FROM events WHERE is_deleted = 1 AND updated_at < ?;',
      [thresholdTimestamp]
    );

    if (toDelete.length > 0) {
      await this.driver.transaction(async () => {
        for (const item of toDelete) {
          await this.driver.execute('DELETE FROM events WHERE id = ?;', [item.id]);
        }
      });
    }

    return toDelete.length;
  }

  private async getRemindersForEvent(eventId: string): Promise<Reminder[]> {
    const rows = await this.driver.query<ReminderRow>(
      'SELECT * FROM reminders WHERE event_id = ? ORDER BY minutes_before ASC;',
      [eventId]
    );
    return rows.map(r => ({
      minutes_before: r.minutes_before,
      sound: r.sound ?? undefined
    }));
  }

  private rowToEvent(row: EventRow, reminders: Reminder[]): CalendarEvent {
    return {
      id: row.id,
      title: row.title,
      notes: row.notes ?? undefined,
      start_timestamp: row.start_timestamp,
      end_timestamp: row.end_timestamp,
      is_all_day: row.is_all_day === 1,
      rrule: row.rrule ?? undefined,
      ...(row.recurrence && { recurrence: JSON.parse(row.recurrence) }),
      category_id: row.category_id,
      status: row.status as CalendarEvent['status'],
      reminders,
      created_at: row.created_at,
      updated_at: row.updated_at,
      is_deleted: (row.is_deleted === 1 ? 1 : 0) as 0 | 1
    };
  }
}
