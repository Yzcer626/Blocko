import {
  calculateFlowGridLayout,
  calculateMagneticSnap,
  checkAABBCollision
} from '@blocko/core';
import type {
  BoundingBox,
  EventSlice,
  MonthClusterContext,
  SkinViewDefinition,
  SlotContext,
  TopologyMode,
  ViewId
} from '@blocko/core';
import type { CanvasHistoryManager } from '../historyManager';
import { PolarGeometryEngine } from '../polarGeometry';
import { renderMonthClusterDOM, renderSlotDOM } from './primitives';
import { clearElementChildren } from './svgIcons';
import type { FreeBoardItem } from './types';

export interface HostLayoutContext {
  worldEl: HTMLElement;
  viewId: ViewId;
  topologyType: TopologyMode;
  viewDef: SkinViewDefinition | undefined;
  snapThresholdPx: number;
  historyManager: CanvasHistoryManager;
  freeBoardItems: Map<string, FreeBoardItem>;
  slotPool: Map<string, HTMLElement>;
  sliceDataMap: Map<string, EventSlice>;
  slotDataMap: Map<string, SlotContext>;
  monthClusterMap: Map<string, MonthClusterContext>;
}

export function applyFreeBoardBoxToElement(el: HTMLElement, box: BoundingBox, zIndex: number): void {
  el.style.position = 'absolute';
  el.style.left = `${box.x}px`;
  el.style.top = `${box.y}px`;
  el.style.width = `${box.width}px`;
  el.style.height = `${box.height}px`;
  el.style.zIndex = String(zIndex);
  el.style.setProperty('--anchor-x', `${box.x}px`);
  el.style.setProperty('--anchor-y', `${box.y}px`);
  el.style.setProperty('--anchor-width', `${box.width}px`);
  el.style.setProperty('--anchor-height', `${box.height}px`);
}

export function mountSlotsInWorld(
  ctx: HostLayoutContext,
  slots: SlotContext[],
  targetContainer: HTMLElement
): void {
  const radiusPx = ctx.viewDef?.topology?.radius_px ?? 220;
  const centerOffset = ctx.viewDef?.topology?.center_offset ?? [0, 0];
  const cx = radiusPx + centerOffset[0];
  const cy = radiusPx + centerOffset[1];

  // Linear grid dynamic row count (--month-rows) & flow grid placement
  let flowLayoutMap: Map<string, { column: number; row: number; colSpan: number }> | null = null;
  if (ctx.topologyType === 'linear_grid') {
    const rows = Math.max(1, Math.ceil(slots.length / 7));
    targetContainer.style.setProperty('--month-rows', String(rows));

    const flowLayout = calculateFlowGridLayout(
      slots.map(s => ({ id: s.slot_id, colSpan: 1 })),
      48
    );
    flowLayoutMap = new Map(flowLayout.map(item => [item.id, item]));
  }

  // Reuse pooled slot elements when mounting into worldEl
  const isDefaultWorld = targetContainer === ctx.worldEl;
  clearElementChildren(targetContainer);

  const nextIds = new Set<string>();
  const totalSlots = Math.max(1, slots.length);

  for (let idx = 0; idx < slots.length; idx++) {
    const slot = slots[idx]!;
    nextIds.add(slot.slot_id);
    ctx.slotDataMap.set(slot.slot_id, slot);
    for (const slice of slot.events) {
      ctx.sliceDataMap.set(slice.slice_id, slice);
    }

    // Reuse pooled wrapper or create fresh slot DOM
    const slotEl = renderSlotDOM(slot);
    if (isDefaultWorld) {
      ctx.slotPool.set(slot.slot_id, slotEl);
    }

    if (flowLayoutMap) {
      const placed = flowLayoutMap.get(slot.slot_id);
      if (placed) {
        slotEl.style.setProperty('--flow-col', String(placed.column));
        slotEl.style.setProperty('--flow-row', String(placed.row));
        slotEl.style.setProperty('--flow-col-span', String(placed.colSpan));
      }
    }

    if (ctx.topologyType === 'radial_ring') {
      const angle =
        ctx.viewId === 'week'
          ? PolarGeometryEngine.dayOfWeekToAngle(idx)
          : ctx.viewId === 'month'
            ? PolarGeometryEngine.monthDayToAngle(idx + 1, totalSlots)
            : (idx / totalSlots) * 360;

      const pt = PolarGeometryEngine.polarToCartesian(cx, cy, radiusPx, angle);
      slotEl.style.setProperty('--polar-angle', `${angle}deg`);
      slotEl.style.setProperty('--polar-radius', `${radiusPx}px`);
      slotEl.style.setProperty('--polar-x', `${Math.round(pt.x)}px`);
      slotEl.style.setProperty('--polar-y', `${Math.round(pt.y)}px`);
      slotEl.style.position = 'absolute';
      slotEl.style.left = `${Math.round(pt.x)}px`;
      slotEl.style.top = `${Math.round(pt.y)}px`;
      slotEl.style.transform = `translate(-50%, -50%) rotate(${angle}deg)`;

      // Radial lane offsets for slices inside radial_ring
      if (typeof slotEl.querySelectorAll === 'function') {
        const sliceNodes = slotEl.querySelectorAll('.blocko-slice');
        sliceNodes.forEach((sNode) => {
          const elNode = sNode as HTMLElement;
          const laneIdx = Number(elNode.style.getPropertyValue('--lane-index') || '0');
          elNode.style.setProperty('--polar-lane-radius', `${radiusPx + laneIdx * 24}px`);
        });
      }
    } else if (ctx.topologyType === 'free_board') {
      const existingItem = ctx.freeBoardItems.get(slot.slot_id);
      const col = idx % 7;
      const row = Math.floor(idx / 7);
      const box: BoundingBox = existingItem?.box ?? {
        x: col * 180 + 16,
        y: row * 140 + 16,
        width: 164,
        height: 124
      };
      ctx.freeBoardItems.set(slot.slot_id, {
        id: slot.slot_id,
        box,
        zIndex: existingItem?.zIndex ?? idx + 1,
        element: slotEl
      });
      applyFreeBoardBoxToElement(slotEl, box, existingItem?.zIndex ?? idx + 1);
    }

    targetContainer.appendChild(slotEl);
  }

  if (isDefaultWorld) {
    for (const pooledId of Array.from(ctx.slotPool.keys())) {
      if (!nextIds.has(pooledId)) {
        ctx.slotPool.delete(pooledId);
      }
    }
  }
}

export function mountMonthClustersInWorld(
  ctx: HostLayoutContext,
  clusters: MonthClusterContext[],
  targetContainer: HTMLElement
): void {
  const radiusPx = ctx.viewDef?.topology?.radius_px ?? 240;
  const centerOffset = ctx.viewDef?.topology?.center_offset ?? [0, 0];
  const cx = radiusPx + centerOffset[0];
  const cy = radiusPx + centerOffset[1];

  clearElementChildren(targetContainer);

  for (const cluster of clusters) {
    ctx.monthClusterMap.set(cluster.month_id, cluster);
    for (const slice of cluster.events) {
      ctx.sliceDataMap.set(slice.slice_id, slice);
    }
    const clusterEl = renderMonthClusterDOM(cluster);

    if (ctx.topologyType === 'radial_ring') {
      const angle = PolarGeometryEngine.monthToYearAngle(cluster.month);
      const pt = PolarGeometryEngine.polarToCartesian(cx, cy, radiusPx, angle);
      clusterEl.style.setProperty('--polar-angle', `${angle}deg`);
      clusterEl.style.setProperty('--polar-radius', `${radiusPx}px`);
      clusterEl.style.position = 'absolute';
      clusterEl.style.left = `${Math.round(pt.x)}px`;
      clusterEl.style.top = `${Math.round(pt.y)}px`;
      clusterEl.style.transform = 'translate(-50%, -50%)';
    }

    targetContainer.appendChild(clusterEl);
  }
}

export function mountFreeBoardItemsInWorld(
  ctx: HostLayoutContext,
  items: FreeBoardItem[],
  targetContainer: HTMLElement
): HTMLElement[] {
  ctx.freeBoardItems.clear();
  clearElementChildren(targetContainer);
  const mounted: HTMLElement[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const el = item.element ?? document.createElement('div');
    if (!el.className) {
      el.className = 'blocko-slot blocko-freeboard-item';
    }
    el.setAttribute('data-slot-id', item.id);
    const zIndex = item.zIndex ?? i + 1;
    applyFreeBoardBoxToElement(el, item.box, zIndex);
    ctx.freeBoardItems.set(item.id, { ...item, zIndex, element: el });
    targetContainer.appendChild(el);
    mounted.push(el);
  }
  return mounted;
}

export function moveFreeBoardItemInWorld(
  ctx: HostLayoutContext,
  id: string,
  targetX: number,
  targetY: number,
  options?: { allowOverlap?: boolean }
): BoundingBox | null {
  const item = ctx.freeBoardItems.get(id);
  if (!item) return null;

  const refs: BoundingBox[] = [];
  for (const [otherId, other] of ctx.freeBoardItems.entries()) {
    if (otherId !== id) refs.push(other.box);
  }

  const candidate: BoundingBox = {
    x: targetX,
    y: targetY,
    width: item.box.width,
    height: item.box.height
  };
  const snapped = calculateMagneticSnap(candidate, refs, ctx.snapThresholdPx);
  const nextBox: BoundingBox = {
    x: snapped.x,
    y: snapped.y,
    width: item.box.width,
    height: item.box.height
  };

  if (!options?.allowOverlap) {
    const collides = refs.some(ref => checkAABBCollision(nextBox, ref));
    if (collides) {
      return null;
    }
  }

  const prevBox = { ...item.box };
  item.box = nextBox;
  if (item.element) {
    applyFreeBoardBoxToElement(item.element, nextBox, item.zIndex ?? 1);
  }

  const now = Date.now();
  const buildSnapshot = (box: BoundingBox) => ({
    id,
    type: 'event_card' as const,
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    z_index: item.zIndex ?? 1,
    flow_col_span: 12,
    content: {},
    created_at: 0,
    updated_at: now,
    is_deleted: 0 as const
  });

  ctx.historyManager.push({
    type: 'MOVE',
    blockId: id,
    before: buildSnapshot(prevBox),
    after: buildSnapshot(nextBox),
    timestamp: now
  });

  return nextBox;
}
