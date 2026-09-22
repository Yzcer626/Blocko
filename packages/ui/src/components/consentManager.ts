export interface ConsentState {
  hasAgreed: boolean;
  agreedTimestamp?: number;
  policyVersion: string;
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
        return typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
      },
      setItem: (k: string, v: string) => {
        if (typeof localStorage !== 'undefined') localStorage.setItem(k, v);
      }
    };

    const saved = this.storage.getItem(ConsentManager.STORAGE_KEY);
    if (saved) {
      try {
        this.state = JSON.parse(saved);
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
    this.storage.setItem(ConsentManager.STORAGE_KEY, JSON.stringify(this.state));
  }

  getState(): ConsentState {
    return { ...this.state };
  }
}
