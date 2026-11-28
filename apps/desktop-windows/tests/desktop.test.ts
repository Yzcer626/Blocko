import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TauriNotificationAdapter } from '../src/adapters/tauri-notify.adapter';
import { TauriWindowAdapter } from '../src/adapters/tauri-window.adapter';

describe('Windows Desktop Adapters (CP 5.2)', () => {
  let mockIpc: { invoke: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.useFakeTimers();
    mockIpc = {
      invoke: vi.fn().mockResolvedValue('ok')
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('TauriNotificationAdapter & Windows Task Scheduler', () => {
    it('schedules notification and registers zero-background task via IPC', async () => {
      const adapter = new TauriNotificationAdapter(mockIpc);
      const futureTimestamp = Date.now() + 60000;

      await adapter.schedule({
        id: 'event-win-1',
        title: '产品发布会',
        body: 'Windows 桌面端正式发版',
        triggerTimestamp: futureTimestamp
      });

      // 1. Assert IPC registered scheduled task with ISO string
      expect(mockIpc.invoke).toHaveBeenCalledWith('register_scheduled_task', {
        eventId: 'event-win-1',
        triggerTime: new Date(futureTimestamp).toISOString()
      });

      const pending = await adapter.getPending();
      expect(pending).toHaveLength(1);
      expect(pending[0]?.id).toBe('event-win-1');

      // 2. Advance time to trigger in-process toast
      vi.advanceTimersByTime(60000);
      expect(mockIpc.invoke).toHaveBeenCalledWith('show_native_toast', expect.objectContaining({
        title: '产品发布会',
        eventId: 'event-win-1'
      }));
    });

    it('cancels scheduled notification and removes task from Windows Scheduler', async () => {
      const adapter = new TauriNotificationAdapter(mockIpc);
      await adapter.schedule({
        id: 'event-win-cancel',
        title: '取消测试',
        body: '',
        triggerTimestamp: Date.now() + 10000
      });

      await adapter.cancel('event-win-cancel');

      expect(mockIpc.invoke).toHaveBeenCalledWith('cancel_scheduled_task', {
        eventId: 'event-win-cancel'
      });

      const pending = await adapter.getPending();
      expect(pending).toHaveLength(0);
    });
  });

  describe('TauriWindowAdapter', () => {
    it('switches between standard, mini-widget and handles window properties', async () => {
      const adapter = new TauriWindowAdapter(mockIpc);

      expect(adapter.getMode()).toBe('standard');
      await adapter.setMode('mini-widget');
      expect(adapter.getMode()).toBe('mini-widget');
      expect(mockIpc.invoke).toHaveBeenCalledWith('switch_window_mode', { mode: 'mini-widget' });

      await adapter.setAlwaysOnTop(true);
      expect(adapter.isAlwaysOnTop()).toBe(true);
      expect(mockIpc.invoke).toHaveBeenCalledWith('set_always_on_top', { alwaysOnTop: true });

      await adapter.minimize();
      expect(await adapter.isVisible()).toBe(false);
      expect(mockIpc.invoke).toHaveBeenCalledWith('minimize_to_tray');
    });
  });

  describe('Desktop Shared Skins (@blocko/skins integration)', () => {
    it('shares all 5 skins from @blocko/skins with desktop', async () => {
      const { BUILTIN_SKINS, astrolabeCompassSkin } = await import('@blocko/skins');
      expect(BUILTIN_SKINS).toHaveLength(5);
      expect(BUILTIN_SKINS.map(s => s.id)).toEqual([
        'default-light',
        'cyber-dark',
        'morandi-nature',
        'parchment-scrapbook',
        'astrolabe-compass'
      ]);
      expect(astrolabeCompassSkin.manifest.views?.month?.topology.type).toBe('radial_ring');
      expect(astrolabeCompassSkin.isDownloaded).toBe(false);
    });
  });

  describe('Desktop Skin Protocol, Security & Topology Switching', () => {
    it('clones builtin skins via getAllSkins, resolves dark/light themes and topology modes', async () => {
      const { getAllSkins } = await import('../src/adapters/builtin-skins');
      const { resolveSkinThemeMode, resolveViewTopology } = await import('../src/modules/skin-settings');

      const list1 = getAllSkins();
      const list2 = getAllSkins();
      expect(list1).toHaveLength(5);
      list1[0]!.name = 'mutated';
      expect(list2[0]!.name).not.toBe('mutated');

      expect(resolveSkinThemeMode({ id: 'cyber-dark', tokens: {} })).toBe('dark');
      expect(resolveSkinThemeMode({ id: 'default-light', tokens: { '--bg': '#ffffff' } })).toBe('light');

      const astrolabe = list2.find((s) => s.id === 'astrolabe-compass');
      const scrapbook = list2.find((s) => s.id === 'parchment-scrapbook');
      expect(resolveViewTopology(astrolabe?.manifest, 'month')).toBe('radial_ring');
      expect(resolveViewTopology(scrapbook?.manifest, 'month')).toBe('free_board');
      expect(resolveViewTopology(undefined, 'month')).toBe('linear_grid');
    });

    it('imports valid custom skin JSON and rejects unsafe CSS with rollback', async () => {
      const listeners: Record<string, any> = {};
      const storeMap = new Map<string, string>();
      const makeEl = (id = '', tag = 'div'): any => {
        const attrs: Record<string, string> = {};
        const el: any = {
          id,
          tagName: tag.toUpperCase(),
          className: '',
          textContent: '',
          value: '',
          style: { setProperty: vi.fn(), removeProperty: vi.fn(), display: '' },
          classList: { add: vi.fn(), remove: vi.fn(), toggle: vi.fn(), contains: vi.fn(() => false) },
          children: [],
          attributes: attrs,
          dataset: {},
          setAttribute: (k: string, v: string) => { attrs[k] = v; },
          getAttribute: (k: string) => attrs[k] ?? null,
          removeAttribute: (k: string) => { delete attrs[k]; },
          appendChild: (c: any) => { el.children.push(c); return c; },
          replaceChildren: (...c: any[]) => { el.children = [...c]; },
          addEventListener: (ev: string, fn: any) => { listeners[`${id}:${ev}`] = fn; },
          querySelector: vi.fn(() => null),
          querySelectorAll: vi.fn(() => [])
        };
        return el;
      };
      const elements = new Map<string, any>();
      ['skin-store-error', 'blocko-canvas-viewport', 'skin-store-list', 'skin-store-modal', 'settings-modal'].forEach((id) => {
        elements.set(id, makeEl(id));
      });
      const rootEl = makeEl('html', 'html');
      vi.stubGlobal('localStorage', {
        getItem: (k: string) => storeMap.get(k) ?? null,
        setItem: (k: string, v: string) => { storeMap.set(k, v); },
        removeItem: (k: string) => { storeMap.delete(k); }
      });
      vi.stubGlobal('document', {
        documentElement: rootEl,
        head: makeEl('head', 'head'),
        createElement: (tag: string) => makeEl('', tag),
        getElementById: (id: string) => elements.get(id) ?? null,
        querySelectorAll: () => []
      });

      const { initDesktopSkinStore } = await import('../src/modules/skin-settings');
      const ctx: any = {
        currentYear: 2026,
        currentMonth: 9,
        currentDay: 24,
        currentView: 'month',
        selectedDateKey: '2026-09-24',
        expandedWeekDayKey: null,
        events: [],
        editingEventId: null,
        activePreview: null
      };

      const store = initDesktopSkinStore(ctx, vi.fn());
      const bad = store.importCustomSkinJson(
        JSON.stringify({ id: 'evil-theme', name: 'Evil', css_override: 'body { background: expression(alert(1)); }' })
      );
      expect(bad.ok).toBe(false);
      expect(ctx.activeSkinId).toBe('default-light');
      expect(elements.get('skin-store-error')?.style.display).toBe('block');

      const good = store.importCustomSkinJson(
        JSON.stringify({
          id: 'custom-obsidian',
          name: 'Obsidian',
          version: '1.0.0',
          author: 'Tester',
          minAppVersion: '0.1.0',
          tokens: { '--bg': '#090d16', '--text-main': '#f8fafc', '--primary': '#38bdf8' },
          views: { month: { topology: { type: 'free_board' } } }
        })
      );
      expect(good.ok).toBe(true);
      expect(ctx.activeSkinId).toBe('custom-obsidian');
      expect(rootEl.getAttribute('data-theme')).toBe('dark');
      expect(rootEl.getAttribute('data-topology-type')).toBe('free_board');
      vi.unstubAllGlobals();
    });
  });
});

