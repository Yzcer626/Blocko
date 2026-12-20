import { formatZonedDateTime } from '@blocko/core';

export function recurrenceFields(rule: string): Map<string, string> {
  return new Map(rule.trim().replace(/^RRULE:/i, '').split(';').filter(Boolean).map(field => {
    const split = field.indexOf('=');
    return [field.slice(0, split).toUpperCase(), field.slice(split + 1)];
  }));
}

/** Convert a UTC limit to the calendar's wall clock; floating limits already use it. */
export function recurrenceUntilText(value: string, timezone?: string): string {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value);
  if (!match) return value;
  const [, year, month, day, hour, minute, second, utc] = match;
  const date = `${year}-${month}-${day}`;
  if (!hour) return date;
  const time = `${hour}:${minute}:${second}`;
  if (!utc) return date + ' ' + time;
  const stamp = Date.parse(date + 'T' + time + 'Z');
  return Number.isFinite(stamp) ? formatZonedDateTime(stamp, timezone) + ':' + second : value;
}

export const recurrenceUnits: Readonly<Record<string, string>> = {
  DAILY: '天', WEEKLY: '周', MONTHLY: '月', YEARLY: '年'
};
const weekdays: Readonly<Record<string, string>> = {
  MO: '周一', TU: '周二', WE: '周三', TH: '周四', FR: '周五', SA: '周六', SU: '周日'
};

export function formatRRuleText(rule?: string, timezone?: string): string {
  if (!rule?.trim()) return '不重复';
  const fields = recurrenceFields(rule);
  const freq = fields.get('FREQ') ?? '';
  const unit = recurrenceUnits[freq];
  if (!unit || [...fields.keys()].some(k => !['FREQ', 'INTERVAL', 'BYDAY', 'COUNT', 'UNTIL', 'WKST'].includes(k))) return rule;
  const interval = Number(fields.get('INTERVAL') ?? '1');
  let frequency = interval === 1 ? `每${unit}重复` : `每 ${interval} ${unit}一次`;
  const byDay = fields.get('BYDAY');
  if (byDay) {
    const days = byDay.split(',');
    if (days.some(day => !weekdays[day])) return rule;
    if (freq === 'WEEKLY' && interval === 1 && byDay === 'MO,TU,WE,TH,FR') frequency = '工作日 (周一至周五)';
    else frequency += `（${days.map(day => weekdays[day]).join('、')}）`;
  }
  const parts = [frequency];
  if (fields.has('COUNT')) parts.push(`共 ${fields.get('COUNT')} 次`);
  const until = fields.get('UNTIL');
  if (until) parts.push('截至 ' + recurrenceUntilText(until, timezone).replace(/ 23:59:59$/, ''));
  const weekStart = fields.get('WKST');
  if (weekStart) parts.push('每周始于' + (weekdays[weekStart] ?? weekStart));
  return parts.join('，');
}
