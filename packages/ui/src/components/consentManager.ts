export interface ConsentState {
  hasAgreed: boolean;
  agreedTimestamp?: number;
  policyVersion: string;
}

function isValidConsentState(value: unknown): value is ConsentState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(obj, '__proto__') ||
      Object.prototype.hasOwnProperty.call(obj, 'constructor') ||
      Object.prototype.hasOwnProperty.call(obj, 'prototype')) {
    return false;
  }
  if (typeof obj['hasAgreed'] !== 'boolean' || typeof obj['policyVersion'] !== 'string') {
    return false;
  }
  if (obj['agreedTimestamp'] !== undefined && typeof obj['agreedTimestamp'] !== 'number') {
    return false;
  }
  return true;
}

export class ConsentManager {
  private static readonly STORAGE_KEY = 'blocko_user_consent';
  private currentPolicyVersion: string;
  private state: ConsentState;
  private storage: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
  };

  constructor(
    policyVersion: string = '1.0.0',
    storage?: { getItem(key: string): string | null; setItem(key: string, value: string): void }
  ) {
    this.currentPolicyVersion = policyVersion;
    this.storage = storage || {
      getItem: (k: string) => {
        try {
          return typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
        } catch {
          return null;
        }
      },
      setItem: (k: string, v: string) => {
        if (typeof localStorage !== 'undefined') localStorage.setItem(k, v);
      }
    };

    const saved = this.storage.getItem(ConsentManager.STORAGE_KEY);
    if (saved) {
      try {
        const parsed: unknown = JSON.parse(saved);
        if (isValidConsentState(parsed)) {
          this.state = {
            hasAgreed: parsed.hasAgreed,
            policyVersion: parsed.policyVersion,
            ...(parsed.agreedTimestamp !== undefined ? { agreedTimestamp: parsed.agreedTimestamp } : {})
          };
        } else {
          this.state = { hasAgreed: false, policyVersion: this.currentPolicyVersion };
        }
      } catch {
        this.state = { hasAgreed: false, policyVersion: this.currentPolicyVersion };
      }
    } else {
      this.state = { hasAgreed: false, policyVersion: this.currentPolicyVersion };
    }
  }

  isConsentRequired(): boolean {
    return !this.state.hasAgreed || this.state.policyVersion !== this.currentPolicyVersion;
  }

  agree(): void {
    this.state = {
      hasAgreed: true,
      agreedTimestamp: Date.now(),
      policyVersion: this.currentPolicyVersion
    };
    try {
      this.storage.setItem(ConsentManager.STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Guard against QuotaExceededError / restricted storage environments
    }
  }

  getState(): ConsentState {
    return { ...this.state };
  }
}
