import {
  type HostPreviewContext,
  handleDelegatedClick,
  handleDelegatedDoubleClick,
  resolvePreviewConfig
} from './hostPreview';

export interface HostEventsContext {
  previewCtx: HostPreviewContext;
  signal: AbortSignal;
  getPan: () => { x: number; y: number };
  setPan: (x: number, y: number, applyDamping: boolean) => { x: number; y: number };
}

export function bindHostEvents(ctx: HostEventsContext): void {
  const { previewCtx, signal } = ctx;
  const { viewportEl, worldEl, teleportHost, previewMachine } = previewCtx;

  const attachDelegation = (root: HTMLElement) => {
    root.addEventListener('click', (e) => handleDelegatedClick(previewCtx, e), { signal });
  };

  attachDelegation(worldEl);
  if (teleportHost && teleportHost !== worldEl) {
    attachDelegation(teleportHost);
    teleportHost.addEventListener(
      'animationend',
      () => {
        previewMachine.notifyAnimationEnd();
      },
      { signal }
    );
  }

  worldEl.addEventListener('dblclick', (e) => handleDelegatedDoubleClick(previewCtx, e), { signal });

  // Hover & focus activation when configured
  worldEl.addEventListener(
    'mouseenter',
    (e) => {
      const target = e.target as HTMLElement | null;
      const sliceEl = target?.closest?.('.blocko-slice') as HTMLElement | null;
      if (!sliceEl) return;
      const cfg = resolvePreviewConfig(previewCtx.getActiveViewDef(), 'event');
      if (cfg.trigger === 'hover_and_focus') {
        const sliceId = sliceEl.getAttribute('data-slice-id');
        if (sliceId) {
          previewMachine.open({ level: 'event', targetId: sliceId });
        } else {
          sliceEl.setAttribute('data-preview-active', 'true');
        }
      }
    },
    { capture: true, signal }
  );

  worldEl.addEventListener(
    'mouseleave',
    (e) => {
      const target = e.target as HTMLElement | null;
      const sliceEl = target?.closest?.('.blocko-slice') as HTMLElement | null;
      if (!sliceEl) return;
      const cfg = resolvePreviewConfig(previewCtx.getActiveViewDef(), 'event');
      if (cfg.trigger === 'hover_and_focus') {
        previewMachine.retract();
        sliceEl.setAttribute('data-preview-active', 'false');
      }
    },
    { capture: true, signal }
  );

  worldEl.addEventListener(
    'focusin',
    (e) => {
      const target = e.target as HTMLElement | null;
      const sliceEl = target?.closest?.('.blocko-slice') as HTMLElement | null;
      if (!sliceEl) return;
      const cfg = resolvePreviewConfig(previewCtx.getActiveViewDef(), 'event');
      if (cfg.trigger === 'hover_and_focus') {
        const sliceId = sliceEl.getAttribute('data-slice-id');
        if (sliceId) {
          previewMachine.open({ level: 'event', targetId: sliceId });
        }
      }
    },
    { signal }
  );

  viewportEl.addEventListener(
    'keydown',
    (e: Event) => {
      const ke = e as KeyboardEvent;
      if (ke.key === 'Escape') {
        previewCtx.closePreview();
      }
    },
    { signal }
  );

  // Viewport pan runtime (CANVAS_ENGINE_SPEC.md §2.4)
  let isDraggingPan = false;
  let panStartPointer = { x: 0, y: 0 };
  let panStartOffset = { x: 0, y: 0 };

  viewportEl.addEventListener(
    'pointerdown',
    (e: Event) => {
      const pe = e as PointerEvent;
      const viewDef = previewCtx.getActiveViewDef();
      if (viewDef?.viewport?.pannable === false) return;
      const target = pe.target as HTMLElement | null;
      if (target?.closest?.('.blocko-slice, .blocko-global-preview-host, button, input')) {
        return;
      }
      isDraggingPan = true;
      panStartPointer = { x: pe.clientX ?? 0, y: pe.clientY ?? 0 };
      panStartOffset = ctx.getPan();
    },
    { signal }
  );

  viewportEl.addEventListener(
    'pointermove',
    (e: Event) => {
      if (!isDraggingPan) return;
      const pe = e as PointerEvent;
      const dx = (pe.clientX ?? 0) - panStartPointer.x;
      const dy = (pe.clientY ?? 0) - panStartPointer.y;
      ctx.setPan(panStartOffset.x + dx, panStartOffset.y + dy, true);
    },
    { signal }
  );

  const endPan = () => {
    if (!isDraggingPan) return;
    isDraggingPan = false;
    const current = ctx.getPan();
    ctx.setPan(current.x, current.y, false);
  };

  viewportEl.addEventListener('pointerup', endPan, { signal });
  viewportEl.addEventListener('pointercancel', endPan, { signal });
}
