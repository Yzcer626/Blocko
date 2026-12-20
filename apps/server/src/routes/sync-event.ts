export interface SyncEventRow {
  id: string;
  user_id: string;
  title: string;
  notes: string | null;
  start_timestamp: number;
  end_timestamp: number;
  is_all_day: number;
  rrule: string | null;
  recurrence: string | null;
  category_id: string;
  status: string;
  reminders: string | null;
  version: number;
  created_at: number;
  updated_at: number;
  cloud_written_at: number | null;
  is_deleted: number;
}

export function rowToEvent(row: SyncEventRow): any {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes ?? undefined,
    start_timestamp: row.start_timestamp,
    end_timestamp: row.end_timestamp,
    is_all_day: Boolean(row.is_all_day),
    rrule: row.rrule || undefined,
    ...(row.recurrence && { recurrence: JSON.parse(row.recurrence) }),
    category_id: row.category_id,
    status: row.status,
    reminders: row.reminders ? JSON.parse(row.reminders) : [],
    created_at: row.created_at,
    updated_at: row.updated_at,
    is_deleted: row.is_deleted
  };
}
