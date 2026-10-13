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

});

