/**
 * DesignTokensInjector
 * Injects custom design tokens directly into document.documentElement CSS variables.
 */
export class DesignTokensInjector {
  private appliedKeys: Set<string> = new Set();

  /**
   * Applies tokens map to document root element
   */
  applyTokens(tokens: Record<string, string>, targetElement?: HTMLElement): void {
    const el = targetElement || (typeof document !== 'undefined' ? document.documentElement : null);
    if (!el) return;

    for (const [key, value] of Object.entries(tokens)) {
      const cssVar = key.startsWith('--') ? key : `--${key}`;
      el.style.setProperty(cssVar, value);
      this.appliedKeys.add(cssVar);
    }
  }

  /**
   * Clears previously applied custom tokens
   */
  clearTokens(targetElement?: HTMLElement): void {
    const el = targetElement || (typeof document !== 'undefined' ? document.documentElement : null);
    if (!el) return;

    for (const cssVar of this.appliedKeys) {
      el.style.removeProperty(cssVar);
    }
    this.appliedKeys.clear();
  }

  getAppliedKeys(): string[] {
    return Array.from(this.appliedKeys);
  }
}
