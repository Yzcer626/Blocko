import { REMINDER_OPTIONS, RRULE_OPTIONS } from './types';

export function parseReminderValues(values: string | string[]): string[] {
  return Array.isArray(values)
    ? values
    : values
      ? values.split(',').map((s) => s.trim())
      : ['-1'];
}

export function getReminderLabel(values: string | string[]): string {
  const arr = parseReminderValues(values);
  const nonNegative = arr.filter((v) => v !== '-1' && v !== '');
  if (nonNegative.length === 0) return '不提醒';

  if (nonNegative.length === 1) {
    const opt = REMINDER_OPTIONS.find((o) => o.value === nonNegative[0]);
    if (!opt) return '提醒';
    return opt.label.replace(/\s*（.*?）|\s*\(.*?\)/g, '');
  }

  nonNegative.sort((a, b) => Number(a) - Number(b));
  const shortNames = nonNegative.map((v) => {
    const opt = REMINDER_OPTIONS.find((o) => o.value === v);
    if (!opt) return v;
    return opt.label.replace('提前 ', '').replace(/\s*（.*?）|\s*\(.*?\)/g, '');
  });

  if (shortNames.length <= 2) {
    return shortNames.join('、');
  }
  return `已选${shortNames.length}项: ${shortNames.join('、')}`;
}

export function getRruleLabel(val: string): string {
  const found = RRULE_OPTIONS.find((o) => o.value === val);
  return found ? found.label : '不重复';
}

export function formatDateInputValue(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatTimeInputValue(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatDurationHtml(diffMin: number): string {
  if (diffMin <= 0) {
    return '时长：<br><span class="m-duration-val">已早于开始</span>';
  }
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  let valStr = '';
  if (hours > 0) {
    valStr = mins === 0 ? `${hours}小时00分钟` : `${hours}小时${mins}分钟`;
  } else {
    valStr = `${mins}分钟`;
  }
  return `时长：<br><span class="m-duration-val">${valStr}</span>`;
}
