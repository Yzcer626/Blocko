import type { SkinManifest } from '../models/skin';
import {
  SkinSecurityScanner,
  SkinSignatureVerifier,
  safeJsonParse
} from './sandbox';

export type SkinLifecycleState =
  | 'IDLE'
  | 'DOWNLOADING'
  | 'VERIFYING'
  | 'UNPACKING'
  | 'READY'
  | 'APPLIED'
  | 'ERROR_FALLBACK';

export interface SkinStateChangeCallback {
  (state: SkinLifecycleState, manifest?: SkinManifest, error?: Error): void;
}

export interface SkinPackageEntry {
  path: string;
  content: string | Uint8Array;
}

export interface SkinApplyPayload {
  manifest: SkinManifest;
  tokens: Record<string, string>;
  cssText: string;
  assets: Map<string, Uint8Array>;
}

export interface SkinApplyHandler {
  apply: (payload: SkinApplyPayload) => void | Promise<void>;
  rollback?: (defaultTokens: Record<string, string>) => void | Promise<void>;
}

export interface ApplySkinPackageOptions {
  verifyEntryHashes?: boolean;
}

export class SkinStateMachine {
  private currentState: SkinLifecycleState = 'IDLE';
  private currentManifest: SkinManifest | null = null;
  private currentPayload: SkinApplyPayload | null = null;
  private defaultTokens: Record<string, string>;
  private officialPublicKey: string;
  private listeners: Set<SkinStateChangeCallback> = new Set();
  private isTransitioning = false;
  private disposed = false;

  constructor(defaultTokens: Record<string, string>, officialPublicKey: string) {
    this.defaultTokens = { ...defaultTokens };
    this.officialPublicKey = officialPublicKey;
  }

  getState(): SkinLifecycleState {
    return this.currentState;
  }

  getCurrentManifest(): SkinManifest | null {
    return this.currentManifest;
  }

  getCurrentPayload(): SkinApplyPayload | null {
    return this.currentPayload;
  }

  onStateChange(callback: SkinStateChangeCallback): () => void {
    if (this.disposed) {
      return () => {};
    }
    this.listeners.add(callback);
    try {
      callback(this.currentState, this.currentManifest ?? undefined);
    } catch {
      // Isolate listener errors
    }
    return () => this.listeners.delete(callback);
  }

  private transition(
    state: SkinLifecycleState,
    manifestForEvent?: SkinManifest,
    error?: Error,
    commitManifest: boolean = false
  ): void {
    this.currentState = state;
    if (commitManifest) {
      this.currentManifest = manifestForEvent ?? null;
    }
    const emittedManifest = manifestForEvent ?? this.currentManifest ?? undefined;
    for (const listener of this.listeners) {
      try {
        listener(this.currentState, emittedManifest, error);
      } catch {
        // Isolate subscriber errors so state machine invariants hold
      }
    }
  }

  /**
   * Complete pipeline:
   * DOWNLOADING -> VERIFYING -> UNPACKING -> READY -> APPLIED
   * If any step fails, automatically triggers atomic rollback to default theme.
   */
  async applySkinPackage(
    entries: SkinPackageEntry[],
    applyHandler: SkinApplyHandler | ((payload: SkinApplyPayload) => void | Promise<void>),
    rollbackTokensCallback?: (defaultTokens: Record<string, string>) => void | Promise<void>,
    options?: ApplySkinPackageOptions
  ): Promise<void> {
    if (this.disposed) {
      throw new Error('[StateMachine] SkinStateMachine 已销毁，无法应用皮肤包');
    }
    if (this.isTransitioning) {
      throw new Error('[StateMachine] 皮肤包正在切换中，请勿并发调用');
    }

    const applyFn = typeof applyHandler === 'function' ? applyHandler : applyHandler.apply;
    const rollbackFn =
      typeof applyHandler === 'function'
        ? rollbackTokensCallback
        : (applyHandler.rollback ?? rollbackTokensCallback);

    this.isTransitioning = true;
    try {
      // 1. DOWNLOADING
      this.transition('DOWNLOADING');

      // 2. VERIFYING (Archive limits, Zip-Slip, Extension allowlist, CSS/SVG content, Manifest, Signature)
      this.transition('VERIFYING');
      SkinSecurityScanner.validateArchiveLimits(entries);

      let manifestEntry: SkinPackageEntry | undefined;
      const seenPaths = new Set<string>();
      const cssChunks: string[] = [];
      const assets = new Map<string, Uint8Array>();
      const decoder = new TextDecoder();
      const encoder = new TextEncoder();

      for (const entry of entries) {
        SkinSecurityScanner.validatePath(entry.path);
        SkinSecurityScanner.validateExtension(entry.path);

        const normalizedPath = entry.path.replace(/\\/g, '/');
        if (seenPaths.has(normalizedPath)) {
          throw new Error(`[Security] 皮肤包存在重复文件路径: ${normalizedPath}`);
        }
        seenPaths.add(normalizedPath);

        const lowerPath = normalizedPath.toLowerCase();
        if (normalizedPath === 'manifest.json') {
          manifestEntry = entry;
          continue;
        }

        const rawText = typeof entry.content === 'string' ? entry.content : decoder.decode(entry.content);
        const rawBytes = typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;

        if (lowerPath.endsWith('.css')) {
          SkinSecurityScanner.validateCss(rawText);
          cssChunks.push(rawText);
        } else if (lowerPath.endsWith('.svg')) {
          SkinSecurityScanner.validateSvg(rawText);
        }

        assets.set(normalizedPath, rawBytes);
      }

      if (!manifestEntry) {
        throw new Error('皮肤包中缺少必须的 manifest.json');
      }

      const manifestContent =
        typeof manifestEntry.content === 'string'
          ? manifestEntry.content
          : decoder.decode(manifestEntry.content);

      const parsedRaw = safeJsonParse(manifestContent);
      const manifest = SkinSecurityScanner.validateManifest(parsedRaw);

      if (manifest.css_override && manifest.css_override.trim().length > 0) {
        SkinSecurityScanner.validateCss(manifest.css_override);
        cssChunks.push(manifest.css_override);
      }

      const entryHashes = options?.verifyEntryHashes
        ? SkinSignatureVerifier.computePackageEntryHashes(entries)
        : undefined;

      // Verify ECC Digital Signature (Node sync or Web Crypto async)
      const isValidSig = await SkinSignatureVerifier.verifySignatureAsync(
        manifest,
        this.officialPublicKey,
        entryHashes
      );
      if (!isValidSig) {
        throw new Error('[Security] 皮肤数字签名无效或文件被篡改，官方验签未通过');
      }

      const payload: SkinApplyPayload = {
        manifest,
        tokens: { ...manifest.tokens },
        cssText: cssChunks.join('\n'),
        assets
      };

      // 3. UNPACKING (do not commit currentManifest until APPLIED)
      this.transition('UNPACKING', manifest);

      // 4. READY
      this.transition('READY', manifest);

      // 5. APPLIED
      await applyFn(payload);
      this.currentPayload = payload;
      this.transition('APPLIED', manifest, undefined, true);
    } catch (err: unknown) {
      const error = err instanceof Error ? err : new Error(String(err));
      await this.rollbackToDefault(rollbackFn, error);
      throw error;
    } finally {
      this.isTransitioning = false;
    }
  }

  /**
   * Atomically roll back to default tokens and invoke cleanup hook upon failure or request
   */
  async rollbackToDefault(
    rollbackCallback?: (tokens: Record<string, string>) => void | Promise<void>,
    error?: Error
  ): Promise<void> {
    if (rollbackCallback) {
      try {
        await rollbackCallback({ ...this.defaultTokens });
      } catch {
        // Ignored during rollback to guarantee ERROR_FALLBACK transition
      }
    }
    this.currentPayload = null;
    this.transition('ERROR_FALLBACK', undefined, error, true);
  }

  reset(): void {
    this.currentPayload = null;
    this.transition('IDLE', undefined, undefined, true);
  }

  dispose(): void {
    this.disposed = true;
    this.listeners.clear();
    this.currentPayload = null;
    this.currentManifest = null;
    this.currentState = 'IDLE';
  }
}

/**
 * 4-Stage Interactive Preview State Machine (CANVAS_ENGINE_SPEC.md §3.3.1 & §2.2)
 * closed -> opening -> active -> closing -> closed
 */
export type PreviewLifecycleState = 'closed' | 'opening' | 'active' | 'closing';
export type PreviewLevel = 'event' | 'day' | 'month';

export interface PreviewTarget {
  level: PreviewLevel;
  targetId: string;
}

export interface PreviewStateSnapshot {
  state: PreviewLifecycleState;
  active: boolean;
  target: PreviewTarget | null;
}

export type PreviewStateChangeCallback = (snapshot: PreviewStateSnapshot) => void;

export interface PreviewStateMachineOptions {
  openDurationMs?: number;
  closeDurationMs?: number;
  reclickDebounceMs?: number;
}

export class PreviewStateMachine {
  private state: PreviewLifecycleState = 'closed';
  private target: PreviewTarget | null = null;
  private listeners: Set<PreviewStateChangeCallback> = new Set();
  private openTimer: ReturnType<typeof setTimeout> | null = null;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private reclickTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly openDurationMs: number;
  private readonly closeDurationMs: number;
  private readonly reclickDebounceMs: number;
  private disposed = false;

  constructor(options: PreviewStateMachineOptions = {}) {
    this.openDurationMs = options.openDurationMs ?? 16;
    this.closeDurationMs = options.closeDurationMs ?? 240;
    this.reclickDebounceMs = options.reclickDebounceMs ?? 220;
  }

  getSnapshot(): PreviewStateSnapshot {
    return {
      state: this.state,
      active: this.state !== 'closed',
      target: this.target ? { ...this.target } : null
    };
  }

  subscribe(callback: PreviewStateChangeCallback): () => void {
    if (this.disposed) return () => {};
    this.listeners.add(callback);
    try {
      callback(this.getSnapshot());
    } catch {
      // Isolate listener error
    }
    return () => this.listeners.delete(callback);
  }

  private clearTimers(): void {
    if (this.openTimer !== null) {
      clearTimeout(this.openTimer);
      this.openTimer = null;
    }
    if (this.closeTimer !== null) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    if (this.reclickTimer !== null) {
      clearTimeout(this.reclickTimer);
      this.reclickTimer = null;
    }
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // Isolate subscriber error
      }
    }
  }

  /**
   * Opens preview for target: transitions closed -> opening -> active
   */
  open(target: PreviewTarget): void {
    if (this.disposed) return;
    this.clearTimers();
    this.target = { ...target };
    this.state = 'opening';
    this.emit();

    if (this.openDurationMs <= 0) {
      this.completeOpen();
    } else {
      this.openTimer = setTimeout(() => {
        this.openTimer = null;
        this.completeOpen();
      }, this.openDurationMs);
    }
  }

  completeOpen(): void {
    if (this.disposed || this.state !== 'opening') return;
    if (this.openTimer !== null) {
      clearTimeout(this.openTimer);
      this.openTimer = null;
    }
    this.state = 'active';
    this.emit();
  }

  /**
   * Begins smooth retraction: preserves target DOM during 'closing' until animationend or closeDurationMs
   */
  retract(): void {
    if (this.disposed || this.state === 'closed' || this.state === 'closing') return;
    this.clearTimers();
    this.state = 'closing';
    this.emit();

    if (this.closeDurationMs <= 0) {
      this.notifyAnimationEnd();
    } else {
      this.closeTimer = setTimeout(() => {
        this.closeTimer = null;
        this.notifyAnimationEnd();
      }, this.closeDurationMs);
    }
  }

  /**
   * Completes closing transition when CSS animationend fires or fallback timeout expires
   */
  notifyAnimationEnd(): void {
    if (this.disposed || this.state !== 'closing') return;
    if (this.closeTimer !== null) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.state = 'closed';
    this.target = null;
    this.emit();
  }

  /**
   * Single-vs-double-click debounced toggle (CANVAS_ENGINE_SPEC.md §2.2 linear_grid.toggle_preview)
   */
  handleToggleClick(target: PreviewTarget, toggleOnReclick: boolean = true): void {
    if (this.disposed) return;

    const isSameTarget =
      this.target !== null &&
      this.target.level === target.level &&
      this.target.targetId === target.targetId;

    if (!isSameTarget || this.state === 'closed' || this.state === 'closing') {
      this.open(target);
      return;
    }

    if (!toggleOnReclick) {
      return;
    }

    if (this.reclickTimer !== null) {
      clearTimeout(this.reclickTimer);
    }

    if (this.reclickDebounceMs <= 0) {
      this.retract();
    } else {
      this.reclickTimer = setTimeout(() => {
        this.reclickTimer = null;
        this.retract();
      }, this.reclickDebounceMs);
    }
  }

  /**
   * Cancels pending reclick retraction when a rapid double-click triggers navigation_jump
   */
  cancelPendingRetract(): void {
    if (this.reclickTimer !== null) {
      clearTimeout(this.reclickTimer);
      this.reclickTimer = null;
    }
  }

  notifyDoubleClick(): void {
    this.cancelPendingRetract();
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimers();
    this.listeners.clear();
    this.state = 'closed';
    this.target = null;
  }
}
