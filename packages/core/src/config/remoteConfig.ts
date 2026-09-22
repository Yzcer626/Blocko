export interface RemoteConfigPayload {
  enableSkinStore: boolean;
  minSupportedVersion: string;
  announcement?: string;
  holidayPatchUrl?: string;
}

export class RemoteConfigManager {
  private config: RemoteConfigPayload;
  private listeners: Set<(config: RemoteConfigPayload) => void> = new Set();

  constructor(initialConfig?: Partial<RemoteConfigPayload>) {
    this.config = {
      enableSkinStore: true,
      minSupportedVersion: '1.0.0',
      ...initialConfig
    };
  }

  getConfig(): RemoteConfigPayload {
    return { ...this.config };
  }

  /**
   * Apply remote dynamic config update (e.g. emergency circuit breaker for skin store)
   */
  applyUpdate(newConfig: Partial<RemoteConfigPayload>): void {
    this.config = {
      ...this.config,
      ...newConfig
    };
    for (const listener of this.listeners) {
      listener(this.getConfig());
    }
  }

  /**
   * Emergency circuit breaker: Instantly disable skin store within 1 second
   */
  tripSkinStoreBreaker(): void {
    this.applyUpdate({ enableSkinStore: false });
  }

  subscribe(listener: (config: RemoteConfigPayload) => void): () => void {
    this.listeners.add(listener);
    listener(this.getConfig());
    return () => this.listeners.delete(listener);
  }
}
