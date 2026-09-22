import { describe, it, expect } from 'vitest';
import { DesignTokensInjector, DlcStoreManager } from '../src/index';

describe('DLC Store & Tokens Dynamic Injection (CP 6.2 & 6.3)', () => {
  describe('DesignTokensInjector', () => {
    it('applies CSS tokens to HTMLElement and tracks keys', () => {
      const stylesRecord: Record<string, string> = {};
      const mockElement = {
        style: {
          setProperty: (k: string, v: string) => {
            stylesRecord[k] = v;
          },
          removeProperty: (k: string) => {
            delete stylesRecord[k];
          }
        }
      } as unknown as HTMLElement;

      const injector = new DesignTokensInjector();
      injector.applyTokens({
        'bg-canvas': '#101020',
        '--accent-primary': '#ff007f'
      }, mockElement);

      expect(injector.getAppliedKeys()).toEqual(['--bg-canvas', '--accent-primary']);
      expect(stylesRecord['--bg-canvas']).toBe('#101020');
      expect(stylesRecord['--accent-primary']).toBe('#ff007f');

      injector.clearTokens(mockElement);
      expect(injector.getAppliedKeys()).toHaveLength(0);
      expect(stylesRecord['--bg-canvas']).toBeUndefined();
    });
  });

  describe('DlcStoreManager & Offline Fallback', () => {
    const mockItems = [
      {
        id: 'skin-1',
        name: '极简黑白',
        author: 'Designer A',
        description: '高对比度极简主题',
        thumbnail: '/skins/skin-1.png',
        tokens: { '--bg-canvas': '#000000' },
        isDownloaded: true,
        version: '1.0.0'
      },
      {
        id: 'skin-2',
        name: '莫兰迪粉',
        author: 'Designer B',
        description: '柔和温润主题',
        thumbnail: '/skins/skin-2.png',
        tokens: { '--bg-canvas': '#f5e6e8' },
        isDownloaded: false,
        version: '1.0.0'
      }
    ];

    it('returns all skins when online', () => {
      const store = new DlcStoreManager(mockItems, true);
      const res = store.getDisplaySkins();

      expect(res.available).toHaveLength(2);
      expect(res.notice).toBeUndefined();
    });

    it('returns only downloaded skins and displays notice when offline', () => {
      const store = new DlcStoreManager(mockItems, true);
      store.setOnline(false);

      const res = store.getDisplaySkins();
      expect(res.available).toHaveLength(1);
      expect(res.available[0]?.id).toBe('skin-1');
      expect(res.notice).toBe('网络已断开，仅可使用本地已下载皮肤');
    });

    it('updates active skin selection and notifies subscribers', () => {
      const store = new DlcStoreManager(mockItems, true);
      let activeId: string | null = null;

      store.subscribe((state) => {
        activeId = state.activeSkinId;
      });

      store.setActiveSkin('skin-1');
      expect(activeId).toBe('skin-1');
    });
  });
});
