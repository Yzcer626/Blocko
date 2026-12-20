import { CalendarEvent } from '@blocko/core';

export interface MobileModalController {
  openForDate: (dateKey: string, initialMinute?: number) => void;
  openForEdit: (evt: CalendarEvent, onClose?: (saved?: CalendarEvent) => void) => void;
  openForDraft: (draft: CalendarEvent, onClose?: (saved?: CalendarEvent) => void, manual?: boolean) => void;
  close: (force?: boolean) => boolean;
  isOpen: () => boolean;
}

export interface PickerOption {
  label: string;
  value: string;
}

export const REMINDER_OPTIONS: PickerOption[] = [
  { label: '不提醒', value: '-1' },
  { label: '正点', value: '0' },
  { label: '提前 5 分钟', value: '5' },
  { label: '提前 15 分钟', value: '15' },
  { label: '提前 30 分钟', value: '30' },
  { label: '提前 1 小时', value: '60' },
  { label: '提前 1 天', value: '1440' }
];

export const RRULE_OPTIONS: PickerOption[] = [
  { label: '不重复', value: '' },
  { label: '每天重复', value: 'RRULE:FREQ=DAILY;INTERVAL=1' },
  { label: '工作日 (周一至周五)', value: 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' },
  { label: '每周重复', value: 'RRULE:FREQ=WEEKLY;INTERVAL=1' },
  { label: '每月重复', value: 'RRULE:FREQ=MONTHLY;INTERVAL=1' },
  { label: '每年重复', value: 'RRULE:FREQ=YEARLY;INTERVAL=1' }
];
