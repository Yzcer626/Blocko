import { SkinSecurityScanner } from '@blocko/core';
import type { DlcSkinItem } from '@blocko/core';
import { DesignTokensInjector } from './tokensInjector';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface ApplySkinOptions {
  targetDocument?: Document;
  targetElement?: HTMLElement;
}

export class ThemeManager {
  private currentMode: ThemeMode = 'system';
  private appliedTheme: 'light' | 'dark' = 'light';
  private listeners: Set<(theme: 'light' | 'dark') => void> = new Set();
  private skinListeners: Set<(skin: DlcSkinItem | null) => void> = new Set();
  private tokensInjector: DesignTokensInjector;
  private activeSkin: DlcSkinItem | null = null;
  private defaultSkin: DlcSkinItem | null = null;
  private mediaQueryList: MediaQueryList | null = null;
  private mediaQueryListener: ((event: MediaQueryListEvent) => void) | null = null;
  private disposed = false;

  constructor(initialMode: ThemeMode = 'system', injector?: DesignTokensInjector) {
    this.tokensInjector = injector ?? new DesignTokensInjector();
    this.currentMode = initialMode;
    this.bindMediaQueryListener();
    this.updateAppliedTheme();
  }

  getMode(): ThemeMode {
    return this.currentMode;
  }

  getAppliedTheme(): 'light' | 'dark' {
    return this.appliedTheme;
  }

  getActiveSkin(): DlcSkinItem | null {
    return this.activeSkin;
  }

  getActiveSkinId(): string | null {
    return this.activeSkin?.id ?? null;
  }

  getInjector(): DesignTokensInjector {
    return this.tokensInjector;
  }

  setMode(mode: ThemeMode): void {
    if (this.disposed) return;
    this.currentMode = mode;
    this.updateAppliedTheme();
  }

  registerDefaultSkin(skin: DlcSkinItem): void {
    if (skin.manifest) {
      SkinSecurityScanner.validateManifest(skin.manifest);
    }
    SkinSecurityScanner.validateTokens(skin.tokens ?? {});
    const rawCss = skin.rawCss ?? skin.manifest?.css_override ?? '';
    if (rawCss.trim().length > 0) {
      SkinSecurityScanner.validateCss(rawCss);
    }
    this.defaultSkin = skin;
  }

  subscribe(listener: (theme: 'light' | 'dark') => void): () => void {
    if (this.disposed) return () => {};
    this.listeners.add(listener);
    try {
      listener(this.appliedTheme);
    } catch {
      // Isolate listener errors
    }
    return () => this.listeners.delete(listener);
  }

  subscribeSkin(listener: (skin: DlcSkinItem | null) => void): () => void {
    if (this.disposed) return () => {};
    this.skinListeners.add(listener);
    try {
      listener(this.activeSkin);
    } catch {
      // Isolate listener errors
    }
    return () => this.skinListeners.delete(listener);
  }

  /**
   * Applies CSS dataset to document element if in DOM environment
   */
  applyToDocument(targetDocument?: Document): void {
    const doc = targetDocument ?? (typeof document !== 'undefined' ? document : undefined);
    const root = doc?.documentElement;
    if (root && typeof root.setAttribute === 'function') {
      root.setAttribute('data-theme', this.appliedTheme);
    }
  }

  /**
   * Validates and atomically applies a skin package (tokens + scoped CSS + root attributes).
   * Cleans up previous skin styles/tokens and rolls back automatically on any failure.
   */
  applySkin(skin: DlcSkinItem, options?: ApplySkinOptions): void {
    if (this.disposed) {
      throw new Error('[ThemeManager] 已销毁，无法应用皮肤');
    }

    const doc = options?.targetDocument ?? (typeof document !== 'undefined' ? document : undefined);
    const rootEl = options?.targetElement ?? doc?.documentElement ?? undefined;

    const prevSkin = this.activeSkin;
    const prevMode = this.currentMode;
    const prevAppliedTheme = this.appliedTheme;
    const prevSkinAttr = rootEl && typeof rootEl.getAttribute === 'function' ? rootEl.getAttribute('data-skin') : null;
    const prevSkinIdAttr = rootEl && typeof rootEl.getAttribute === 'function' ? rootEl.getAttribute('data-skin-id') : null;

    try {
      if (skin.manifest) {
        SkinSecurityScanner.validateManifest(skin.manifest);
      }

      const cssText = skin.rawCss ?? skin.manifest?.css_override ?? '';
      // Pre-validate before mutating any DOM state
      SkinSecurityScanner.validateTokens(skin.tokens ?? {});
      if (cssText.trim().length > 0) {
        SkinSecurityScanner.validateCss(cssText);
      }

      // Apply validated tokens and CSS
      this.tokensInjector.applyTokens(skin.tokens ?? {}, rootEl);
      this.tokensInjector.applySkinCss(skin.id, cssText, doc);

      if (rootEl && typeof rootEl.setAttribute === 'function') {
        rootEl.setAttribute('data-skin', skin.id);
        rootEl.setAttribute('data-skin-id', skin.id);
      }

      this.activeSkin = skin;
      this.notifySkinListeners();
    } catch (err) {
      // Atomic rollback to previous skin or default skin
      this.tokensInjector.clearTokens(rootEl);
      this.tokensInjector.clearSkinCss(doc);

      this.currentMode = prevMode;
      this.appliedTheme = prevAppliedTheme;

      if (rootEl && typeof rootEl.setAttribute === 'function') {
        rootEl.setAttribute('data-theme', prevAppliedTheme);
        if (prevSkinAttr !== null) {
          rootEl.setAttribute('data-skin', prevSkinAttr);
        } else if (typeof rootEl.removeAttribute === 'function') {
          rootEl.removeAttribute('data-skin');
        }
        if (prevSkinIdAttr !== null) {
          rootEl.setAttribute('data-skin-id', prevSkinIdAttr);
        } else if (typeof rootEl.removeAttribute === 'function') {
          rootEl.removeAttribute('data-skin-id');
        }
      }

      if (prevSkin) {
        try {
          const prevCss = prevSkin.rawCss ?? prevSkin.manifest?.css_override ?? '';
          this.tokensInjector.applyTokens(prevSkin.tokens ?? {}, rootEl);
          this.tokensInjector.applySkinCss(prevSkin.id, prevCss, doc);
          this.activeSkin = prevSkin;
        } catch {
          this.activeSkin = null;
        }
      } else if (this.defaultSkin && this.defaultSkin.id !== skin.id) {
        try {
          const defCss = this.defaultSkin.rawCss ?? this.defaultSkin.manifest?.css_override ?? '';
          this.tokensInjector.applyTokens(this.defaultSkin.tokens ?? {}, rootEl);
          this.tokensInjector.applySkinCss(this.defaultSkin.id, defCss, doc);
          if (rootEl && typeof rootEl.setAttribute === 'function') {
            rootEl.setAttribute('data-skin', this.defaultSkin.id);
            rootEl.setAttribute('data-skin-id', this.defaultSkin.id);
          }
          this.activeSkin = this.defaultSkin;
        } catch {
          this.activeSkin = null;
        }
      } else {
        this.activeSkin = null;
      }

      this.notifySkinListeners();
      throw err;
    }
  }

  /**
   * Rolls back to the registered default skin, or clears all injected skin styles & attributes.
   */
  rollbackToDefault(options?: ApplySkinOptions): void {
    const doc = options?.targetDocument ?? (typeof document !== 'undefined' ? document : undefined);
    const rootEl = options?.targetElement ?? doc?.documentElement ?? undefined;

    this.tokensInjector.clearTokens(rootEl);
    this.tokensInjector.clearSkinCss(doc);

    if (this.defaultSkin) {
      this.applySkin(this.defaultSkin, options);
      return;
    }

    if (rootEl && typeof rootEl.removeAttribute === 'function') {
      rootEl.removeAttribute('data-skin');
      rootEl.removeAttribute('data-skin-id');
    }
    this.activeSkin = null;
    this.notifySkinListeners();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unbindMediaQueryListener();
    this.listeners.clear();
    this.skinListeners.clear();
    this.tokensInjector.clearTokens();
    this.tokensInjector.clearSkinCss();
    this.activeSkin = null;
  }

  private bindMediaQueryListener(): void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    if (!mql) return;

    this.mediaQueryList = mql;
    this.mediaQueryListener = (event: MediaQueryListEvent) => {
      if (this.disposed || this.currentMode !== 'system') return;
      this.appliedTheme = event.matches ? 'dark' : 'light';
      this.applyToDocument();
      this.notifyThemeListeners();
    };

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', this.mediaQueryListener);
    } else if (typeof mql.addListener === 'function') {
      mql.addListener(this.mediaQueryListener);
    }
  }

  private unbindMediaQueryListener(): void {
    if (!this.mediaQueryList || !this.mediaQueryListener) return;
    if (typeof this.mediaQueryList.removeEventListener === 'function') {
      this.mediaQueryList.removeEventListener('change', this.mediaQueryListener);
    } else if (typeof this.mediaQueryList.removeListener === 'function') {
      this.mediaQueryList.removeListener(this.mediaQueryListener);
    }
    this.mediaQueryList = null;
    this.mediaQueryListener = null;
  }

  private updateAppliedTheme(): void {
    if (this.currentMode === 'system') {
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        this.appliedTheme = window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
      } else {
        this.appliedTheme = 'light';
      }
    } else {
      this.appliedTheme = this.currentMode;
    }

    this.applyToDocument();
    this.notifyThemeListeners();
  }

  private notifyThemeListeners(): void {
    for (const listener of this.listeners) {
      try {
        listener(this.appliedTheme);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  private notifySkinListeners(): void {
    for (const listener of this.skinListeners) {
      try {
        listener(this.activeSkin);
      } catch {
        // Isolate subscriber errors
      }
    }
  }
}
