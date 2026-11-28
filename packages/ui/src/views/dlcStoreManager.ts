import {
  SKIN_ID_REGEX,
  SkinSecurityScanner,
  assertNoPrototypePollution
} from '@blocko/core';
import type { DlcSkinItem, SkinManifest } from '@blocko/core';

export type { DlcSkinItem };

export interface DlcStoreState {
  isOnline: boolean;
  activeSkinId: string | null;
  items: DlcSkinItem[];
  lastError?: string | null;
}

export interface SetActiveSkinResult {
  ok: boolean;
  activeSkinId: string | null;
  error?: string;
}

function cloneTokens(tokens: Record<string, string>): Record<string, string> {
  const copy: Record<string, string> = {};
  for (const key of Object.getOwnPropertyNames(tokens)) {
    const val = tokens[key];
    if (typeof val === 'string') {
      copy[key] = val;
    }
  }
  return copy;
}

function cloneManifest(manifest?: SkinManifest): SkinManifest | undefined {
  if (!manifest) return undefined;
  return JSON.parse(JSON.stringify(manifest)) as SkinManifest;
}

function cloneSkinItem(item: DlcSkinItem): DlcSkinItem {
  return {
    ...item,
    tokens: cloneTokens(item.tokens),
    ...(item.manifest !== undefined ? { manifest: cloneManifest(item.manifest) } : {}),
    ...(item.rawCss !== undefined ? { rawCss: item.rawCss } : {})
  };
}

function validateDlcSkinItem(item: DlcSkinItem): DlcSkinItem {
  assertNoPrototypePollution(item, 'dlcSkinItem');

  if (!item || typeof item !== 'object') {
    throw new Error('[Security] 皮肤配置对象无效');
  }
  if (typeof item.id !== 'string' || !SKIN_ID_REGEX.test(item.id)) {
    throw new Error(`[Security] 非法皮肤 ID: ${String(item.id)}`);
  }
  if (typeof item.name !== 'string' || item.name.trim().length === 0 || /[<>]/.test(item.name)) {
    throw new Error(`[Security] 非法皮肤名称: ${item.id}`);
  }
  if (typeof item.author !== 'string' || item.author.trim().length === 0 || /[<>]/.test(item.author)) {
    throw new Error(`[Security] 非法皮肤作者: ${item.id}`);
  }
  if (typeof item.description !== 'string' || /[<>]/.test(item.description)) {
    throw new Error(`[Security] 非法皮肤描述: ${item.id}`);
  }

  SkinSecurityScanner.validateSafeUrl(item.thumbnail);
  SkinSecurityScanner.validateTokens(item.tokens ?? {});

  let validatedManifest: SkinManifest | undefined;
  if (item.manifest !== undefined) {
    validatedManifest = SkinSecurityScanner.validateManifest(item.manifest);
    if (validatedManifest.id !== item.id) {
      throw new Error(`[Security] 皮肤 manifest.id (${validatedManifest.id}) 与条目 id (${item.id}) 不一致`);
    }
  }

  if (typeof item.rawCss === 'string' && item.rawCss.trim().length > 0) {
    SkinSecurityScanner.validateCss(item.rawCss);
  }

  return cloneSkinItem({
    ...item,
    ...(validatedManifest !== undefined ? { manifest: validatedManifest } : {})
  });
}

export class DlcStoreManager {
  private state: DlcStoreState;
  private listeners: Set<(state: DlcStoreState) => void> = new Set();

  constructor(initialItems: DlcSkinItem[] = [], initialOnline: boolean = true) {
    const deduped = new Map<string, DlcSkinItem>();
    for (const rawItem of initialItems) {
      const validated = validateDlcSkinItem(rawItem);
      deduped.set(validated.id, validated);
    }

    const items = Array.from(deduped.values());
    const defaultItem = items.find(s => s.id === 'default-light' && (initialOnline || s.isDownloaded));
    const fallbackItem = initialOnline
      ? items[0] ?? null
      : items.find(s => s.isDownloaded) ?? null;

    this.state = {
      isOnline: initialOnline,
      activeSkinId: defaultItem ? defaultItem.id : (fallbackItem ? fallbackItem.id : null),
      items,
      lastError: null
    };
  }

  getState(): DlcStoreState {
    return {
      isOnline: this.state.isOnline,
      activeSkinId: this.state.activeSkinId,
      items: this.state.items.map(cloneSkinItem),
      lastError: this.state.lastError ?? null
    };
  }

  setOnline(isOnline: boolean): void {
    this.state.isOnline = isOnline;
    if (!isOnline && this.state.activeSkinId) {
      const active = this.state.items.find(s => s.id === this.state.activeSkinId);
      if (!active || !active.isDownloaded) {
        const localFallback =
          this.state.items.find(s => s.id === 'default-light' && s.isDownloaded) ??
          this.state.items.find(s => s.isDownloaded) ??
          null;
        this.state.activeSkinId = localFallback ? localFallback.id : null;
      }
    }
    this.notify();
  }

  /**
   * Non-throwing active skin setter returning validation outcome and preserving/falling back cleanly.
   */
  trySetActiveSkin(skinId: string | null): SetActiveSkinResult {
    if (skinId === null) {
      this.state.activeSkinId = null;
      this.state.lastError = null;
      this.notify();
      return { ok: true, activeSkinId: null };
    }

    const target = this.state.items.find(s => s.id === skinId);
    if (!target) {
      const errMsg = `[DLC] 未找到皮肤: ${skinId}`;
      this.state.lastError = errMsg;
      this.notify();
      return { ok: false, activeSkinId: this.state.activeSkinId, error: errMsg };
    }

    if (!this.state.isOnline && !target.isDownloaded) {
      const errMsg = `[DLC] 离线状态下无法启用未下载皮肤: ${skinId}`;
      this.state.lastError = errMsg;
      this.notify();
      return { ok: false, activeSkinId: this.state.activeSkinId, error: errMsg };
    }

    this.state.activeSkinId = skinId;
    this.state.lastError = null;
    this.notify();
    return { ok: true, activeSkinId: skinId };
  }

  setActiveSkin(skinId: string | null): void {
    const res = this.trySetActiveSkin(skinId);
    if (!res.ok) {
      throw new Error(res.error ?? `[DLC] 无法激活皮肤: ${String(skinId)}`);
    }
  }

  addSkin(item: DlcSkinItem): void {
    const validated = validateDlcSkinItem(item);
    const idx = this.state.items.findIndex(s => s.id === validated.id);
    if (idx >= 0) {
      this.state.items[idx] = validated;
    } else {
      this.state.items.push(validated);
    }
    this.state.lastError = null;
    this.notify();
  }

  /**
   * 标记皮肤已从服务器下载至本地持久化
   */
  markDownloaded(skinId: string): boolean {
    const item = this.state.items.find(s => s.id === skinId);
    if (!item) {
      this.state.lastError = `[DLC] 无法标记下载，未找到皮肤: ${skinId}`;
      this.notify();
      return false;
    }
    item.isDownloaded = true;
    this.state.lastError = null;
    this.notify();
    return true;
  }

  /**
   * Filter skins available for use:
   * If offline, only downloaded skins are returned with offline fallback notice.
   */
  getDisplaySkins(): { available: DlcSkinItem[]; notice?: string } {
    if (!this.state.isOnline) {
      const localSkins = this.state.items.filter(item => item.isDownloaded).map(cloneSkinItem);
      return {
        available: localSkins,
        notice: '网络已断开，仅可使用本地已下载皮肤'
      };
    }
    return {
      available: this.state.items.map(cloneSkinItem)
    };
  }

  subscribe(listener: (state: DlcStoreState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // Isolate subscriber failures
      }
    }
  }
}
