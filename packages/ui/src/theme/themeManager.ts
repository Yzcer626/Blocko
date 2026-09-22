export type ThemeMode = 'light' | 'dark' | 'system';

export class ThemeManager {
  private currentMode: ThemeMode = 'system';
  private appliedTheme: 'light' | 'dark' = 'light';
  private listeners: Set<(theme: 'light' | 'dark') => void> = new Set();

  constructor(initialMode: ThemeMode = 'system') {
    this.currentMode = initialMode;
    this.updateAppliedTheme();
  }

  getMode(): ThemeMode {
    return this.currentMode;
  }

  getAppliedTheme(): 'light' | 'dark' {
    return this.appliedTheme;
  }

  setMode(mode: ThemeMode): void {
    this.currentMode = mode;
    this.updateAppliedTheme();
  }

  subscribe(listener: (theme: 'light' | 'dark') => void): () => void {
    this.listeners.add(listener);
    listener(this.appliedTheme);
    return () => this.listeners.delete(listener);
  }

  /**
   * Applies CSS dataset to document element if in DOM environment
   */
  applyToDocument(): void {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', this.appliedTheme);
    }
  }

  private updateAppliedTheme(): void {
    if (this.currentMode === 'system') {
      if (typeof window !== 'undefined' && window.matchMedia) {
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
    for (const listener of this.listeners) {
      listener(this.appliedTheme);
    }
  }
}
