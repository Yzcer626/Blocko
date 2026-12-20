import { CalendarEventSchema, isRestorableRecurrence, type CalendarEvent } from '@blocko/core';
import { CalendarEditConflict } from '../storage/eventChanges';

export function readBackup(text: string): CalendarEvent[] {
  const backup = JSON.parse(text);
  if (backup?.version !== '1.0.0' || !Array.isArray(backup.events)) {
    throw new Error('请选择 Blocko 导出的 1.0.0 版 JSON 日程备份。');
  }
  const ids = new Set<string>();
  return backup.events.map((entry: unknown, index: number) => {
    const result = CalendarEventSchema.safeParse(entry);
    if (!result.success || !result.data.title) throw new Error(`第 ${index + 1} 条日程无效。`);
    const event = result.data;
    const timestamps = [event.start_timestamp, event.end_timestamp, event.created_at, event.updated_at,
      ...(event.recurrence?.excluded_starts ?? [])];
    if (event.recurrence?.original_start) timestamps.push(event.recurrence.original_start);
    if (timestamps.some((ts) => !Number.isFinite(new Date(ts).getTime()))) {
      throw new Error(`第 ${index + 1} 条日程的日期无效。`);
    }
    if (event.rrule && !isRestorableRecurrence(event.rrule)) {
      throw new Error(`第 ${index + 1} 条日程的重复规则无效或重复频率过高。`);
    }
    if (ids.has(event.id)) throw new Error(`第 ${index + 1} 条日程的编号重复。`);
    ids.add(event.id);
    return event;
  });
}

export function bindCalendarBackupRestore(
  ctx: { events: CalendarEvent[]; activePreview?: unknown },
  commit: (ctx: { events: CalendarEvent[] }, before: CalendarEvent[], after: CalendarEvent[]) => Promise<void>,
  refresh?: () => void
) {
  const input = document.getElementById('restore-backup-file') as HTMLInputElement | null;
  const confirm = document.getElementById('btn-confirm-restore') as HTMLButtonElement | null;
  const status = document.getElementById('restore-backup-status');
  if (!input || !confirm || !status) return;

  let pending: CalendarEvent[] = [];
  let before: CalendarEvent[] = [];
  let revision = 0;
  const reset = () => {
    revision++;
    pending = [];
    input.value = '';
    confirm.hidden = true;
    status.textContent = '';
  };
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    const generation = ++revision;
    pending = [];
    confirm.hidden = true;
    status.textContent = '';
    if (!file) return;
    try {
      const records = readBackup(await file.text());
      if (generation !== revision) return;
      const ids = new Set(records.map(event => event.id));
      before = structuredClone(ctx.events.filter(event => ids.has(event.id)));
      const overlaps = before.length;
      const deleted = records.filter((event) => event.is_deleted).length;
      status.textContent = `备份有 ${records.length} 条记录，新增 ${records.length - overlaps} 条，覆盖同编号 ${overlaps} 条，其中 ${deleted} 条标为已删除。其余日程保留，登录后按当前账号同步。`;
      pending = records;
      confirm.hidden = !pending.length;
    } catch (err) {
      if (generation === revision) status.textContent = err instanceof SyntaxError ? '文件不是有效的 JSON。' :
        err instanceof Error ? err.message : '读取备份文件失败。';
    }
  });
  confirm.addEventListener('click', async () => {
    if (!pending.length || confirm.disabled) return;
    input.disabled = confirm.disabled = true;
    const now = Date.now();
    const records = pending.map((event) => ({ ...event, updated_at: now }));
    try {
      await commit(ctx, before, records);
      ctx.activePreview = null;
      reset();
      status.textContent = `已恢复 ${records.length} 条日程记录。`;
      refresh?.();
    } catch (error) {
      status.textContent = error instanceof CalendarEditConflict
        ? '日程已变更，请重新选择备份，核对后合并。' : '恢复失败，请检查浏览器存储空间后重试。';
    } finally {
      input.disabled = confirm.disabled = false;
    }
  });
  return reset;
}
