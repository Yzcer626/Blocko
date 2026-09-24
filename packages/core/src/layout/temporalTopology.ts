/**
 * Slice & Slot Data Contracts
 * Defined in SKIN_PROTOCOL_SPEC.md (v4.6) & CANVAS_ENGINE_SPEC.md (v2.0)
 */

export interface TemporalEntity {
  id: string;
  title: string;
  excerpt?: string | undefined;
  start_at: number; // UTC millisecond timestamp
  end_at: number;   // UTC millisecond timestamp
  is_all_day?: boolean | undefined;
  type?: ('event' | 'task') | undefined;
  status: 'pending' | 'completed' | 'cancelled';
  color?: string | undefined;
  priority?: (0 | 1 | 2 | 3) | undefined; // 0 none, 1 low, 2 medium, 3 urgent
  tags?: string[] | undefined;
  metadata?: Record<string, unknown> | undefined;
}

export interface EventSlice {
  slice_id: string;
  entity: Readonly<TemporalEntity>;
  phase: 'single' | 'start' | 'middle' | 'end';
  is_main: boolean;
  progress: string; // e.g. "1/3"
  geometry: {
    start_ratio: number;    // 0.0 ~ 1.0
    duration_ratio: number; // 0.0 ~ 1.0
    time_text: string;
    lane_index: number;
    lane_total: number;
  };
  tense: 'past' | 'now' | 'future';
}

export interface SlotSummary {
  total: number;
  pending: number;
  has_urgent: boolean;
  is_today: boolean;
  count_load: number; // 0.0 ~ 1.0
  time_load: number;  // 0.0 ~ 1.0
}

export interface SlotContext {
  slot_id: string; // e.g. "2026-10-02"
  start_time: number;
  end_time: number;
  events: EventSlice[];
  summary: SlotSummary;
}

export type SlotAction =
  | { type: 'TOGGLE'; id: string }
  | { type: 'DELETE'; id: string }
  | { type: 'POSTPONE'; id: string; minutes: number }
  | { type: 'MOVE'; id: string; target_slot_time: number };

export type Dispatcher = (action: SlotAction) => void;

/**
 * Normalizes start and end timestamps into a day's 0.0 ~ 1.0 ratio
 */
export function calculateDayRatio(startAt: number, endAt: number, dayStart: number, dayEnd: number): {
  startRatio: number;
  durationRatio: number;
} {
  const dayDuration = Math.max(1, dayEnd - dayStart);
  const clampedStart = Math.max(dayStart, Math.min(startAt, dayEnd));
  const clampedEnd = Math.max(dayStart, Math.min(endAt, dayEnd));
  const startRatio = (clampedStart - dayStart) / dayDuration;
  const durationRatio = Math.max(0.04, (clampedEnd - clampedStart) / dayDuration);

  return {
    startRatio: Math.min(1.0, Math.max(0.0, Number(startRatio.toFixed(4)))),
    durationRatio: Math.min(1.0, Math.max(0.02, Number(durationRatio.toFixed(4))))
  };
}

/**
 * Builds standard EventSlice list for a given Slot and temporal entities
 */
export function buildSlotSlices(
  slotId: string,
  slotStart: number,
  slotEnd: number,
  entities: TemporalEntity[],
  nowTimestamp: number = Date.now()
): SlotContext {
  const overlappingEntities = entities.filter(e => {
    return e.start_at < slotEnd && e.end_at > slotStart;
  });

  // Calculate lanes for overlapping items
  const sorted = [...overlappingEntities].sort((a, b) => a.start_at - b.start_at);
  const lanes: number[] = []; // track lane end times

  const slices: EventSlice[] = [];
  let urgentCount = 0;
  let pendingCount = 0;
  let totalDurationMs = 0;

  for (const entity of sorted) {
    if (entity.priority && entity.priority >= 3) urgentCount++;
    if (entity.status === 'pending') pendingCount++;

    // Lane allocation
    let assignedLane = -1;
    for (let i = 0; i < lanes.length; i++) {
      if (lanes[i]! <= entity.start_at) {
        assignedLane = i;
        lanes[i] = entity.end_at;
        break;
      }
    }
    if (assignedLane === -1) {
      assignedLane = lanes.length;
      lanes.push(entity.end_at);
    }

    const { startRatio, durationRatio } = calculateDayRatio(entity.start_at, entity.end_at, slotStart, slotEnd);
    totalDurationMs += Math.min(slotEnd, entity.end_at) - Math.max(slotStart, entity.start_at);

    // Multi-day phase detection
    const isSingle = entity.start_at >= slotStart && entity.end_at <= slotEnd;
    let phase: EventSlice['phase'] = 'single';
    if (!isSingle) {
      if (entity.start_at >= slotStart && entity.start_at < slotEnd) {
        phase = 'start';
      } else if (entity.end_at > slotStart && entity.end_at <= slotEnd) {
        phase = 'end';
      } else {
        phase = 'middle';
      }
    }

    // Tense perception
    let tense: EventSlice['tense'] = 'now';
    if (entity.end_at < nowTimestamp) tense = 'past';
    else if (entity.start_at > nowTimestamp) tense = 'future';

    // Format time text e.g. "14:00 - 15:30"
    const sDate = new Date(Math.max(slotStart, entity.start_at));
    const eDate = new Date(Math.min(slotEnd, entity.end_at));
    const pad = (n: number) => String(n).padStart(2, '0');
    const timeText = entity.is_all_day
      ? '全天'
      : `${pad(sDate.getHours())}:${pad(sDate.getMinutes())} - ${pad(eDate.getHours())}:${pad(eDate.getMinutes())}`;

    slices.push({
      slice_id: `${entity.id}_${slotId}`,
      entity,
      phase,
      is_main: phase === 'single' || phase === 'start',
      progress: isSingle ? '1/1' : phase === 'start' ? '1/N' : 'N/N',
      geometry: {
        start_ratio: startRatio,
        duration_ratio: durationRatio,
        time_text: timeText,
        lane_index: assignedLane,
        lane_total: 1 // will patch below
      },
      tense
    });
  }

  const totalLanes = Math.max(1, lanes.length);
  for (const s of slices) {
    s.geometry.lane_total = totalLanes;
  }

  const slotDuration = Math.max(1, slotEnd - slotStart);
  const timeLoad = Math.min(1.0, Number((totalDurationMs / slotDuration).toFixed(3)));
  const countLoad = Math.min(1.0, Number((slices.length / 8).toFixed(3)));

  // Today check
  const now = new Date(nowTimestamp);
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  return {
    slot_id: slotId,
    start_time: slotStart,
    end_time: slotEnd,
    events: slices,
    summary: {
      total: slices.length,
      pending: pendingCount,
      has_urgent: urgentCount > 0,
      is_today: slotId === todayKey,
      count_load: countLoad,
      time_load: timeLoad
    }
  };
}
