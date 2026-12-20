import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TauriNotificationAdapter } from '../src/adapters/tauri-notify.adapter';
import { TAURI_DESKTOP_EVENTS, TauriWindowAdapter } from '../src/adapters/tauri-window.adapter';
import { authState } from '../src/modules/auth-state';
import { bindReminderActivation } from '../src/modules/reminder-activation';
import type { CalendarAppContext } from '../src/modules/calendar-state';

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

  describe('TauriNotificationAdapter & Windows scheduled toasts', () => {
    it('opens the active occurrence by ID and rejects its excluded time on a later activation', async () => {
      const start = new Date(2026, 11, 3, 14).getTime();
      const next = new Date(2026, 11, 10, 14).getTime();
      const event = {
        id: 'ccebc578-5765-4d28-9498-e07e598c520c', title: '同名日程', start_timestamp: start,
        end_timestamp: start + 3_600_000, rrule: 'FREQ=WEEKLY;COUNT=3', is_all_day: false,
        status: 'CONFIRMED' as const, is_deleted: 0 as const, created_at: start, updated_at: start,
        category_id: 'work', reminders: []
      };
      const state: CalendarAppContext = {
        currentYear: 2026, currentMonth: 1, currentDay: 1, currentView: 'week', selectedDateKey: '2026-01-01',
        expandedWeekDayKey: null, editingEventId: null, events: [{ ...event, id: 'other' }, event]
      };
      const win = Object.assign(new EventTarget(), {
        __TAURI_INTERNALS__: { invoke: vi.fn().mockResolvedValue({ eventId: event.id, occurrenceStart: next }) }
      });
      const open = vi.fn();
      vi.stubGlobal('window', win);
      try {
        bindReminderActivation(state, Promise.resolve(), open);
        await vi.waitFor(() => expect(open).toHaveBeenCalledWith(expect.objectContaining({
          eventId: event.id, occurrence: expect.objectContaining({ start_timestamp: next })
        })));
        expect(state.selectedDateKey).toBe('2026-12-10');
        state.events[1]!.recurrence = { excluded_starts: [next] };
        win.dispatchEvent(new Event('blocko-reminder-open'));
        await vi.waitFor(() => expect(win.__TAURI_INTERNALS__.invoke).toHaveBeenCalledTimes(2));
        expect(open).toHaveBeenCalledTimes(1);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('sends the target and deadline to Windows once without a duplicate WebView timer', async () => {
      const adapter = new TauriNotificationAdapter(mockIpc);
      const futureTimestamp = Date.now() + 60000;

      const notification = {
        id: 'event-win-1',
        title: '产品发布会',
        body: 'Windows 桌面端正式发版',
        triggerTimestamp: futureTimestamp,
        extra: { eventId: 'ccebc578-5765-4d28-9498-e07e598c520c', occurrenceStart: futureTimestamp + 60000 }
      };
      await adapter.schedule(notification);

      expect(mockIpc.invoke).toHaveBeenCalledWith('register_scheduled_task', { notification });

      const pending = await adapter.getPending();
      expect(pending).toHaveLength(1);
      expect(pending[0]?.id).toBe('event-win-1');

      vi.advanceTimersByTime(60000);
      expect(mockIpc.invoke).toHaveBeenCalledTimes(1);
      expect(await adapter.getPending()).toHaveLength(0);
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

      await adapter.setMode('standard');
      expect(await adapter.isVisible()).toBe(true);

      await adapter.close();
      expect(await adapter.isVisible()).toBe(false);
      expect(mockIpc.invoke).toHaveBeenCalledWith('close_window');
    });

    it('matches all Rust Tauri IPC commands, tray actions, and global hotkey registration', () => {
      const mainRs = readFileSync(resolve(__dirname, '../src-tauri/src/main.rs'), 'utf-8');
      const remindersRs = readFileSync(resolve(__dirname, '../src-tauri/src/reminders.rs'), 'utf-8');
      const cargoToml = readFileSync(resolve(__dirname, '../src-tauri/Cargo.toml'), 'utf-8');

      // Every command invoked by TauriWindowAdapter & TauriNotificationAdapter must be defined and registered
      const requiredCommands = [
        'switch_window_mode',
        'set_always_on_top',
        'minimize_to_tray',
        'close_window',
        'register_scheduled_task',
        'cancel_scheduled_task',
        'clear_scheduled_reminders',
        'take_reminder_activation'
      ];
      for (const cmd of requiredCommands) {
        expect(mainRs + remindersRs).toMatch(new RegExp(`fn\\s+${cmd}\\s*\\(`));
      }

      const handlerBlockMatch = mainRs.match(/tauri::generate_handler!\[([\s\S]*?)\]/);
      expect(handlerBlockMatch).not.toBeNull();
      const handlerBlock = handlerBlockMatch![1];
      for (const cmd of requiredCommands) {
        expect(handlerBlock).toContain(cmd);
      }

      // Tray menu "today" and "new" actions must emit matching events
      expect(mainRs).toContain('"today" =>');
      expect(mainRs).toContain('"new" =>');
      expect(mainRs).toContain(TAURI_DESKTOP_EVENTS.TRAY_TODAY);
      expect(mainRs).toContain(TAURI_DESKTOP_EVENTS.TRAY_NEW);
      expect(mainRs).toContain(TAURI_DESKTOP_EVENTS.QUICK_CAPTURE);

      // Global hotkey Super+Alt+C (Win+Alt+C) via tauri-plugin-global-shortcut
      expect(cargoToml).toContain('tauri-plugin-global-shortcut');
      expect(mainRs).toContain('Modifiers::SUPER | Modifiers::ALT');
      expect(mainRs).toContain('Code::KeyC');
      expect(mainRs).toContain('global_shortcut().register');
    });
  });

  describe('Desktop AuthState 5xx & Offline Resilience', () => {
    it('preserves local session on 5xx / network errors and clears only on 401', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const store = new Map<string, string>();
      vi.stubGlobal('localStorage', {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); }
      });

      const mockFetch = vi.fn();
      vi.stubGlobal('fetch', mockFetch);
      authState.logout();

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          token: 'desktop-jwt-token',
          user: { id: 'du-1', phone: '13800138000', nickname: '桌面用户', avatar: null, createdAt: Date.now() }
        })
      });
      await authState.loginWithPassword('13800138000', 'pass123');
      expect(authState.getState().isAuthenticated).toBe(true);

      // 503 server error preserves session
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => ({ error: 'Service Unavailable' })
      });
      const after503 = await authState.checkAuth();
      expect(after503?.id).toBe('du-1');
      expect(authState.getState().isAuthenticated).toBe(true);
      expect(authState.getState().token).toBe('desktop-jwt-token');
      expect(store.get('blocko_auth_token_v1')).toBe('desktop-jwt-token');

      // Network failure preserves session
      mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      const afterOffline = await authState.checkAuth();
      expect(afterOffline?.id).toBe('du-1');
      expect(authState.getState().isAuthenticated).toBe(true);

      // 401 clears session
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: 'Unauthorized' })
      });
      const after401 = await authState.checkAuth();
      expect(after401).toBeNull();
      expect(authState.getState().isAuthenticated).toBe(false);
      expect(authState.getState().token).toBeNull();
      expect(store.get('blocko_auth_token_v1')).toBeUndefined();

      warnSpy.mockRestore();
      vi.unstubAllGlobals();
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

