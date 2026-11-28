/**
 * Slice, Slot & Month Cluster Data Contracts
 * Defined in SKIN_PROTOCOL_SPEC.md (v4.7) & CANVAS_ENGINE_SPEC.md (v2.0)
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

export interface MonthClusterContext {
  month_id: string; // e.g. "2026-09"
  year: number;
  month: number;
  total_events: number;
  completed_events: number;
  completion_rate: number; // 0.0 ~ 1.0
  events: EventSlice[];
}

export type SlotAction =
  | { type: 'TOGGLE'; id: string }
  | { type: 'DELETE'; id: string }
  | { type: 'POSTPONE'; id: string; minutes: number }
  | { type: 'MOVE'; id: string; target_slot_time: number }
  | { type: 'PREVIEW_EVENT'; slice_id: string }
  | { type: 'PREVIEW_DAY'; slot_id: string }
  | { type: 'PREVIEW_MONTH'; month_id: string }
  | { type: 'CLOSE_PREVIEW' };

export type Dispatcher = (action: SlotAction) => void;

const pad2 = (n: number): string => String(n).padStart(2, '0');

/**
 * Normalizes start and end timestamps into a day's 0.0 ~ 1.0 ratio
 * Guarantees startRatio + durationRatio <= 1.0
 */
export function calculateDayRatio(startAt: number, endAt: number, dayStart: number, dayEnd: number): {
  startRatio: number;
  durationRatio: number;
} {
  const dayDuration = Math.max(1, dayEnd - dayStart);
  const clampedStart = Math.max(dayStart, Math.min(startAt, dayEnd));
  const clampedEnd = Math.max(clampedStart, Math.min(endAt, dayEnd));

  const startRatio = Math.min(1.0, Math.max(0.0, Number(((clampedStart - dayStart) / dayDuration).toFixed(4))));
  const remainingRatio = Math.max(0.0, Number((1.0 - startRatio).toFixed(4)));
  const rawDuration = (clampedEnd - clampedStart) / dayDuration;
  const minVisibleDuration = Math.min(0.04, remainingRatio);
  const durationRatio = Math.min(
    remainingRatio,
    Math.max(minVisibleDuration, Number(rawDuration.toFixed(4)))
  );

  return {
    startRatio,
    durationRatio: Number(durationRatio.toFixed(4))
  };
}

function formatSlotTimePoint(timestamp: number, slotStart: number, slotEnd: number, isEnd: boolean): string {
  const slotDuration = slotEnd - slotStart;
  if (slotDuration > 0 && slotDuration <= 86_400_000) {
    const diffMinutes = Math.round((timestamp - slotStart) / 60_000);
    if (isEnd && diffMinutes >= 1440) {
      return '24:00';
    }
    const clampedMins = Math.max(0, Math.min(1439, diffMinutes));
    const hours = Math.floor(clampedMins / 60);
    const mins = clampedMins % 60;
    return `${pad2(hours)}:${pad2(mins)}`;
  }

  const d = new Date(timestamp);
  if (isEnd && timestamp === slotEnd && d.getUTCHours() === 0 && d.getUTCMinutes() === 0) {
    return '24:00';
  }
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

function computeMultiDayProgress(
  entity: TemporalEntity,
  slotStart: number,
  slotEnd: number
): { phase: EventSlice['phase']; progress: string } {
  const isSingle = entity.start_at >= slotStart && entity.end_at <= slotEnd;
  if (isSingle) {
    return { phase: 'single', progress: '1/1' };
  }

  let phase: EventSlice['phase'];
  if (entity.start_at >= slotStart && entity.start_at < slotEnd) {
    phase = 'start';
  } else if (entity.end_at > slotStart && entity.end_at <= slotEnd) {
    phase = 'end';
  } else {
    phase = 'middle';
  }

  const slotDuration = Math.max(1, slotEnd - slotStart);
  const slotsBefore = Math.max(0, Math.ceil((slotStart - entity.start_at) / slotDuration));
  const dayIndex = slotsBefore + 1;
  const remainingSlotsInclCurrent = Math.max(1, Math.ceil((entity.end_at - slotStart) / slotDuration));
  const totalDays = Math.max(dayIndex, slotsBefore + remainingSlotsInclCurrent);

  return {
    phase,
    progress: `${dayIndex}/${totalDays}`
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
    // Support zero-duration milestones inside [slotStart, slotEnd) as well as intervals
    if (e.start_at === e.end_at) {
      return e.start_at >= slotStart && e.start_at < slotEnd;
    }
    return e.start_at < slotEnd && e.end_at > slotStart;
  });

  const sorted = [...overlappingEntities].sort((a, b) => a.start_at - b.start_at || a.end_at - b.end_at);

  const slices: EventSlice[] = [];
  let urgentCount = 0;
  let pendingCount = 0;
  let totalDurationMs = 0;

  // Connected-component clustering for per-cluster lane_index & lane_total
  let clusterSlices: EventSlice[] = [];
  let clusterLanes: Array<{ end: number; isZeroPoint: boolean }> = [];
  let clusterEnd = -Infinity;
  let clusterHasZeroPointAtEnd = false;

  const flushCluster = () => {
    if (clusterSlices.length === 0) return;
    const totalLanes = Math.max(1, clusterLanes.length);
    for (const s of clusterSlices) {
      s.geometry.lane_total = totalLanes;
    }
    clusterSlices = [];
    clusterLanes = [];
    clusterEnd = -Infinity;
    clusterHasZeroPointAtEnd = false;
  };

  for (const entity of sorted) {
    if (entity.priority && entity.priority >= 3) urgentCount++;
    if (entity.status === 'pending') pendingCount++;

    const clampedStart = Math.max(slotStart, entity.start_at);
    const clampedEnd = Math.min(slotEnd, entity.end_at);
    const isZeroPoint = entity.start_at === entity.end_at;

    const belongsToCurrentCluster =
      clusterSlices.length === 0 ||
      clampedStart < clusterEnd ||
      (isZeroPoint && clusterHasZeroPointAtEnd && clampedStart === clusterEnd);

    if (!belongsToCurrentCluster) {
      flushCluster();
    }

    // Lane allocation within the current overlap cluster
    let assignedLane = -1;
    for (let i = 0; i < clusterLanes.length; i++) {
      const lane = clusterLanes[i]!;
      const canReuse = isZeroPoint && lane.isZeroPoint
        ? lane.end < clampedStart
        : lane.end <= clampedStart;
      if (canReuse) {
        assignedLane = i;
        clusterLanes[i] = { end: clampedEnd, isZeroPoint };
        break;
      }
    }
    if (assignedLane === -1) {
      assignedLane = clusterLanes.length;
      clusterLanes.push({ end: clampedEnd, isZeroPoint });
    }

    if (clampedEnd > clusterEnd) {
      clusterEnd = clampedEnd;
      clusterHasZeroPointAtEnd = isZeroPoint;
    } else if (clampedEnd === clusterEnd && isZeroPoint) {
      clusterHasZeroPointAtEnd = true;
    }

    const { startRatio, durationRatio } = calculateDayRatio(entity.start_at, entity.end_at, slotStart, slotEnd);
    totalDurationMs += Math.max(0, clampedEnd - clampedStart);

    const { phase, progress } = computeMultiDayProgress(entity, slotStart, slotEnd);

    // Tense perception
    let tense: EventSlice['tense'] = 'now';
    if (entity.end_at < nowTimestamp) tense = 'past';
    else if (entity.start_at > nowTimestamp) tense = 'future';

    const timeText = entity.is_all_day
      ? '全天'
      : `${formatSlotTimePoint(clampedStart, slotStart, slotEnd, false)} - ${formatSlotTimePoint(clampedEnd, slotStart, slotEnd, true)}`;

    const slice: EventSlice = {
      slice_id: `${entity.id}_${slotId}`,
      entity,
      phase,
      is_main: phase === 'single' || phase === 'start',
      progress,
      geometry: {
        start_ratio: startRatio,
        duration_ratio: durationRatio,
        time_text: timeText,
        lane_index: assignedLane,
        lane_total: 1
      },
      tense
    };

    slices.push(slice);
    clusterSlices.push(slice);
  }

  flushCluster();

  const slotDuration = Math.max(1, slotEnd - slotStart);
  const timeLoad = Math.min(1.0, Number((totalDurationMs / slotDuration).toFixed(3)));
  const countLoad = Math.min(1.0, Number((slices.length / 8).toFixed(3)));

  // UTC-consistent today check via slot time window (fallback to UTC date key if zero-width slot)
  const now = new Date(nowTimestamp);
  const utcTodayKey = `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}-${pad2(now.getUTCDate())}`;
  const isToday = slotEnd > slotStart
    ? nowTimestamp >= slotStart && nowTimestamp < slotEnd
    : slotId === utcTodayKey;

  return {
    slot_id: slotId,
    start_time: slotStart,
    end_time: slotEnd,
    events: slices,
    summary: {
      total: slices.length,
      pending: pendingCount,
      has_urgent: urgentCount > 0,
      is_today: isToday,
      count_load: countLoad,
      time_load: timeLoad
    }
  };
}

/**
 * Builds MonthClusterContext for Year View month_preview (SKIN_PROTOCOL_SPEC.md §3.4)
 */
export function buildMonthCluster(
  year: number,
  month: number,
  entities: TemporalEntity[],
  nowTimestamp: number = Date.now(),
  bounds?: { monthStart: number; monthEnd: number }
): MonthClusterContext {
  const monthId = `${year}-${pad2(month)}`;
  const monthStart = bounds?.monthStart ?? Date.UTC(year, month - 1, 1, 0, 0, 0, 0);
  const monthEnd = bounds?.monthEnd ?? Date.UTC(year, month, 1, 0, 0, 0, 0);

  const overlapping = entities
    .filter(e => (e.start_at === e.end_at ? e.start_at >= monthStart && e.start_at < monthEnd : e.start_at < monthEnd && e.end_at > monthStart))
    .sort((a, b) => a.start_at - b.start_at || a.end_at - b.end_at);

  const completedEvents = overlapping.filter(e => e.status === 'completed').length;
  const totalEvents = overlapping.length;
  const completionRate = totalEvents === 0 ? 0 : Number((completedEvents / totalEvents).toFixed(4));

  const slotCtx = buildSlotSlices(monthId, monthStart, monthEnd, overlapping, nowTimestamp);
  const events: EventSlice[] = slotCtx.events.map((slice, idx) => {
    const e = slice.entity;
    const sDate = new Date(Math.max(monthStart, e.start_at));
    const eDate = new Date(Math.min(monthEnd, e.end_at));
    const timeText = e.is_all_day
      ? `${sDate.getUTCMonth() + 1}/${sDate.getUTCDate()} 全天`
      : `${pad2(sDate.getUTCHours())}:${pad2(sDate.getUTCMinutes())} - ${pad2(eDate.getUTCHours())}:${pad2(eDate.getUTCMinutes())}`;

    return {
      ...slice,
      slice_id: `${e.id}_${monthId}_${idx}`,
      geometry: {
        ...slice.geometry,
        time_text: timeText
      }
    };
  });

  return {
    month_id: monthId,
    year,
    month,
    total_events: totalEvents,
    completed_events: completedEvents,
    completion_rate: completionRate,
    events
  };
}
