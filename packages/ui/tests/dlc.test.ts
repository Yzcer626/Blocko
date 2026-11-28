import { describe, it, expect, vi, afterEach } from 'vitest';
import { DesignTokensInjector, DlcStoreManager, ThemeManager } from '../src/index';
import type { DlcSkinItem } from '../src/index';

function createMockStyle() {
  const styles: Record<string, string> = {};
  return {
    styles,
    setProperty: (k: string, v: string) => {
      styles[k] = v;
    },
    getPropertyValue: (k: string) => styles[k] ?? '',
    removeProperty: (k: string) => {
      delete styles[k];
    }
  };
}

function createMockDom() {
  const attrs: Record<string, string> = {};
  const styleObj = createMockStyle();
  const rootEl = {
    style: styleObj,
    setAttribute: (k: string, v: string) => {
      attrs[k] = v;
    },
    getAttribute: (k: string) => attrs[k] ?? null,
    removeAttribute: (k: string) => {
      delete attrs[k];
    }
  } as unknown as HTMLElement;

  const elementsById = new Map<string, any>();
  const headChildren: any[] = [];

  const doc = {
    documentElement: rootEl,
    head: {
      appendChild: (node: any) => {
        if (node.id) elementsById.set(node.id, node);
        headChildren.push(node);
        return node;
      }
    },
    getElementById: (id: string) => elementsById.get(id) ?? null,
    createElement: (tag: string) => {
      const nodeAttrs: Record<string, string> = {};
      const node: any = {
        tagName: tag.toUpperCase(),
        id: '',
        textContent: '',
        setAttribute: (k: string, v: string) => {
          nodeAttrs[k] = v;
        },
        getAttribute: (k: string) => nodeAttrs[k] ?? null,
        removeAttribute: (k: string) => {
          delete nodeAttrs[k];
        },
        remove: () => {
          if (node.id) elementsById.delete(node.id);
        }
      };
      return node;
    }
  } as unknown as Document;

  return { doc, rootEl, attrs, styleObj, elementsById };
}

describe('DLC Store & Tokens Dynamic Injection (CP 6.2 & 6.3)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('DesignTokensInjector', () => {
    it('applies CSS tokens to HTMLElement and tracks keys per element without cross-target leaks', () => {
      const elA = { style: createMockStyle() } as unknown as HTMLElement;
      const elB = { style: createMockStyle() } as unknown as HTMLElement;

      const injector = new DesignTokensInjector();
      injector.applyTokens(
        {
          'bg-canvas': '#101020',
          '--accent-primary': '#ff007f'
        },
        elA
      );
      injector.applyTokens({ '--bg-canvas': '#ffffff' }, elB);

      expect(injector.getAppliedKeys(elA)).toEqual(['--bg-canvas', '--accent-primary']);
      expect(injector.getAppliedKeys(elB)).toEqual(['--bg-canvas']);

      // Clearing elB does not disturb elA
      injector.clearTokens(elB);
      expect(injector.getAppliedKeys(elB)).toHaveLength(0);
      expect(injector.getAppliedKeys(elA)).toEqual(['--bg-canvas', '--accent-primary']);

      injector.clearTokens(elA);
      expect(injector.getAppliedKeys(elA)).toHaveLength(0);
    });

    it('clears stale tokens on skin switch and rejects malicious token payloads atomically', () => {
      const style = createMockStyle();
      const el = { style } as unknown as HTMLElement;
      const injector = new DesignTokensInjector();

      injector.applyTokens({ '--bg-canvas': '#ffffff', '--old-only': '#123456' }, el);
      expect(style.styles['--old-only']).toBe('#123456');

      // Malicious token attempt must throw and preserve existing tokens
      expect(() =>
        injector.applyTokens({ '--bg-canvas': 'url(https://evil.com/steal)' }, el)
      ).toThrow(/Security/);
      expect(style.styles['--bg-canvas']).toBe('#ffffff');
      expect(style.styles['--old-only']).toBe('#123456');

      // Valid switch clears stale --old-only
      injector.applyTokens({ '--bg-canvas': '#000000' }, el);
      expect(style.styles['--bg-canvas']).toBe('#000000');
      expect(style.styles['--old-only']).toBeUndefined();
    });

    it('validates skin CSS via SkinSecurityScanner before writing <style id="blocko-skin-css">', () => {
      const { doc, elementsById } = createMockDom();
      const injector = new DesignTokensInjector();

      expect(() =>
        injector.applySkinCss('cyber-dark', '@import "https://evil.com/x.css";', doc)
      ).toThrow(/Security/);
      expect(elementsById.get('blocko-skin-css')).toBeUndefined();

      expect(() =>
        injector.applySkinCss('cyber-dark', 'body { background: red; }', doc)
      ).toThrow(/Security/);

      const styleEl = injector.applySkinCss(
        'cyber-dark',
        '[data-skin="cyber-dark"] .blocko-slot { color: #fff; }',
        doc
      );
      expect(styleEl).not.toBeNull();
      expect(styleEl?.getAttribute('data-skin-id')).toBe('cyber-dark');
      expect(styleEl?.textContent).toContain('[data-skin="cyber-dark"]');

      injector.clearSkinCss(doc);
      expect(elementsById.get('blocko-skin-css')).toBeUndefined();
    });
  });

  describe('ThemeManager skin lifecycle, rollback & matchMedia', () => {
    it('applies skin, cleans up on switch, rolls back atomically on failure, and listens to matchMedia', () => {
      const listenerRef: { fn?: (e: MediaQueryListEvent) => void } = {};
      const removeEventListener = vi.fn();
      vi.stubGlobal('window', {
        matchMedia: () => ({
          matches: false,
          addEventListener: (_ev: string, fn: (e: MediaQueryListEvent) => void) => {
            listenerRef.fn = fn;
          },
          removeEventListener
        })
      });

      const { doc, rootEl, attrs, styleObj } = createMockDom();
      const tm = new ThemeManager('system');
      expect(tm.getAppliedTheme()).toBe('light');

      // Simulate OS switching to dark mode
      listenerRef.fn?.({ matches: true } as MediaQueryListEvent);
      expect(tm.getAppliedTheme()).toBe('dark');

      const defaultSkin: DlcSkinItem = {
        id: 'default-light',
        name: 'Default',
        author: 'Blocko',
        description: 'Base',
        thumbnail: 'skins/default.png',
        tokens: { '--bg-canvas': '#f8fafc' },
        isDownloaded: true,
        version: '4.7.0',
        rawCss: '[data-skin="default-light"] .blocko-slot { color: #000; }'
      };
      tm.registerDefaultSkin(defaultSkin);
      tm.applySkin(defaultSkin, { targetDocument: doc, targetElement: rootEl });
      expect(attrs['data-skin']).toBe('default-light');
      expect(styleObj.styles['--bg-canvas']).toBe('#f8fafc');

      // Attempt malicious skin -> must reject and keep default-light intact
      const evilSkin: DlcSkinItem = {
        ...defaultSkin,
        id: 'evil-skin',
        tokens: { '--bg-canvas': '#000' },
        rawCss: '</style><script>alert(1)</script>'
      };
      expect(() =>
        tm.applySkin(evilSkin, { targetDocument: doc, targetElement: rootEl })
      ).toThrow(/Security/);
      expect(tm.getActiveSkinId()).toBe('default-light');
      expect(attrs['data-skin']).toBe('default-light');
      expect(styleObj.styles['--bg-canvas']).toBe('#f8fafc');

      tm.dispose();
      expect(removeEventListener).toHaveBeenCalledTimes(1);
    });
  });

  describe('DlcStoreManager & Offline Fallback', () => {
    const mockItems: DlcSkinItem[] = [
      {
        id: 'skin-1',
        name: '极简黑白',
        author: 'Designer A',
        description: '高对比度极简主题',
        thumbnail: 'skins/skin-1.png',
        tokens: { '--bg-canvas': '#000000' },
        isDownloaded: true,
        version: '1.0.0'
      },
      {
        id: 'skin-2',
        name: '莫兰迪粉',
        author: 'Designer B',
        description: '柔和温润主题',
        thumbnail: 'skins/skin-2.png',
        tokens: { '--bg-canvas': '#f5e6e8' },
        isDownloaded: false,
        version: '1.0.0'
      }
    ];

    it('returns all skins when online and deep-clones state', () => {
      const store = new DlcStoreManager(mockItems, true);
      const res = store.getDisplaySkins();

      expect(res.available).toHaveLength(2);
      expect(res.notice).toBeUndefined();

      // Mutating returned snapshot must not mutate store internals
      res.available[0]!.tokens['--bg-canvas'] = '#mutated';
      expect(store.getState().items[0]!.tokens['--bg-canvas']).toBe('#000000');
    });

    it('returns only downloaded skins when offline and blocks activating undownloaded skins', () => {
      const store = new DlcStoreManager(mockItems, true);
      store.setActiveSkin('skin-2');
      store.setOnline(false);

      // Active skin falls back to downloaded skin-1 when going offline
      expect(store.getState().activeSkinId).toBe('skin-1');

      const res = store.getDisplaySkins();
      expect(res.available).toHaveLength(1);
      expect(res.available[0]?.id).toBe('skin-1');
      expect(res.notice).toBe('网络已断开，仅可使用本地已下载皮肤');

      expect(() => store.setActiveSkin('skin-2')).toThrow(/离线/);
      expect(() => store.setActiveSkin('non-existent')).toThrow(/未找到/);
    });

    it('validates manifests, rawCss, and thumbnail URLs on addSkin and handles markDownloaded', () => {
      const store = new DlcStoreManager(mockItems, true);

      expect(() =>
        store.addSkin({
          id: 'bad-url',
          name: 'Bad',
          author: 'Attacker',
          description: 'XSS',
          thumbnail: 'javascript:alert(1)',
          tokens: { '--bg-canvas': '#fff' },
          isDownloaded: true,
          version: '1.0.0'
        })
      ).toThrow(/Security/);

      expect(() =>
        store.addSkin({
          id: 'bad-html',
          name: '<img src=x onerror=alert(1)>',
          author: 'Attacker',
          description: 'XSS',
          thumbnail: 'skins/ok.png',
          tokens: { '--bg-canvas': '#fff' },
          isDownloaded: true,
          version: '1.0.0'
        })
      ).toThrow(/Security/);

      expect(store.markDownloaded('unknown-id')).toBe(false);
      expect(store.markDownloaded('skin-2')).toBe(true);
    });
  });
});
