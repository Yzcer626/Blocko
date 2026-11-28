import {
  PreviewStateMachine,
  TOPOLOGY_MODES,
  clampPanBounds
} from '@blocko/core';
import type {
  BoundingBox,
  Dispatcher,
  EventSlice,
  MonthClusterContext,
  PanBounds,
  PreviewStateSnapshot,
  PreviewTarget,
  SkinManifest,
  SkinViewDefinition,
  SlotContext,
  TopologyMode,
  ViewId
} from '@blocko/core';
import { CanvasHistoryManager } from '../historyManager';
import {
  type HostLayoutContext,
  mountFreeBoardItemsInWorld,
  mountMonthClustersInWorld,
  mountSlotsInWorld,
  moveFreeBoardItemInWorld
} from './hostLayout';
import {
  type HostPreviewContext,
  computeAnchorGeometry,
  handleDelegatedClick,
  handleDelegatedDoubleClick,
  injectAnchorProperties,
  resolvePreviewConfig,
  syncPreviewStateToDOM
} from './hostPreview';
import type { CanvasMountOptions, FreeBoardItem } from './types';

/**
 * Canvas Topology Host & Dispatcher Bridge adhering to CANVAS_ENGINE_SPEC.md v2.0 & SKIN_PROTOCOL_SPEC.md v4.7
 */
export class CanvasTopologyHost {
  private container: HTMLElement;
  private viewportEl: HTMLElement;
  private worldEl: HTMLElement;
  private dispatcher: Dispatcher;
  private teleportHost: HTMLElement | null = null;
  private ownsViewport = false;
  private ownsTeleportHost = false;
  private manifest: SkinManifest | null = null;
  private viewId: ViewId = 'month';
  private topologyType: TopologyMode = 'linear_grid';
  private previewMachine: PreviewStateMachine;
  private unsubPreview: () => void;
  private abortController: AbortController;
  private historyManager: CanvasHistoryManager;
  private snapThresholdPx: number;
  private freeBoardItems: Map<string, FreeBoardItem> = new Map();
  private slotPool: Map<string, HTMLElement> = new Map();
  private sliceDataMap: Map<string, EventSlice> = new Map();
  private slotDataMap: Map<string, SlotContext> = new Map();
  private monthClusterMap: Map<string, MonthClusterContext> = new Map();
  private customPreviewProvider: ((target: PreviewTarget) => HTMLElement | null) | undefined;
  private onNavigateView: ((targetView: ViewId, context?: { dateKey?: string; monthId?: string }) => void) | undefined;
  private onOpenEdit: ((slice: EventSlice) => void) | undefined;
  private forceTeleportOnce = false;

  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private isDraggingPan = false;
  private panStartPointer = { x: 0, y: 0 };
  private panStartOffset = { x: 0, y: 0 };
  private disposed = false;

  constructor(options: CanvasMountOptions) {
    this.container = options.container;
    this.dispatcher = options.dispatcher;
    this.manifest = options.manifest ?? null;
    this.viewId = options.viewId ?? (options.manifest?.navigation?.default_view as ViewId | undefined) ?? 'month';
    this.onNavigateView = options.onNavigateView;
    this.onOpenEdit = options.onOpenEdit;
    this.customPreviewProvider = options.onPreviewRender;
    this.snapThresholdPx = options.freeBoardOptions?.snapThresholdPx ?? 8;
    this.historyManager = options.freeBoardOptions?.historyManager ?? new CanvasHistoryManager(30);
    this.abortController = new AbortController();
    this.previewMachine = new PreviewStateMachine(options.previewMachineOptions);

    // Initialize viewport + world structure
    const hasViewportClass =
      typeof this.container.className === 'string' &&
      this.container.className.split(/\s+/).includes('blocko-canvas-viewport');

    if (hasViewportClass) {
      this.viewportEl = this.container;
      this.ownsViewport = false;
    } else {
      const vp = document.createElement('div');
      vp.className = 'blocko-canvas-viewport';
      this.container.appendChild(vp);
      this.viewportEl = vp;
      this.ownsViewport = true;
    }

    const existingWorld =
      typeof this.viewportEl.querySelector === 'function'
        ? (this.viewportEl.querySelector('.blocko-canvas-world') as HTMLElement | null)
        : null;
    if (existingWorld) {
      this.worldEl = existingWorld;
    } else {
      const world = document.createElement('div');
      world.className = 'blocko-canvas-world';
      this.viewportEl.appendChild(world);
      this.worldEl = world;
    }

    if (options.enableTeleport !== false) {
      this.ensureTeleportHost();
    }

    this.applyManifestToViewport();

    this.unsubPreview = this.previewMachine.subscribe((snap) => {
      syncPreviewStateToDOM(this.createPreviewContext(), snap);
    });

    this.bindEvents();
  }

  getViewport(): HTMLElement {
    return this.viewportEl;
  }

  getWorld(): HTMLElement {
    return this.worldEl;
  }

  getTeleportHost(): HTMLElement | null {
    return this.teleportHost;
  }

  getTopologyType(): TopologyMode {
    return this.topologyType;
  }

  getHistoryManager(): CanvasHistoryManager {
    return this.historyManager;
  }

  getPreviewSnapshot(): PreviewStateSnapshot {
    return this.previewMachine.getSnapshot();
  }

  setManifest(manifest: SkinManifest, viewId?: ViewId): void {
    this.manifest = manifest;
    if (viewId) {
      this.viewId = viewId;
    } else if (manifest.navigation?.default_view) {
      this.viewId = manifest.navigation.default_view;
    }
    this.applyManifestToViewport();
  }

  setView(viewId: ViewId): void {
    this.viewId = viewId;
    this.closePreview(true);
    this.applyManifestToViewport();
  }

  private getActiveViewDef(): SkinViewDefinition | undefined {
    return this.manifest?.views?.[this.viewId];
  }

  private createPreviewContext(): HostPreviewContext {
    return {
      viewportEl: this.viewportEl,
      worldEl: this.worldEl,
      teleportHost: this.teleportHost,
      dispatcher: this.dispatcher,
      previewMachine: this.previewMachine,
      sliceDataMap: this.sliceDataMap,
      slotDataMap: this.slotDataMap,
      monthClusterMap: this.monthClusterMap,
      getActiveViewDef: () => this.getActiveViewDef(),
      getCustomPreviewProvider: () => this.customPreviewProvider,
      getOnOpenEdit: () => this.onOpenEdit,
      getOnNavigateView: () => this.onNavigateView,
      getForceTeleportOnce: () => this.forceTeleportOnce,
      clearForceTeleportOnce: () => {
        this.forceTeleportOnce = false;
      },
      closePreview: (immediate?: boolean) => this.closePreview(immediate)
    };
  }

  private createLayoutContext(): HostLayoutContext {
    return {
      worldEl: this.worldEl,
      viewId: this.viewId,
      topologyType: this.topologyType,
      viewDef: this.getActiveViewDef(),
      snapThresholdPx: this.snapThresholdPx,
      historyManager: this.historyManager,
      freeBoardItems: this.freeBoardItems,
      slotPool: this.slotPool,
      sliceDataMap: this.sliceDataMap,
      slotDataMap: this.slotDataMap,
      monthClusterMap: this.monthClusterMap
    };
  }

  private applyManifestToViewport(): void {
    const viewDef = this.getActiveViewDef();
    const rawTopology = viewDef?.topology?.type ?? 'linear_grid';

    if (!(TOPOLOGY_MODES as readonly string[]).includes(rawTopology)) {
      throw new Error(
        `[Topology] 非法画布拓扑模式 "${String(rawTopology)}"，仅支持: ${TOPOLOGY_MODES.join(', ')}`
      );
    }

    this.topologyType = rawTopology;
    const pannable = viewDef?.viewport?.pannable ?? true;

    this.viewportEl.setAttribute('data-skin-id', this.manifest?.id ?? 'default-light');
    this.viewportEl.setAttribute('data-view-id', this.viewId);
    this.viewportEl.setAttribute('data-topology-type', this.topologyType);
    this.viewportEl.setAttribute('data-pannable', String(pannable));
    this.applyViewportTransform();
  }

  private applyViewportTransform(): void {
    this.viewportEl.style.setProperty('--canvas-zoom', String(this.zoom));
    this.viewportEl.style.setProperty('--canvas-pan-x', `${this.panX}px`);
    this.viewportEl.style.setProperty('--canvas-pan-y', `${this.panY}px`);
  }

  private ensureTeleportHost(): void {
    // Scope teleport host strictly per viewport instance so multiple hosts never collide
    const existing =
      typeof this.viewportEl.querySelector === 'function'
        ? (this.viewportEl.querySelector('.blocko-global-preview-host') as HTMLElement | null)
        : null;

    if (existing) {
      this.teleportHost = existing;
      this.ownsTeleportHost = false;
    } else {
      const host = document.createElement('div');
      host.className = 'blocko-global-preview-host';
      host.setAttribute('aria-live', 'polite');
      host.setAttribute('data-preview-active', 'false');
      host.setAttribute('data-preview-state', 'closed');
      this.viewportEl.appendChild(host);
      this.teleportHost = host;
      this.ownsTeleportHost = true;
    }
  }

  private getPanBounds(): 'unlimited' | PanBounds {
    return this.getActiveViewDef()?.viewport?.pan_bounds ?? 'unlimited';
  }

  panBy(dx: number, dy: number, isPointerUp: boolean = false): { x: number; y: number } {
    const viewDef = this.getActiveViewDef();
    if (viewDef?.viewport?.pannable === false) {
      return { x: this.panX, y: this.panY };
    }
    const clamped = clampPanBounds(this.panX + dx, this.panY + dy, this.getPanBounds(), !isPointerUp);
    this.panX = clamped.x;
    this.panY = clamped.y;
    this.applyViewportTransform();
    return { x: this.panX, y: this.panY };
  }

  setPan(x: number, y: number, applyDamping: boolean = false): { x: number; y: number } {
    const clamped = clampPanBounds(x, y, this.getPanBounds(), applyDamping);
    this.panX = clamped.x;
    this.panY = clamped.y;
    this.applyViewportTransform();
    return { x: this.panX, y: this.panY };
  }

  setZoom(zoom: number): number {
    const viewDef = this.getActiveViewDef();
    if (viewDef?.viewport?.zoomable === false) {
      return this.zoom;
    }
    const range = viewDef?.viewport?.zoom_range;
    let next = Number.isFinite(zoom) ? zoom : 1;
    if (range) {
      next = Math.max(range[0], Math.min(range[1], next));
    } else {
      next = Math.max(0.25, Math.min(4, next));
    }
    this.zoom = next;
    this.applyViewportTransform();
    return this.zoom;
  }

  openPreview(target: PreviewTarget, anchorEl?: HTMLElement | null, customNode?: HTMLElement | null): void {
    if (this.disposed) return;
    if (customNode && this.teleportHost) {
      const prevProvider = this.customPreviewProvider;
      this.customPreviewProvider = () => customNode;
      this.forceTeleportOnce = true;
      this.previewMachine.open(target);
      this.customPreviewProvider = prevProvider;
    } else {
      this.previewMachine.open(target);
    }

    if (anchorEl) {
      const config = resolvePreviewConfig(this.getActiveViewDef(), target.level);
      const { rect, placement } = computeAnchorGeometry(this.viewportEl, anchorEl, config);
      injectAnchorProperties(anchorEl, rect, placement, config.anchor_mode);
      if (this.teleportHost) {
        injectAnchorProperties(this.teleportHost, rect, placement, config.anchor_mode);
      }
    }

    if (target.level === 'event') {
      this.dispatcher({ type: 'PREVIEW_EVENT', slice_id: target.targetId });
    } else if (target.level === 'day') {
      this.dispatcher({ type: 'PREVIEW_DAY', slot_id: target.targetId });
    } else {
      this.dispatcher({ type: 'PREVIEW_MONTH', month_id: target.targetId });
    }
  }

  closePreview(immediate: boolean = false): void {
    if (this.disposed) return;
    if (immediate) {
      this.previewMachine.retract();
      this.previewMachine.notifyAnimationEnd();
    } else {
      this.previewMachine.retract();
    }
    this.dispatcher({ type: 'CLOSE_PREVIEW' });
  }

  notifyPreviewAnimationEnd(): void {
    this.previewMachine.notifyAnimationEnd();
  }

  private bindEvents(): void {
    const { signal } = this.abortController;
    const previewCtx = this.createPreviewContext();

    const attachDelegation = (root: HTMLElement) => {
      root.addEventListener('click', (e) => handleDelegatedClick(previewCtx, e), { signal });
    };

    attachDelegation(this.worldEl);
    if (this.teleportHost && this.teleportHost !== this.worldEl) {
      attachDelegation(this.teleportHost);
      this.teleportHost.addEventListener(
        'animationend',
        () => {
          this.previewMachine.notifyAnimationEnd();
        },
        { signal }
      );
    }

    this.worldEl.addEventListener('dblclick', (e) => handleDelegatedDoubleClick(previewCtx, e), { signal });

    // Hover & focus activation when configured
    this.worldEl.addEventListener(
      'mouseenter',
      (e) => {
        const target = e.target as HTMLElement | null;
        const sliceEl = target?.closest?.('.blocko-slice') as HTMLElement | null;
        if (!sliceEl) return;
        const cfg = resolvePreviewConfig(this.getActiveViewDef(), 'event');
        if (cfg.trigger === 'hover_and_focus') {
          const sliceId = sliceEl.getAttribute('data-slice-id');
          if (sliceId) {
            this.previewMachine.open({ level: 'event', targetId: sliceId });
          } else {
            sliceEl.setAttribute('data-preview-active', 'true');
          }
        }
      },
      { capture: true, signal }
    );

    this.worldEl.addEventListener(
      'mouseleave',
      (e) => {
        const target = e.target as HTMLElement | null;
        const sliceEl = target?.closest?.('.blocko-slice') as HTMLElement | null;
        if (!sliceEl) return;
        const cfg = resolvePreviewConfig(this.getActiveViewDef(), 'event');
        if (cfg.trigger === 'hover_and_focus') {
          this.previewMachine.retract();
          sliceEl.setAttribute('data-preview-active', 'false');
        }
      },
      { capture: true, signal }
    );

    this.worldEl.addEventListener(
      'focusin',
      (e) => {
        const target = e.target as HTMLElement | null;
        const sliceEl = target?.closest?.('.blocko-slice') as HTMLElement | null;
        if (!sliceEl) return;
        const cfg = resolvePreviewConfig(this.getActiveViewDef(), 'event');
        if (cfg.trigger === 'hover_and_focus') {
          const sliceId = sliceEl.getAttribute('data-slice-id');
          if (sliceId) {
            this.previewMachine.open({ level: 'event', targetId: sliceId });
          }
        }
      },
      { signal }
    );

    this.viewportEl.addEventListener(
      'keydown',
      (e: Event) => {
        const ke = e as KeyboardEvent;
        if (ke.key === 'Escape') {
          this.closePreview();
        }
      },
      { signal }
    );

    // Viewport pan runtime (CANVAS_ENGINE_SPEC.md §2.4)
    this.viewportEl.addEventListener(
      'pointerdown',
      (e: Event) => {
        const pe = e as PointerEvent;
        const viewDef = this.getActiveViewDef();
        if (viewDef?.viewport?.pannable === false) return;
        const target = pe.target as HTMLElement | null;
        if (target?.closest?.('.blocko-slice, .blocko-global-preview-host, button, input')) {
          return;
        }
        this.isDraggingPan = true;
        this.panStartPointer = { x: pe.clientX ?? 0, y: pe.clientY ?? 0 };
        this.panStartOffset = { x: this.panX, y: this.panY };
      },
      { signal }
    );

    this.viewportEl.addEventListener(
      'pointermove',
      (e: Event) => {
        if (!this.isDraggingPan) return;
        const pe = e as PointerEvent;
        const dx = (pe.clientX ?? 0) - this.panStartPointer.x;
        const dy = (pe.clientY ?? 0) - this.panStartPointer.y;
        this.setPan(this.panStartOffset.x + dx, this.panStartOffset.y + dy, true);
      },
      { signal }
    );

    const endPan = () => {
      if (!this.isDraggingPan) return;
      this.isDraggingPan = false;
      this.setPan(this.panX, this.panY, false);
    };

    this.viewportEl.addEventListener('pointerup', endPan, { signal });
    this.viewportEl.addEventListener('pointercancel', endPan, { signal });
  }

  /**
   * Mounts slots into the world container (or explicit targetContainer) with topology-specific layout and node pooling.
   */
  public mountSlots(slots: SlotContext[], targetContainer: HTMLElement = this.worldEl): void {
    mountSlotsInWorld(this.createLayoutContext(), slots, targetContainer);
  }

  /**
   * Mounts Year View Month Clusters into world container (supporting linear_grid & radial_ring)
   */
  public mountMonthClusters(
    clusters: MonthClusterContext[],
    targetContainer: HTMLElement = this.worldEl
  ): void {
    mountMonthClustersInWorld(this.createLayoutContext(), clusters, targetContainer);
  }

  /**
   * Mounts explicit free_board items with absolute (x, y, width, height, zIndex) coordinates
   */
  public mountFreeBoardItems(items: FreeBoardItem[], targetContainer: HTMLElement = this.worldEl): HTMLElement[] {
    return mountFreeBoardItemsInWorld(this.createLayoutContext(), items, targetContainer);
  }

  /**
   * Moves a free_board item using magnetic snap, AABB collision detection, and CanvasHistoryManager
   */
  public moveFreeBoardItem(
    id: string,
    targetX: number,
    targetY: number,
    options?: { allowOverlap?: boolean }
  ): BoundingBox | null {
    return moveFreeBoardItemInWorld(this.createLayoutContext(), id, targetX, targetY, options);
  }

  public destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.abortController.abort();
    this.unsubPreview();
    this.previewMachine.dispose();
    this.slotPool.clear();
    this.freeBoardItems.clear();
    this.sliceDataMap.clear();
    this.slotDataMap.clear();
    this.monthClusterMap.clear();

    if (this.ownsTeleportHost && this.teleportHost && typeof this.teleportHost.remove === 'function') {
      this.teleportHost.remove();
    }
    if (this.ownsViewport && typeof this.viewportEl.remove === 'function') {
      this.viewportEl.remove();
    }
    this.teleportHost = null;
  }
}
