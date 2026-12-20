import { z } from 'zod';

export const EventStatusSchema = z.enum([
  'TENTATIVE',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED'
]);

export type EventStatus = z.infer<typeof EventStatusSchema>;

export const ReminderSchema = z.object({
  minutes_before: z.number().int().min(0),
  sound: z.string().optional()
});

export type Reminder = z.infer<typeof ReminderSchema>;

export const CalendarEventSchema = z.object({
  id: z.string().uuid(),
  title: z
    .string()
    .trim()
    .min(1, '标题不能为空')
    .max(100, '标题不能超过100字符'),
  notes: z
    .string()
    .max(2000, '备注不能超过2000字符')
    .optional(),
  start_timestamp: z.number().int().positive(),
  end_timestamp: z.number().int().positive(),
  is_all_day: z.boolean().default(false),
  rrule: z.string().optional(),
  recurrence: z.object({
    excluded_starts: z.array(z.number().int().positive()).optional(),
    predecessor_id: z.string().uuid().optional(),
    parent_id: z.string().uuid().optional(),
    original_start: z.number().int().positive().optional()
  }).optional(),
  reminders: z.array(ReminderSchema).default([]),
  category_id: z.string().min(1),
  status: EventStatusSchema.default('CONFIRMED'),
  created_at: z.number().int().positive(),
  updated_at: z.number().int().positive(),
  is_deleted: z.union([z.literal(0), z.literal(1)]).default(0)
}).refine(data => data.end_timestamp >= data.start_timestamp, {
  message: '结束时间不能早于开始时间',
  path: ['end_timestamp']
});

export type CalendarEvent = z.infer<typeof CalendarEventSchema>;

export class InvalidStateTransitionError extends Error {
  constructor(from: EventStatus, to: EventStatus) {
    super(`非法状态流转: 不能从 ${from} 变更至 ${to}`);
    this.name = 'InvalidStateTransitionError';
  }
}

const ALLOWED_TRANSITIONS: Record<EventStatus, EventStatus[]> = {
  TENTATIVE: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['COMPLETED', 'CANCELLED', 'TENTATIVE'],
  COMPLETED: ['CONFIRMED'],
  CANCELLED: [] // 已取消状态不能直接变更
};

export function transitionEventStatus(
  currentStatus: EventStatus,
  targetStatus: EventStatus
): EventStatus {
  if (currentStatus === targetStatus) {
    return targetStatus;
  }
  const allowed = ALLOWED_TRANSITIONS[currentStatus];
  if (!allowed || !allowed.includes(targetStatus)) {
    throw new InvalidStateTransitionError(currentStatus, targetStatus);
  }
  return targetStatus;
}

/**
 * Generate a RFC 4122 version 4 compliant UUID
 */
export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback for non-secure / older environments
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

