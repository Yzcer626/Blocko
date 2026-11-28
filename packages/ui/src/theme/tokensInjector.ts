import {
  SKIN_ID_REGEX,
  SkinSecurityScanner,
  assertNoPrototypePollution
} from '@blocko/core';

const SKIN_STYLE_ELEMENT_ID = 'blocko-skin-css';

/**
 * DesignTokensInjector
 * Safely validates and injects custom design tokens & scoped CSS stylesheets into the DOM.
 */
export class DesignTokensInjector {
  private elementSnapshots: WeakMap<HTMLElement, Map<string, string | null>> = new WeakMap();
  private lastTargetElement: HTMLElement | null = null;
  private activeStyleElement: HTMLStyleElement | null = null;

  private resolveElement(targetElement?: HTMLElement): HTMLElement | null {
    if (targetElement) return targetElement;
    if (typeof document !== 'undefined' && document.documentElement) {
      return document.documentElement;
    }
    return null;
  }

  /**
   * Validates all tokens with SkinSecurityScanner before mutating DOM,
   * clears stale tokens previously applied to the target, and supports atomic rollback.
   */
  applyTokens(tokens: Record<string, string>, targetElement?: HTMLElement): void {
    assertNoPrototypePollution(tokens, 'tokens');

    const normalized: Record<string, string> = {};
    for (const key of Object.getOwnPropertyNames(tokens)) {
      const rawVal = tokens[key];
      const cssVar = key.startsWith('--') ? key : `--${key}`;
      if (typeof rawVal !== 'string') {
        throw new Error(`[Security] CSS Token 值必须为字符串: ${cssVar}`);
      }
      normalized[cssVar] = rawVal;
    }

    // Strict security scan before any DOM mutation
    SkinSecurityScanner.validateTokens(normalized);

    const el = this.resolveElement(targetElement);
    if (!el) return;

    // Clear stale tokens from previous applyTokens call on this element
    const prevSnapshot = this.elementSnapshots.get(el);
    const snapshotForRollback = new Map<string, string | null>();
    if (prevSnapshot) {
      for (const [key, prevVal] of prevSnapshot.entries()) {
        snapshotForRollback.set(key, prevVal);
      }
    }

    this.clearTokens(el);

    const appliedMap = new Map<string, string | null>();
    try {
      for (const [cssVar, value] of Object.entries(normalized)) {
        const existingVal =
          typeof el.style.getPropertyValue === 'function'
            ? el.style.getPropertyValue(cssVar)
            : '';
        appliedMap.set(cssVar, existingVal ? existingVal : null);
        el.style.setProperty(cssVar, value);
      }
      this.elementSnapshots.set(el, appliedMap);
      this.lastTargetElement = el;
    } catch (err) {
      // Atomic rollback on DOM mutation error
      for (const [cssVar, prevVal] of appliedMap.entries()) {
        if (prevVal !== null && prevVal !== '') {
          el.style.setProperty(cssVar, prevVal);
        } else {
          el.style.removeProperty(cssVar);
        }
      }
      if (snapshotForRollback.size > 0) {
        this.elementSnapshots.set(el, snapshotForRollback);
      }
      throw err;
    }
  }

  /**
   * Clears previously applied custom tokens for a specific target element (or last used element)
   */
  clearTokens(targetElement?: HTMLElement): void {
    const el = this.resolveElement(targetElement ?? this.lastTargetElement ?? undefined);
    if (!el) return;

    const appliedMap = this.elementSnapshots.get(el);
    if (!appliedMap) return;

    for (const [cssVar, prevVal] of appliedMap.entries()) {
      if (prevVal !== null && prevVal !== '') {
        el.style.setProperty(cssVar, prevVal);
      } else {
        el.style.removeProperty(cssVar);
      }
    }
    this.elementSnapshots.delete(el);
    if (this.lastTargetElement === el) {
      this.lastTargetElement = null;
    }
  }

  getAppliedKeys(targetElement?: HTMLElement): string[] {
    const el = this.resolveElement(targetElement ?? this.lastTargetElement ?? undefined);
    if (!el) return [];
    const appliedMap = this.elementSnapshots.get(el);
    return appliedMap ? Array.from(appliedMap.keys()) : [];
  }

  /**
   * Validates and injects scoped skin CSS into <style id="blocko-skin-css"> using textContent.
   */
  applySkinCss(skinId: string, cssText: string, targetDoc?: Document): HTMLStyleElement | null {
    if (typeof skinId !== 'string' || !SKIN_ID_REGEX.test(skinId)) {
      throw new Error(`[Security] 非法皮肤 ID，拒绝注入样式: ${String(skinId)}`);
    }

    const trimmed = typeof cssText === 'string' ? cssText.trim() : '';
    if (trimmed.length > 0) {
      SkinSecurityScanner.validateCss(cssText);
    }

    const doc = targetDoc ?? (typeof document !== 'undefined' ? document : undefined);
    if (!doc) return null;

    let styleEl = (typeof doc.getElementById === 'function'
      ? doc.getElementById(SKIN_STYLE_ELEMENT_ID)
      : null) as HTMLStyleElement | null;

    if (!styleEl) {
      styleEl = doc.createElement('style') as HTMLStyleElement;
      styleEl.id = SKIN_STYLE_ELEMENT_ID;
      const mountParent = doc.head ?? doc.documentElement;
      mountParent?.appendChild(styleEl);
    }

    styleEl.setAttribute('data-skin-id', skinId);
    styleEl.textContent = trimmed.length > 0 ? cssText : '';
    this.activeStyleElement = styleEl;
    return styleEl;
  }

  /**
   * Clears injected skin stylesheet content and metadata.
   */
  clearSkinCss(targetDoc?: Document): void {
    const doc = targetDoc ?? (typeof document !== 'undefined' ? document : undefined);
    let styleEl = this.activeStyleElement;
    if (!styleEl && doc && typeof doc.getElementById === 'function') {
      styleEl = doc.getElementById(SKIN_STYLE_ELEMENT_ID) as HTMLStyleElement | null;
    }
    if (!styleEl) return;

    styleEl.textContent = '';
    if (typeof styleEl.removeAttribute === 'function') {
      styleEl.removeAttribute('data-skin-id');
    }
    if (typeof styleEl.remove === 'function') {
      styleEl.remove();
    }
    if (this.activeStyleElement === styleEl) {
      this.activeStyleElement = null;
    }
  }
}
