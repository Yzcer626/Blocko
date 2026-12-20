import { Hono } from 'hono';
import { authMiddleware } from './auth';
import { getDatabase } from '../db/database';
import { TokenPayload } from '../auth/crypto';

import { rowToEvent, type SyncEventRow } from './sync-event';
import { reconcile, sameValue } from './reconcile';
import { CalendarEventSchema } from '@blocko/core';

export const syncRoutes = new Hono();

syncRoutes.use('*', authMiddleware);
syncRoutes.post('/reconcile', reconcile);
syncRoutes.post('/reconcile-series', reconcile);

class LegacySyncConflict extends Error {}

// Older clients upload entire calendars. A guarded cloud row may only be changed
// if their last pull already included that revision. Untouched old copies are pull-only.
function allowLegacyWrite(row: SyncEventRow | undefined, event: any, cursor: number) {
  if (!row?.cloud_written_at) return true;
  const parsed = CalendarEventSchema.safeParse(event);
  if (parsed.success && sameValue(parsed.data, CalendarEventSchema.parse(rowToEvent(row)))) return false;
  if (cursor && event.updated_at < cursor) return false;
  if (cursor > row.cloud_written_at) return true;
  throw new LegacySyncConflict('云端日程已变更，请在新版客户端核对后同步。');
}

/**
 * POST /api/sync/pull
 * Pull incremental changes from cloud
 */
syncRoutes.post('/pull', async (c: any) => {
  try {
    const tokenPayload = c.get('tokenPayload') as TokenPayload;
    const body = await c.req.json();
    const sinceTimestamp = typeof body.sinceTimestamp === 'number' ? body.sinceTimestamp : 0;

    const db = getDatabase();
    const rows = db
      .prepare(
        'SELECT * FROM user_events WHERE user_id = ? AND COALESCE(cloud_written_at, updated_at) > ? ORDER BY COALESCE(cloud_written_at, updated_at) ASC'
      )
      .all(tokenPayload.userId, sinceTimestamp) as SyncEventRow[];

    const events = rows.map(rowToEvent);
    const now = Date.now();

    return c.json({
      success: true,
      events,
      serverTimestamp: now
    });
  } catch (err: any) {
    return c.json({ error: err.message || '拉取云端数据失败' }, 500);
  }
});

/**
 * POST /api/sync/push
 * Push client changes to cloud with Last-Write-Wins (LWW)
 */
syncRoutes.post('/push', async (c: any) => {
  try {
    const tokenPayload = c.get('tokenPayload') as TokenPayload;
    const body = await c.req.json();
    const events = Array.isArray(body.events) ? body.events : [];

    const db = getDatabase();
    const now = Date.now();
    let acceptedCount = 0;
    let rejectedCount = 0;

    const readRow = db.prepare('SELECT * FROM user_events WHERE id=? AND user_id=?');
    const stamp = db.prepare('UPDATE user_events SET cloud_written_at=? WHERE id=? AND user_id=?');
    const upsertStmt = db.prepare(`
      INSERT INTO user_events (
        id, user_id, title, notes, start_timestamp, end_timestamp, is_all_day,
        rrule, recurrence, category_id, status, reminders, version, created_at, updated_at, is_deleted
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id, user_id) DO UPDATE SET
        title = excluded.title,
        notes = excluded.notes,
        start_timestamp = excluded.start_timestamp,
        end_timestamp = excluded.end_timestamp,
        is_all_day = excluded.is_all_day,
        rrule = excluded.rrule,
        recurrence = excluded.recurrence,
        category_id = excluded.category_id,
        status = excluded.status,
        reminders = excluded.reminders,
        version = MAX(user_events.version, excluded.version),
        updated_at = excluded.updated_at,
        is_deleted = excluded.is_deleted
      WHERE excluded.updated_at >= user_events.updated_at
    `);

    db.transaction(() => {
      for (const evt of events) {
        if (!evt.id || !evt.title || typeof evt.start_timestamp !== 'number') {
          rejectedCount++;
          continue;
        }

        const row = readRow.get(evt.id, tokenPayload.userId) as SyncEventRow | undefined;
        if (!allowLegacyWrite(row, evt, body.lastSyncTime || 0)) continue;
        const res = upsertStmt.run(
          evt.id,
          tokenPayload.userId,
          evt.title,
          evt.notes || null,
          evt.start_timestamp,
          evt.end_timestamp,
          evt.is_all_day ? 1 : 0,
          evt.rrule || null,
          evt.recurrence ? JSON.stringify(evt.recurrence) : null,
          evt.category_id || 'work',
          evt.status || 'CONFIRMED',
          evt.reminders ? JSON.stringify(evt.reminders) : JSON.stringify([]),
          evt.version || 1,
          evt.created_at || now,
          evt.updated_at || now,
          evt.is_deleted ? 1 : 0
        );

        if (row?.cloud_written_at && res.changes) stamp.run(now, evt.id, tokenPayload.userId);
        if (res.changes > 0) {
          acceptedCount++;
        } else {
          rejectedCount++;
        }
      }

      db.prepare(
        'INSERT INTO user_sync_meta (user_id, last_synced_at) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET last_synced_at = excluded.last_synced_at'
      ).run(tokenPayload.userId, now);
    })();

    return c.json({
      success: true,
      acceptedCount,
      rejectedCount,
      serverTimestamp: now
    });
  } catch (err: any) {
    return c.json({ error: err.message || '推送本地数据失败' }, err instanceof LegacySyncConflict ? 409 : 500);
  }
});

/**
 * POST /api/sync/full
 * Full bidirectional two-way sync
 */
syncRoutes.post('/full', async (c: any) => {
  try {
    const tokenPayload = c.get('tokenPayload') as TokenPayload;
    const body = await c.req.json();
    const clientEvents = Array.isArray(body.clientEvents) ? body.clientEvents : [];
    const lastSyncTime = typeof body.lastSyncTime === 'number' ? body.lastSyncTime : 0;

    const db = getDatabase();
    const now = Date.now();

    const readRow = db.prepare('SELECT * FROM user_events WHERE id=? AND user_id=?');
    const stamp = db.prepare('UPDATE user_events SET cloud_written_at=? WHERE id=? AND user_id=?');
    const upsertStmt = db.prepare(`
      INSERT INTO user_events (
        id, user_id, title, notes, start_timestamp, end_timestamp, is_all_day,
        rrule, recurrence, category_id, status, reminders, version, created_at, updated_at, is_deleted
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id, user_id) DO UPDATE SET
        title = excluded.title,
        notes = excluded.notes,
        start_timestamp = excluded.start_timestamp,
        end_timestamp = excluded.end_timestamp,
        is_all_day = excluded.is_all_day,
        rrule = excluded.rrule,
        recurrence = excluded.recurrence,
        category_id = excluded.category_id,
        status = excluded.status,
        reminders = excluded.reminders,
        version = MAX(user_events.version, excluded.version),
        updated_at = excluded.updated_at,
        is_deleted = excluded.is_deleted
      WHERE excluded.updated_at >= user_events.updated_at
    `);

    let pushedCount = 0;

    db.transaction(() => {
      for (const evt of clientEvents) {
        if (!evt.id || !evt.title || typeof evt.start_timestamp !== 'number') continue;
        const row = readRow.get(evt.id, tokenPayload.userId) as SyncEventRow | undefined;
        if (!allowLegacyWrite(row, evt, lastSyncTime)) continue;
        const res = upsertStmt.run(
          evt.id,
          tokenPayload.userId,
          evt.title,
          evt.notes || null,
          evt.start_timestamp,
          evt.end_timestamp,
          evt.is_all_day ? 1 : 0,
          evt.rrule || null,
          evt.recurrence ? JSON.stringify(evt.recurrence) : null,
          evt.category_id || 'work',
          evt.status || 'CONFIRMED',
          evt.reminders ? JSON.stringify(evt.reminders) : JSON.stringify([]),
          evt.version || 1,
          evt.created_at || now,
          evt.updated_at || now,
          evt.is_deleted ? 1 : 0
        );
        if (row?.cloud_written_at && res.changes) stamp.run(now, evt.id, tokenPayload.userId);
        if (res.changes > 0) pushedCount++;
      }

      db.prepare(
        'INSERT INTO user_sync_meta (user_id, last_synced_at) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET last_synced_at = excluded.last_synced_at'
      ).run(tokenPayload.userId, now);
    })();

    // Pull all events for this user (or only those updated since lastSyncTime if incremental)
    const rows = db
      .prepare('SELECT * FROM user_events WHERE user_id = ? ORDER BY updated_at ASC')
      .all(tokenPayload.userId) as SyncEventRow[];

    const syncedEvents = rows.map(rowToEvent);

    return c.json({
      success: true,
      syncedEvents,
      pushedCount,
      serverTimestamp: now
    });
  } catch (err: any) {
    return c.json({ error: err.message || '双向同步失败' }, err instanceof LegacySyncConflict ? 409 : 500);
  }
});
