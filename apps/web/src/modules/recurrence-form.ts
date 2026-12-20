import { zonedComponentsToTimestamp } from '@blocko/core';
import { recurrenceFields, recurrenceUnits, recurrenceUntilText } from '@blocko/ui';
import { calendarTimezone } from './calendar-state';

export function bindRecurrenceForm(select: HTMLSelectElement, start: HTMLInputElement, timezone = calendarTimezone) {
  const interval = document.getElementById('event-rule-interval') as HTMLInputElement;
  const end = document.getElementById('event-rule-end') as HTMLSelectElement;
  const count = document.getElementById('event-rule-count') as HTMLInputElement;
  const until = document.getElementById('event-rule-until') as HTMLInputElement;
  const inputs = [interval, end, count, until] as const;

  function sync() {
    const unit = recurrenceUnits[recurrenceFields(select.value).get('FREQ') ?? ''];
    document.getElementById('event-rule-options')!.hidden = !unit;
    document.getElementById('event-rule-interval-label')!.textContent = unit ? `重复间隔（${unit}）` : '重复间隔';
    const disabled = !unit || select.disabled;
    interval.disabled = end.disabled = disabled;
    count.disabled = disabled || end.value !== 'count';
    until.disabled = disabled || end.value !== 'until';
    document.getElementById('event-rule-count-group')!.hidden = end.value !== 'count';
    document.getElementById('event-rule-until-group')!.hidden = end.value !== 'until';
    until.min = start.value;
  }

  function load() {
    const fields = recurrenceFields(select.value);
    interval.value = fields.get('INTERVAL') ?? '1';
    count.value = fields.get('COUNT') ?? '';
    until.value = recurrenceUntilText(fields.get('UNTIL') ?? '', timezone).slice(0, 10);
    end.value = count.value ? 'count' : until.value ? 'until' : 'never';
    sync();
  }

  function rule(): string | undefined {
    const original = select.value;
    if (!original || interval.disabled) return original || undefined;
    const fields = recurrenceFields(original);
    const originalDate = recurrenceUntilText(fields.get('UNTIL') ?? '', timezone).slice(0, 10);
    // Preserve exact UTC/floating limits, qualifiers and the original encoding on unrelated edits.
    const originalEnd = fields.has('COUNT') ? 'count' : fields.has('UNTIL') ? 'until' : 'never';
    const sameEnd = end.value === originalEnd &&
      (end.value !== 'count' || count.value === fields.get('COUNT')) &&
      (end.value !== 'until' || until.value === originalDate);
    if (sameEnd && interval.value === (fields.get('INTERVAL') ?? '1')) return original;
    fields.set('INTERVAL', String(Number(interval.value)));
    if (end.value === 'count') fields.set('COUNT', String(Number(count.value)));
    else fields.delete('COUNT');
    if (end.value !== 'until') fields.delete('UNTIL');
    else if (until.value !== originalDate) {
      const [year, month, day] = until.value.split('-').map(Number);
      const timestamp = zonedComponentsToTimestamp(year!, month!, day!, 23, 59, 59, 0, timezone);
      fields.set('UNTIL', new Date(timestamp).toISOString().replace(/[-:]/g, '').replace('.000', ''));
    }
    const prefix = original.startsWith('RRULE:') ? 'RRULE:' : '';
    return prefix + [...fields].map(([key, value]) => `${key}=${value}`).join(';');
  }

  select.addEventListener('change', load);
  end.addEventListener('change', sync);
  start.addEventListener('input', sync);
  return { inputs, load, sync, rule };
}
