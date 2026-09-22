import { describe, it, expect } from 'vitest';
import { getLunarDateInfo } from '../src/calendar/lunar';

describe('CP 7.1.1 Lunar Calendar Rigorous Verification (1900-2100)', () => {
  it('correctly calculates century boundary at 1900-01-31 (Geng-Zi year Lunar New Year)', () => {
    const info = getLunarDateInfo(1900, 1, 31);
    expect(info.lunarYear).toBe(1900);
    expect(info.lunarMonth).toBe(1);
    expect(info.lunarDay).toBe(1);
    expect(info.lunarDayChinese).toBe('初一');
    expect(info.yearShengXiao).toBe('鼠');
  });

  it('correctly calculates leap month in 2020 (Leap 4th month)', () => {
    // 2020-05-23 is Gregorian date for Lunar 2020 Leap Month 4 Day 1
    const leapDay1 = getLunarDateInfo(2020, 5, 23);
    expect(leapDay1.lunarYear).toBe(2020);
    expect(leapDay1.lunarMonth).toBe(4);
    expect(leapDay1.isLeapMonth).toBe(true);
    expect(leapDay1.lunarDayChinese).toBe('初一');
  });

  it('correctly calculates leap month in 2023 (Leap 2nd month)', () => {
    // 2023-03-22 is Lunar 2023 Leap Month 2 Day 1
    const leapDay1 = getLunarDateInfo(2023, 3, 22);
    expect(leapDay1.lunarYear).toBe(2023);
    expect(leapDay1.lunarMonth).toBe(2);
    expect(leapDay1.isLeapMonth).toBe(true);
  });

  it('correctly calculates boundary at 2099-2100', () => {
    // 2100-02-09 is Lunar 2100-01-01
    const info2100 = getLunarDateInfo(2100, 2, 9);
    expect(info2100.lunarYear).toBe(2100);
    expect(info2100.lunarMonth).toBe(1);
    expect(info2100.lunarDay).toBe(1);
    expect(info2100.lunarDayChinese).toBe('初一');
  });

  it('accurately predicts Solar Terms (二十四节气)', () => {
    // Qingming in 2026: 2026-04-05
    const qingming = getLunarDateInfo(2026, 4, 5);
    expect(qingming.solarTerm).toBe('清明');

    // Dongzhi in 2026: 2026-12-22
    const dongzhi = getLunarDateInfo(2026, 12, 22);
    expect(dongzhi.solarTerm).toBe('冬至');
  });
});

describe('CP 7.1.2 Timezone & Daylight Saving Time (DST) Transition', () => {
  it('maintains absolute UTC timestamp constancy across timezones', () => {
    // Timestamp for 2026-06-15 10:00:00 UTC
    const fixedUtcTimestamp = Date.UTC(2026, 5, 15, 10, 0, 0);

    // Format in Beijing (UTC+8)
    const beijingFormatter = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    const beijingStr = beijingFormatter.format(new Date(fixedUtcTimestamp));
    expect(beijingStr).toContain('18:00'); // 10:00 UTC + 8h = 18:00

    // Format in New York (EDT, UTC-4 in summer)
    const nyFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    const nyStr = nyFormatter.format(new Date(fixedUtcTimestamp));
    expect(nyStr).toContain('06:00'); // 10:00 UTC - 4h = 06:00
  });

  it('correctly shifts local hour across US DST spring forward transition without altering UTC', () => {
    // US DST 2026 starts on Sunday, March 8, 2026 at 2:00 AM -> becomes 3:00 AM (UTC-5 -> UTC-4)
    // Before DST transition: 2026-03-07 18:00:00 UTC (13:00 EST, UTC-5)
    const t1 = Date.UTC(2026, 2, 7, 18, 0, 0);
    // After DST transition: 2026-03-09 18:00:00 UTC (14:00 EDT, UTC-4)
    const t2 = Date.UTC(2026, 2, 9, 18, 0, 0);

    const nyFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      hour: '2-digit',
      hour12: false
    });

    expect(nyFormatter.format(new Date(t1))).toBe('13');
    expect(nyFormatter.format(new Date(t2))).toBe('14');
  });
});
