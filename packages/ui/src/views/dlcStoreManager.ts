import type { SkinManifest } from '@blocko/core';

export interface DlcSkinItem {
  id: string;
  bundle_id?: string;
  name: string;
  author: string;
  description: string;
  thumbnail: string;
  tokens: Record<string, string>;
  isDownloaded: boolean;
  version: string;
  manifest?: SkinManifest;
}

export interface DlcStoreState {
  isOnline: boolean;
  activeSkinId: string | null;
  items: DlcSkinItem[];
}

export class DlcStoreManager {
  private state: DlcStoreState;
  private listeners: Set<(state: DlcStoreState) => void> = new Set();

  constructor(initialItems: DlcSkinItem[] = [], initialOnline: boolean = true) {
    this.state = {
      isOnline: initialOnline,
      activeSkinId: 'default-light',
      items: [...initialItems]
    };
  }

  getState(): DlcStoreState {
    return { ...this.state };
  }

  setOnline(isOnline: boolean): void {
    this.state.isOnline = isOnline;
    this.notify();
  }

  setActiveSkin(skinId: string | null): void {
    this.state.activeSkinId = skinId;
    this.notify();
  }

  addSkin(item: DlcSkinItem): void {
    const idx = this.state.items.findIndex(s => s.id === item.id);
    if (idx >= 0) {
      this.state.items[idx] = item;
    } else {
      this.state.items.push(item);
    }
    this.notify();
  }

  /**
   * 标记皮肤已从服务器下载至本地持久化
   */
  markDownloaded(skinId: string): void {
    const item = this.state.items.find(s => s.id === skinId);
    if (item) {
      item.isDownloaded = true;
      this.notify();
    }
  }

  /**
   * Filter skins available for use:
   * If offline, only downloaded skins are returned with offline fallback notice.
   */
  getDisplaySkins(): { available: DlcSkinItem[]; notice?: string } {
    if (!this.state.isOnline) {
      const localSkins = this.state.items.filter(item => item.isDownloaded);
      return {
        available: localSkins,
        notice: '网络已断开，仅可使用本地已下载皮肤'
      };
    }
    return {
      available: this.state.items
    };
  }

  subscribe(listener: (state: DlcStoreState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.getState());
    }
  }
}
