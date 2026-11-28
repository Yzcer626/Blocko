import type {
  BoundingBox,
  Dispatcher,
  EventSlice,
  PreviewStateMachineOptions,
  PreviewTarget,
  SkinManifest,
  ViewId
} from '@blocko/core';
import type { CanvasHistoryManager } from '../historyManager';

export interface CanvasMountOptions {
  container: HTMLElement;
  dispatcher: Dispatcher;
  enableTeleport?: boolean;
  manifest?: SkinManifest;
  viewId?: ViewId;
  onNavigateView?: (targetView: ViewId, context?: { dateKey?: string; monthId?: string }) => void;
  onPreviewRender?: (target: PreviewTarget) => HTMLElement | null;
  onOpenEdit?: (slice: EventSlice) => void;
  previewMachineOptions?: PreviewStateMachineOptions;
  freeBoardOptions?: {
    snapThresholdPx?: number;
    historyManager?: CanvasHistoryManager;
  };
}

export interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RenderSliceOptions {
  showToggle?: boolean;
  showPreview?: boolean;
  anchorPlacement?: string;
  anchorRect?: AnchorRect;
  handlers?: EventPreviewHandlers;
}

export interface RenderSlotOptions {
  tense?: 'past' | 'now' | 'future';
  nowTimestamp?: number;
  dayPreview?: DayPreviewContext;
  dayPreviewHandlers?: DayPreviewHandlers;
  sliceOptions?: RenderSliceOptions;
}

export interface FreeBoardItem {
  id: string;
  box: BoundingBox;
  zIndex?: number;
  element?: HTMLElement;
}

/**
 * Context for rendering Day & Day-Agenda Preview adhering to SKIN_PROTOCOL_SPEC.md v4.7
 */
export interface DayPreviewContext {
  slotId: string;
  dateKey: string;
  lunarText?: string | undefined;
  ganZhiYear?: string | undefined;
  shengXiao?: string | undefined;
  solarTerm?: string | undefined;
  holidayText?: string | undefined;
  isWorkAdjust?: boolean | undefined;
  events: EventSlice[];
}

/**
 * Context for rendering Month Agenda Preview in Year View adhering to SKIN_PROTOCOL_SPEC.md v4.7
 */
export interface MonthPreviewContext {
  monthId: string; // e.g., "2026-09"
  year: number;
  month: number;
  totalEvents: number;
  completedEvents?: number | undefined;
  events: EventSlice[];
}

export interface DayPreviewHandlers {
  onClose?: () => void;
  onOpenEdit?: (slice: EventSlice) => void;
  onToggleStatus?: (slice: EventSlice) => void;
}

export interface MonthPreviewHandlers {
  onClose?: () => void;
  onOpenEdit?: (slice: EventSlice) => void;
}

export interface EventPreviewHandlers {
  onClose?: () => void;
  onOpenEdit?: (slice: EventSlice) => void;
  onToggleStatus?: (slice: EventSlice) => void;
  onPostpone?: (slice: EventSlice, minutes: number) => void;
  onDelete?: (slice: EventSlice) => void;
}
