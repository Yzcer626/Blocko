import { describe, it, expect } from 'vitest';
import {
  CalendarEventSchema,
  transitionEventStatus,
  InvalidStateTransitionError
} from '../src/models/event';

describe('CalendarEvent Domain Model & State Transitions', () => {
  const validEventData = {
    id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    title: '架构技术评审会',
    notes: '讨论 Blocko 跨端架构设计',
    start_timestamp: 1774180800000,
    end_timestamp: 1774184400000,
    is_all_day: false,
    category_id: 'work',
    status: 'CONFIRMED' as const,
    reminders: [{ minutes_before: 15 }],
    created_at: 1774100000000,
    updated_at: 1774100000000,
    is_deleted: 0 as const
  };

  it('CP 2.1: 应通过合法的日程对象校验', () => {
    const parsed = CalendarEventSchema.parse(validEventData);
    expect(parsed.title).toBe('架构技术评审会');
    expect(parsed.status).toBe('CONFIRMED');
    expect(parsed.reminders).toHaveLength(1);
  });

  it('CP 2.1: 标题越界防护（101字符应拦截）', () => {
    const longTitle = 'a'.repeat(101);
    expect(() =>
      CalendarEventSchema.parse({
        ...validEventData,
        title: longTitle
      })
    ).toThrow();
  });

  it('CP 2.1: 备注越界防护（2001字符应拦截）', () => {
    const longNotes = 'a'.repeat(2001);
    expect(() =>
      CalendarEventSchema.parse({
        ...validEventData,
        notes: longNotes
      })
    ).toThrow();
  });

  it('CP 2.1: 结束时间早于开始时间应拦截', () => {
    expect(() =>
      CalendarEventSchema.parse({
        ...validEventData,
        start_timestamp: 1774184400000,
        end_timestamp: 1774180800000
      })
    ).toThrow('结束时间不能早于开始时间');
  });

  it('CP 2.1: 状态机合法流转', () => {
    // TENTATIVE -> CONFIRMED -> COMPLETED
    expect(transitionEventStatus('TENTATIVE', 'CONFIRMED')).toBe('CONFIRMED');
    expect(transitionEventStatus('CONFIRMED', 'COMPLETED')).toBe('COMPLETED');
    expect(transitionEventStatus('CONFIRMED', 'CANCELLED')).toBe('CANCELLED');
  });

  it('CP 2.1: 状态机非法流转应抛出 InvalidStateTransitionError', () => {
    // CANCELLED 无法直接变更为 COMPLETED 或逆向转为 TENTATIVE
    expect(() => transitionEventStatus('CANCELLED', 'COMPLETED')).toThrow(
      InvalidStateTransitionError
    );
    expect(() => transitionEventStatus('CANCELLED', 'TENTATIVE')).toThrow(
      InvalidStateTransitionError
    );
  });
});
