import type { Context } from 'hono';
import { createHash } from 'node:crypto';
import { CalendarEventSchema, seriesFamilies, type CalendarEvent } from '@blocko/core';
import { isDeepStrictEqual } from 'node:util';
import { getDatabase } from '../db/database';
import { rowToEvent, type SyncEventRow } from './sync-event';

type EventValue = CalendarEvent | null;
type Change = { id: string; base: EventValue; event: EventValue };

const groups: (keyof CalendarEvent)[][] = [
  ['title'], ['notes'], ['category_id'], ['reminders'], ['status'],
  ['start_timestamp', 'end_timestamp', 'is_all_day', 'rrule', 'recurrence']
];

function sameFields(a: CalendarEvent, b: CalendarEvent, keys: (keyof CalendarEvent)[]) {
  return keys.every(key => isDeepStrictEqual(a[key], b[key]));
}

export function sameValue(a: EventValue, b: EventValue) {
  if (!a || !b) return a === b;
  return a.is_deleted === b.is_deleted && groups.every(keys => sameFields(a, b, keys));
}

function structuralChange(a: EventValue, b: EventValue) {
  if (!a || !b) return a !== b;
  return !sameFields(a, b, ['rrule', 'recurrence', 'is_deleted', 'start_timestamp', 'end_timestamp', 'is_all_day', 'status']);
}

/** Undefined signals a conflict. Keep deletions as tombstones for offline peers. */
function merge(base: EventValue, local: EventValue, remote: EventValue): EventValue | undefined {
  if (sameValue(local, base) || sameValue(local, remote)) return remote;
  if ((!local || local.is_deleted) && remote?.is_deleted) return remote;
  if (sameValue(remote, base)) return local ?? (remote && { ...remote, is_deleted: 1 });
  if (!base || !local || !remote || local.is_deleted !== base.is_deleted || remote.is_deleted !== base.is_deleted) return;
  const result = { ...remote };
  for (const keys of groups) {
    if (sameFields(local, base, keys)) continue;
    if (!sameFields(remote, base, keys) && !sameFields(remote, local, keys)) return;
    for (const key of keys) Object.assign(result, { [key]: local[key] });
  }
  return result;
}

export async function reconcile(c: Context) {
  const userId = c.get('tokenPayload').userId as string;
  const body = await c.req.json();
  if (!Array.isArray(body.changes)) return c.json({ error: '缺少日程改动' }, 400);
  const changes: Change[] = [];
  const seen = new Set<string>();
  for (const entry of body.changes) {
    const parse = (value: unknown) => value === null ? null : CalendarEventSchema.safeParse(value).data;
    const base = parse(entry?.base);
    const event = parse(entry?.event);
    const id = entry?.id;
    if (base === undefined || event === undefined || (!base && !event) || seen.has(id) ||
        (base && base.id !== id) || (event && event.id !== id)) return c.json({ error: '日程改动无效' }, 400);
    seen.add(id);
    changes.push({ id, base, event });
  }
  const known = body.seriesBase === undefined ? [] : CalendarEventSchema.array().safeParse(body.seriesBase).data;
  if (!known) return c.json({ error: '系列同步基线无效' }, 400);
  const upgrade = () => c.json({ error: '请使用新版日历重新核对系列后同步。' }, 409);
  // Older split requests do not identify the predecessor of a new successor.
  if (body.seriesBase === undefined && changes.some(c => c.base?.rrule && structuralChange(c.base, c.event)) &&
      changes.some(c => !c.base && c.event?.rrule)) return upgrade();
  const db = getDatabase();
  const all = db.prepare('SELECT * FROM user_events WHERE user_id = ? ORDER BY id');
  const received = db.prepare('SELECT 1 FROM user_sync_receipts WHERE user_id=? AND digest=?');
  const acknowledge = db.prepare('INSERT INTO user_sync_receipts (user_id,digest) VALUES (?,?)');
  const write = db.prepare(`INSERT INTO user_events
    (user_id,id,title,notes,start_timestamp,end_timestamp,is_all_day,rrule,recurrence,category_id,status,reminders,version,created_at,updated_at,is_deleted,cloud_written_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,2,?,?,?,?) ON CONFLICT(id,user_id) DO UPDATE SET
    title=excluded.title,notes=excluded.notes,start_timestamp=excluded.start_timestamp,end_timestamp=excluded.end_timestamp,
    is_all_day=excluded.is_all_day,rrule=excluded.rrule,recurrence=excluded.recurrence,category_id=excluded.category_id,
    status=excluded.status,reminders=excluded.reminders,version=user_events.version+1,updated_at=excluded.updated_at,
    is_deleted=excluded.is_deleted,cloud_written_at=excluded.cloud_written_at`);
  const result = db.transaction(() => {
    const rows = all.all(userId) as SyncEventRow[];
    const remote = new Map(rows.map(row => [row.id, rowToEvent(row) as CalendarEvent]));
    const ancestors = new Map(known.map(row => [row.id, row]));
    for (const { base } of changes) if (base) ancestors.set(base.id, base);
    const families = seriesFamilies(remote.values(), ancestors.values(), changes.flatMap(c => c.event ? [c.event] : []));
    const familyById = new Map(families.flatMap(ids => ids.map(id => [id, ids] as const)));
    const proposed = new Map(changes.map(c => [c.id, c.event]));
    const conflicts = new Set<string>();
    const pending = [];
    for (const { id, base, event } of changes) {
      const digest = createHash('sha256').update(JSON.stringify([body.round ?? null, base, event])).digest('hex');
      if (received.get(userId, digest)) continue;
      const row = remote.get(id);
      const current = row ? CalendarEventSchema.parse(row) : null;
      const merged = merge(base, event, current);
      const family = familyById.get(id);
      // A new child may have been added after the preview, even for an already skipped slot.
      const staleMembership = !sameValue(event, current) && structuralChange(base, event) &&
        family?.some(member => {
          const cloud = remote.get(member) ?? null;
          return structuralChange(ancestors.get(member) ?? null, cloud) &&
            !(proposed.has(member) && sameValue(proposed.get(member) ?? null, cloud));
        });
      if (merged === undefined || staleMembership) {
        if (family) for (const member of family) conflicts.add(member);
        else conflicts.add(id);
      } else pending.push({ id, event, current, merged, digest });
    }
    if (body.seriesBase === undefined && [...conflicts].some(id => familyById.has(id))) return null;
    // Every related row has now been validated against the same SQLite snapshot.
    for (const { id, event, current, merged, digest } of pending) {
      if (conflicts.has(id)) continue;
      acknowledge.run(userId, digest);
      if (!merged || sameValue(merged, current)) continue;
      write.run(userId, id, merged.title, merged.notes ?? null, merged.start_timestamp, merged.end_timestamp,
        Number(merged.is_all_day), merged.rrule ?? null, merged.recurrence ? JSON.stringify(merged.recurrence) : null,
        merged.category_id, merged.status, JSON.stringify(merged.reminders), current?.created_at ?? merged.created_at,
        event && merged === event ? event.updated_at : Date.now(), merged.is_deleted, Date.now());
    }
    return { conflicts: [...conflicts], conflictFamilies: families.filter(ids => conflicts.has(ids[0]!)),
      syncedEvents: (all.all(userId) as SyncEventRow[]).map(rowToEvent), serverTimestamp: Date.now() };
  }).immediate();
  if (!result) return upgrade();
  return c.json(result);
}
