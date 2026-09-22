import type { SkinManifest } from '../models/skin';
import { SkinSecurityScanner, SkinSignatureVerifier } from './sandbox';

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

export class SkinStateMachine {
  private currentState: SkinLifecycleState = 'IDLE';
  private currentManifest: SkinManifest | null = null;
  private defaultTokens: Record<string, string>;
  private officialPublicKey: string;
  private listeners: Set<SkinStateChangeCallback> = new Set();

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

  onStateChange(callback: SkinStateChangeCallback): () => void {
    this.listeners.add(callback);
    callback(this.currentState, this.currentManifest ?? undefined);
    return () => this.listeners.delete(callback);
  }

  private transition(state: SkinLifecycleState, manifest?: SkinManifest, error?: Error): void {
    this.currentState = state;
    if (manifest) {
      this.currentManifest = manifest;
    }
    for (const listener of this.listeners) {
      listener(this.currentState, this.currentManifest ?? undefined, error);
    }
  }

  /**
   * Complete pipeline:
   * DOWNLOADING -> VERIFYING -> UNPACKING -> READY -> APPLIED
   * If any step fails, automatically triggers atomic rollback to default theme.
   */
  async applySkinPackage(
    entries: SkinPackageEntry[],
    applyTokensCallback: (tokens: Record<string, string>) => void
  ): Promise<void> {
    try {
      // 1. DOWNLOADING
      this.transition('DOWNLOADING');

      // 2. VERIFYING (Structure & Security Scan)
      this.transition('VERIFYING');
      let manifestEntry: SkinPackageEntry | undefined;

      for (const entry of entries) {
        // Check Zip-Slip
        SkinSecurityScanner.validatePath(entry.path);
        // Check executable script blockage
        SkinSecurityScanner.validateExtension(entry.path);

        if (entry.path === 'manifest.json') {
          manifestEntry = entry;
        }
      }

      if (!manifestEntry) {
        throw new Error('皮肤包中缺少必须的 manifest.json');
      }

      const manifestContent = typeof manifestEntry.content === 'string'
        ? manifestEntry.content
        : new TextDecoder().decode(manifestEntry.content);

      const parsedRaw = JSON.parse(manifestContent);
      const manifest = SkinSecurityScanner.validateManifest(parsedRaw);

      // Verify ECC Digital Signature
      const isValidSig = SkinSignatureVerifier.verifySignature(manifest, this.officialPublicKey);
      if (!isValidSig) {
        throw new Error('[Security] 皮肤数字签名无效或文件被篡改，官方验签未通过');
      }

      // 3. UNPACKING
      this.transition('UNPACKING', manifest);

      // 4. READY
      this.transition('READY', manifest);

      // 5. APPLIED
      applyTokensCallback(manifest.tokens);
      this.transition('APPLIED', manifest);
    } catch (err: unknown) {
      const error = err instanceof Error ? err : new Error(String(err));
      // Atomic fallback to default built-in theme
      this.rollbackToDefault(applyTokensCallback, error);
      throw error;
    }
  }

  /**
   * Atomically roll back to default tokens upon failure or request
   */
  rollbackToDefault(
    applyTokensCallback: (tokens: Record<string, string>) => void,
    error?: Error
  ): void {
    try {
      applyTokensCallback(this.defaultTokens);
    } catch {
      // Ignored
    }
    this.currentManifest = null;
    this.transition('ERROR_FALLBACK', undefined, error);
  }
}
