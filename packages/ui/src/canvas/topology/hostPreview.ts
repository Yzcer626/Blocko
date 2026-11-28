import type {
  AnchorMode,
  Dispatcher,
  EventSlice,
  InteractivePreviewConfig,
  MonthClusterContext,
  PreviewLevel,
  PreviewStateMachine,
  PreviewStateSnapshot,
  PreviewTarget,
  SkinViewDefinition,
  SlotContext,
  ViewId
} from '@blocko/core';
import { renderDayPreviewDOM, renderEventPreviewDOM, renderMonthPreviewDOM } from './previews';
import { clearElementChildren } from './svgIcons';
import type { AnchorRect } from './types';

export interface HostPreviewContext {
  viewportEl: HTMLElement;
  worldEl: HTMLElement;
  teleportHost: HTMLElement | null;
  dispatcher: Dispatcher;
  previewMachine: PreviewStateMachine;
  sliceDataMap: Map<string, EventSlice>;
  slotDataMap: Map<string, SlotContext>;
  monthClusterMap: Map<string, MonthClusterContext>;
  getActiveViewDef: () => SkinViewDefinition | undefined;
  getCustomPreviewProvider: () => ((target: PreviewTarget) => HTMLElement | null) | undefined;
  getOnOpenEdit: () => ((slice: EventSlice) => void) | undefined;
  getOnNavigateView: () => ((targetView: ViewId, context?: { dateKey?: string; monthId?: string }) => void) | undefined;
  getForceTeleportOnce: () => boolean;
  clearForceTeleportOnce: () => void;
  closePreview: (immediate?: boolean) => void;
}

export function getDefaultPreviewConfig(level: PreviewLevel): InteractivePreviewConfig {
  if (level === 'day') {
    return {
      trigger: 'click',
      anchor_mode: 'drawer_side',
      teleport: true,
      toggle_on_reclick: true
    };
  }
  if (level === 'month') {
    return {
      trigger: 'click',
      anchor_mode: 'viewport_modal',
      teleport: true,
      toggle_on_reclick: true
    };
  }
  return {
    trigger: 'hover_and_focus',
    anchor_mode: 'slice_relative',
    teleport: false,
    toggle_on_reclick: true
  };
}

export function resolvePreviewConfig(
  viewDef: SkinViewDefinition | undefined,
  level: PreviewLevel
): InteractivePreviewConfig {
  const viewPreview = viewDef?.preview;
  const base = getDefaultPreviewConfig(level);
  const specific =
    level === 'event'
      ? viewPreview?.event_preview
      : level === 'day'
        ? viewPreview?.day_preview
        : viewPreview?.month_preview;
  const fallback = level === 'event' ? viewPreview?.interactive_preview : undefined;
  return {
    ...base,
    ...(fallback ?? {}),
    ...(specific ?? {})
  };
}

export function computeAnchorGeometry(
  viewportEl: HTMLElement,
  anchorEl: HTMLElement | null,
  config: InteractivePreviewConfig
): { rect: AnchorRect; placement: string } {
  const offset = config.offset ?? [0, 0];
  if (!anchorEl || typeof anchorEl.getBoundingClientRect !== 'function') {
    return {
      rect: { x: offset[0], y: offset[1], width: 0, height: 0 },
      placement: 'bottom-right'
    };
  }

  const box = anchorEl.getBoundingClientRect();
  const vpBox =
    typeof viewportEl.getBoundingClientRect === 'function'
      ? viewportEl.getBoundingClientRect()
      : { left: 0, top: 0, width: 1280, height: 800, right: 1280, bottom: 800 };

  const relX = box.left - vpBox.left + offset[0];
  const relY = box.top - vpBox.top + offset[1];
  const vpW = vpBox.width || 1280;
  const vpH = vpBox.height || 800;

  const placeVertical = relY + box.height + 240 > vpH && relY > 240 ? 'top' : 'bottom';
  const placeHorizontal = relX + 300 > vpW && relX > 300 ? 'left' : 'right';
  const placement = `${placeVertical}-${placeHorizontal}`;

  return {
    rect: {
      x: Math.round(relX),
      y: Math.round(relY),
      width: Math.round(box.width),
      height: Math.round(box.height)
    },
    placement
  };
}

export function injectAnchorProperties(
  el: HTMLElement,
  rect: AnchorRect,
  placement: string,
  anchorMode: AnchorMode
): void {
  el.style.setProperty('--anchor-x', `${rect.x}px`);
  el.style.setProperty('--anchor-y', `${rect.y}px`);
  el.style.setProperty('--anchor-width', `${rect.width}px`);
  el.style.setProperty('--anchor-height', `${rect.height}px`);
  el.setAttribute('data-anchor-placement', placement);
  el.setAttribute('data-anchor-mode', anchorMode);
}

function findTargetElement(worldEl: HTMLElement, target: PreviewTarget): HTMLElement | null {
  const className =
    target.level === 'event'
      ? '.blocko-slice'
      : target.level === 'day'
        ? '.blocko-slot'
        : '.blocko-month-cluster';
  const attrName =
    target.level === 'event'
      ? 'data-slice-id'
      : target.level === 'day'
        ? 'data-slot-id'
        : 'data-month-id';

  if (typeof worldEl.querySelectorAll === 'function') {
    const nodes = worldEl.querySelectorAll(className);
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i] as HTMLElement;
      if (node.getAttribute(attrName) === target.targetId) {
        return node;
      }
    }
  }
  return null;
}

export function clearActiveTargetMarkers(worldEl: HTMLElement): void {
  if (typeof worldEl.querySelectorAll !== 'function') return;
  const attrs = ['data-preview-active', 'data-slot-preview-active', 'data-month-preview-active'];
  for (const attr of attrs) {
    worldEl.querySelectorAll(`[${attr}="true"]`).forEach((n) => {
      n.setAttribute(attr, 'false');
      n.setAttribute('data-preview-state', 'closed');
    });
  }
}

function buildFallbackPreviewNode(ctx: HostPreviewContext, target: PreviewTarget): HTMLElement | null {
  const customProvider = ctx.getCustomPreviewProvider();
  if (customProvider) {
    const custom = customProvider(target);
    if (custom) return custom;
  }

  const onOpenEdit = ctx.getOnOpenEdit();

  if (target.level === 'event') {
    const slice = ctx.sliceDataMap.get(target.targetId);
    if (!slice) return null;
    return renderEventPreviewDOM(slice, {
      onClose: () => ctx.closePreview(),
      ...(onOpenEdit !== undefined ? { onOpenEdit } : {}),
      onToggleStatus: (s) => ctx.dispatcher({ type: 'TOGGLE', id: s.entity.id }),
      onPostpone: (s, mins) => ctx.dispatcher({ type: 'POSTPONE', id: s.entity.id, minutes: mins }),
      onDelete: (s) => ctx.dispatcher({ type: 'DELETE', id: s.entity.id })
    });
  }

  if (target.level === 'day') {
    const slot = ctx.slotDataMap.get(target.targetId);
    if (!slot) return null;
    return renderDayPreviewDOM(
      {
        slotId: slot.slot_id,
        dateKey: slot.slot_id,
        events: slot.events
      },
      {
        onClose: () => ctx.closePreview(),
        ...(onOpenEdit !== undefined ? { onOpenEdit } : {}),
        onToggleStatus: (s) => ctx.dispatcher({ type: 'TOGGLE', id: s.entity.id })
      }
    );
  }

  const cluster = ctx.monthClusterMap.get(target.targetId);
  if (!cluster) return null;
  return renderMonthPreviewDOM(
    {
      monthId: cluster.month_id,
      year: cluster.year,
      month: cluster.month,
      totalEvents: cluster.total_events,
      completedEvents: cluster.completed_events,
      events: cluster.events
    },
    {
      onClose: () => ctx.closePreview(),
      ...(onOpenEdit !== undefined ? { onOpenEdit } : {})
    }
  );
}

export function syncPreviewStateToDOM(ctx: HostPreviewContext, snap: PreviewStateSnapshot): void {
  ctx.viewportEl.setAttribute('data-preview-state', snap.state);
  ctx.viewportEl.setAttribute('data-preview-active', String(snap.active));

  if (snap.state === 'closed' || !snap.target) {
    clearActiveTargetMarkers(ctx.worldEl);
    if (ctx.teleportHost) {
      ctx.teleportHost.setAttribute('data-preview-state', 'closed');
      ctx.teleportHost.setAttribute('data-preview-active', 'false');
      if (typeof ctx.teleportHost.removeAttribute === 'function') {
        ctx.teleportHost.removeAttribute('data-preview-level');
        ctx.teleportHost.removeAttribute('data-anchor-mode');
      }
      clearElementChildren(ctx.teleportHost);
    }
    return;
  }

  const config = resolvePreviewConfig(ctx.getActiveViewDef(), snap.target.level);
  const targetEl = findTargetElement(ctx.worldEl, snap.target);
  const { rect, placement } = computeAnchorGeometry(ctx.viewportEl, targetEl, config);

  if (targetEl) {
    const attrName =
      snap.target.level === 'day'
        ? 'data-slot-preview-active'
        : snap.target.level === 'month'
          ? 'data-month-preview-active'
          : 'data-preview-active';
    targetEl.setAttribute(attrName, String(snap.active));
    targetEl.setAttribute('data-preview-state', snap.state);
    injectAnchorProperties(targetEl, rect, placement, config.anchor_mode);
  }

  if (ctx.teleportHost) {
    ctx.teleportHost.setAttribute('data-preview-level', snap.target.level);
    ctx.teleportHost.setAttribute('data-preview-active', String(snap.active));
    ctx.teleportHost.setAttribute('data-preview-state', snap.state);
    injectAnchorProperties(ctx.teleportHost, rect, placement, config.anchor_mode);

    // Keep DOM alive during 'closing' so exit animation completes cleanly
    if (snap.state === 'opening' && (config.teleport || ctx.getForceTeleportOnce())) {
      ctx.clearForceTeleportOnce();
      const previewNode = buildFallbackPreviewNode(ctx, snap.target);
      if (previewNode) {
        previewNode.setAttribute('data-preview-state', snap.state);
        injectAnchorProperties(previewNode, rect, placement, config.anchor_mode);
        clearElementChildren(ctx.teleportHost);
        ctx.teleportHost.appendChild(previewNode);
      }
    } else if (snap.state === 'active' || snap.state === 'closing') {
      const child = ctx.teleportHost.firstChild as HTMLElement | null;
      if (child && typeof child.setAttribute === 'function') {
        child.setAttribute('data-preview-state', snap.state);
      }
    }
  }
}

export function handleDelegatedClick(ctx: HostPreviewContext, e: Event): void {
  const target = e.target as HTMLElement | null;
  if (!target || typeof target.closest !== 'function') return;

  // 1. Check semantic action buttons first (works in both worldEl and teleportHost)
  const actionBtn = target.closest('[data-action]') as HTMLElement | null;
  if (actionBtn) {
    const actionType = actionBtn.getAttribute('data-action');
    if (actionType === 'close-preview') {
      e.stopPropagation();
      ctx.closePreview();
      return;
    }

    const entityContainer =
      (actionBtn.closest('[data-entity-id]') as HTMLElement | null) ??
      (actionBtn.closest('.blocko-slice') as HTMLElement | null);
    const entityId = entityContainer?.getAttribute('data-entity-id');

    if (entityId) {
      if (actionType === 'toggle') {
        e.stopPropagation();
        ctx.dispatcher({ type: 'TOGGLE', id: entityId });
        return;
      }
      if (actionType === 'delete') {
        e.stopPropagation();
        ctx.dispatcher({ type: 'DELETE', id: entityId });
        return;
      }
      if (actionType === 'postpone') {
        e.stopPropagation();
        const minsRaw = Number(actionBtn.getAttribute('data-postpone-mins') ?? '15');
        const mins = Number.isFinite(minsRaw) && minsRaw > 0 ? minsRaw : 15;
        ctx.dispatcher({ type: 'POSTPONE', id: entityId, minutes: mins });
        return;
      }
      if (actionType === 'edit') {
        e.stopPropagation();
        const sliceId = entityContainer?.getAttribute('data-slice-id') ?? '';
        const slice = ctx.sliceDataMap.get(sliceId);
        const onOpenEdit = ctx.getOnOpenEdit();
        if (slice && onOpenEdit) {
          onOpenEdit(slice);
        }
        return;
      }
    }
  }

  // 2. Check click-triggered 3-level previews (event > day > month)
  const viewDef = ctx.getActiveViewDef();
  const sliceEl = target.closest('.blocko-slice') as HTMLElement | null;
  if (sliceEl) {
    const sliceId = sliceEl.getAttribute('data-slice-id');
    const cfg = resolvePreviewConfig(viewDef, 'event');
    if (sliceId && cfg.trigger === 'click') {
      e.stopPropagation();
      clearActiveTargetMarkers(ctx.worldEl);
      ctx.previewMachine.handleToggleClick({ level: 'event', targetId: sliceId }, cfg.toggle_on_reclick ?? true);
      ctx.dispatcher({ type: 'PREVIEW_EVENT', slice_id: sliceId });
    }
    return;
  }

  const slotEl = target.closest('.blocko-slot') as HTMLElement | null;
  if (slotEl) {
    const slotId = slotEl.getAttribute('data-slot-id');
    const cfg = resolvePreviewConfig(viewDef, 'day');
    if (slotId && cfg.trigger === 'click') {
      clearActiveTargetMarkers(ctx.worldEl);
      ctx.previewMachine.handleToggleClick({ level: 'day', targetId: slotId }, cfg.toggle_on_reclick ?? true);
      ctx.dispatcher({ type: 'PREVIEW_DAY', slot_id: slotId });
    }
    return;
  }

  const clusterEl = target.closest('.blocko-month-cluster') as HTMLElement | null;
  if (clusterEl) {
    const monthId = clusterEl.getAttribute('data-month-id');
    const cfg = resolvePreviewConfig(viewDef, 'month');
    if (monthId && cfg.trigger === 'click') {
      clearActiveTargetMarkers(ctx.worldEl);
      ctx.previewMachine.handleToggleClick({ level: 'month', targetId: monthId }, cfg.toggle_on_reclick ?? true);
      ctx.dispatcher({ type: 'PREVIEW_MONTH', month_id: monthId });
    }
  }
}

export function handleDelegatedDoubleClick(ctx: HostPreviewContext, e: Event): void {
  const target = e.target as HTMLElement | null;
  if (!target || typeof target.closest !== 'function') return;

  ctx.previewMachine.notifyDoubleClick();

  const jump = ctx.getActiveViewDef()?.navigation_jump;
  if (!jump || jump.enabled === false || jump.trigger !== 'dblclick') return;

  const onNavigateView = ctx.getOnNavigateView();

  const slotEl = target.closest('.blocko-slot') as HTMLElement | null;
  if (slotEl) {
    const dateKey = slotEl.getAttribute('data-slot-id') ?? undefined;
    ctx.closePreview(true);
    onNavigateView?.(jump.target_view, dateKey ? { dateKey } : undefined);
    return;
  }

  const clusterEl = target.closest('.blocko-month-cluster') as HTMLElement | null;
  if (clusterEl) {
    const monthId = clusterEl.getAttribute('data-month-id') ?? undefined;
    ctx.closePreview(true);
    onNavigateView?.(jump.target_view, monthId ? { monthId } : undefined);
  }
}
