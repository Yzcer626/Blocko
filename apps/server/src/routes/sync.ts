import { Hono } from 'hono';
import { authMiddleware } from './auth';
import { getDatabase } from '../db/database';
import { TokenPayload } from '../auth/crypto';

export const syncRoutes = new Hono();

syncRoutes.use('*', authMiddleware);

export interface SyncEventRow {
  id: string;
  user_id: string;
  title: string;
  notes: string | null;
  start_timestamp: number;
  end_timestamp: number;
  is_all_day: number;
  rrule: string | null;
  category_id: string;
  status: string;
  reminders: string | null;
  version: number;
  created_at: number;
  updated_at: number;
  is_deleted: number;
}

function rowToEvent(row: SyncEventRow): any {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes || undefined,
    start_timestamp: row.start_timestamp,
    end_timestamp: row.end_timestamp,
    is_all_day: Boolean(row.is_all_day),
    rrule: row.rrule || undefined,
    category_id: row.category_id,
    status: row.status,
    reminders: row.reminders ? JSON.parse(row.reminders) : [],
    created_at: row.created_at,
    updated_at: row.updated_at,
    is_deleted: row.is_deleted
  };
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
        'SELECT * FROM user_events WHERE user_id = ? AND updated_at > ? ORDER BY updated_at ASC'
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

    const upsertStmt = db.prepare(`
      INSERT INTO user_events (
        id, user_id, title, notes, start_timestamp, end_timestamp, is_all_day,
        rrule, category_id, status, reminders, version, created_at, updated_at, is_deleted
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id, user_id) DO UPDATE SET
        title = excluded.title,
        notes = excluded.notes,
        start_timestamp = excluded.start_timestamp,
        end_timestamp = excluded.end_timestamp,
        is_all_day = excluded.is_all_day,
        rrule = excluded.rrule,
        category_id = excluded.category_id,
        status = excluded.status,
        reminders = excluded.reminders,
        version = excluded.version,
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

        const res = upsertStmt.run(
          evt.id,
          tokenPayload.userId,
          evt.title,
          evt.notes || null,
          evt.start_timestamp,
          evt.end_timestamp,
          evt.is_all_day ? 1 : 0,
          evt.rrule || null,
          evt.category_id || 'work',
          evt.status || 'CONFIRMED',
          evt.reminders ? JSON.stringify(evt.reminders) : JSON.stringify([]),
          evt.version || 1,
          evt.created_at || now,
          evt.updated_at || now,
          evt.is_deleted ? 1 : 0
        );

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
    return c.json({ error: err.message || '推送本地数据失败' }, 500);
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

    const upsertStmt = db.prepare(`
      INSERT INTO user_events (
        id, user_id, title, notes, start_timestamp, end_timestamp, is_all_day,
        rrule, category_id, status, reminders, version, created_at, updated_at, is_deleted
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id, user_id) DO UPDATE SET
        title = excluded.title,
        notes = excluded.notes,
        start_timestamp = excluded.start_timestamp,
        end_timestamp = excluded.end_timestamp,
        is_all_day = excluded.is_all_day,
        rrule = excluded.rrule,
        category_id = excluded.category_id,
        status = excluded.status,
        reminders = excluded.reminders,
        version = excluded.version,
        updated_at = excluded.updated_at,
        is_deleted = excluded.is_deleted
      WHERE excluded.updated_at >= user_events.updated_at
    `);

    let pushedCount = 0;

    db.transaction(() => {
      for (const evt of clientEvents) {
        if (!evt.id || !evt.title || typeof evt.start_timestamp !== 'number') continue;
        const res = upsertStmt.run(
          evt.id,
          tokenPayload.userId,
          evt.title,
          evt.notes || null,
          evt.start_timestamp,
          evt.end_timestamp,
          evt.is_all_day ? 1 : 0,
          evt.rrule || null,
          evt.category_id || 'work',
          evt.status || 'CONFIRMED',
          evt.reminders ? JSON.stringify(evt.reminders) : JSON.stringify([]),
          evt.version || 1,
          evt.created_at || now,
          evt.updated_at || now,
          evt.is_deleted ? 1 : 0
        );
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
    return c.json({ error: err.message || '双向同步失败' }, 500);
  }
});
