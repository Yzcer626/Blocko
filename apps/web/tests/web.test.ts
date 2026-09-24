import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WebNotificationAdapter } from '../src/adapters/web-notification.adapter';
import { WebWindowAdapter } from '../src/adapters/web-window.adapter';

describe('Web PWA Adapters (CP 5.1)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('WebNotificationAdapter', () => {
    it('schedules notification and executes in-app banner callback when due', async () => {
      const bannerMock = vi.fn();
      const scheduler = new WebNotificationAdapter({
        enableAudio: false,
        onInAppBanner: bannerMock
      });

      const futureTime = Date.now() + 5000;
      await scheduler.schedule({
        id: 'notif-1',
        title: '会议提醒',
        body: '项目周会即将开始',
        triggerTimestamp: futureTime
      });

      const pending = await scheduler.getPending();
      expect(pending).toHaveLength(1);
      expect(pending[0]?.id).toBe('notif-1');

      // Advance clock
      vi.advanceTimersByTime(5000);

      expect(bannerMock).toHaveBeenCalledTimes(1);
      expect(bannerMock).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'notif-1',
          title: '会议提醒'
        })
      );

      const afterTriggerPending = await scheduler.getPending();
      expect(afterTriggerPending).toHaveLength(0);
    });

    it('cancels scheduled notification properly', async () => {
      const bannerMock = vi.fn();
      const scheduler = new WebNotificationAdapter({
        enableAudio: false,
        onInAppBanner: bannerMock
      });

      await scheduler.schedule({
        id: 'notif-to-cancel',
        title: '测试提醒',
        body: '将被取消',
        triggerTimestamp: Date.now() + 10000
      });

      expect(await scheduler.getPending()).toHaveLength(1);

      await scheduler.cancel('notif-to-cancel');
      expect(await scheduler.getPending()).toHaveLength(0);

      vi.advanceTimersByTime(15000);
      expect(bannerMock).not.toHaveBeenCalled();
    });

    it('cancels all scheduled notifications', async () => {
      const scheduler = new WebNotificationAdapter({ enableAudio: false });
      await scheduler.batchSchedule([
        { id: '1', title: 'A', body: '', triggerTimestamp: Date.now() + 1000 },
        { id: '2', title: 'B', body: '', triggerTimestamp: Date.now() + 2000 }
      ]);

      expect(await scheduler.getPending()).toHaveLength(2);
      await scheduler.cancelAll();
      expect(await scheduler.getPending()).toHaveLength(0);
    });
  });

  describe('WebWindowAdapter', () => {
    it('toggles window mode and tracks visibility state', async () => {
      const windowService = new WebWindowAdapter();
      await windowService.setMode('mini-widget');
      // No throw on setAlwaysOnTop, minimize
      await windowService.setAlwaysOnTop(true);
      await windowService.minimize();
      const isVisible = await windowService.isVisible();
      expect(typeof isVisible).toBe('boolean');
    });
  });

  describe('Built-in Skins Compliance with SKIN_PROTOCOL_SPEC v4.7', () => {
    it('validates that all 4 default skins strictly adhere to SkinManifestSchema', async () => {
      const { BUILTIN_SKINS } = await import('../src/adapters/builtin-skins');
      const { SkinManifestSchema } = await import('@blocko/core');

      expect(BUILTIN_SKINS).toHaveLength(4);

      const skinIds = BUILTIN_SKINS.map((s) => s.id);
      expect(skinIds).toEqual(['default-light', 'cyber-dark', 'morandi-nature', 'parchment-scrapbook']);

      for (const skin of BUILTIN_SKINS) {
        expect(skin.manifest).toBeDefined();
        if (!skin.manifest) continue;
        const manifest = skin.manifest;

        // Validate manifest against schema
        const parsed = SkinManifestSchema.safeParse(manifest);
        expect(parsed.success, `Skin ${skin.id} failed schema validation: ${parsed.error?.message}`).toBe(true);

        // Version should be 4.7.0
        expect(manifest.version).toBe('4.7.0');

        // Check view previews
        const monthPreview = manifest.views?.month?.preview;
        expect(monthPreview, `Skin ${skin.id} missing views.month.preview`).toBeDefined();
        expect(monthPreview?.day_preview?.trigger).toBe('click');
        expect(monthPreview?.day_preview?.anchor_mode).toBe('viewport_dock');
        expect(monthPreview?.day_preview?.teleport).toBe(true);
        expect(monthPreview?.day_preview?.animation).toBeDefined();

        const yearPreview = manifest.views?.year?.preview;
        expect(yearPreview, `Skin ${skin.id} missing views.year.preview`).toBeDefined();
        expect(yearPreview?.month_preview?.trigger).toBe('click');
        expect(yearPreview?.month_preview?.anchor_mode).toBe('viewport_dock');
        expect(yearPreview?.month_preview?.teleport).toBe(true);
        expect(yearPreview?.month_preview?.animation).toBeDefined();

        // Check CSS override & @keyframes animation definition
        expect(manifest.css_override).toBeDefined();
        expect(manifest.css_override).toContain('@keyframes');
        expect(manifest.css_override).toContain('.blocko-global-preview-host');
      }
    });

    it('ensures each skin declares its own unique animation and visual identity', async () => {
      const { BUILTIN_SKINS } = await import('../src/adapters/builtin-skins');

      const animations = BUILTIN_SKINS.map((s) => s.manifest?.views?.month?.preview?.day_preview?.animation);
      const uniqueAnimations = new Set(animations);
      expect(uniqueAnimations.size).toBe(4);
      expect(animations).toEqual([
        'default-dock-slide-in',
        'cyber-dock-glow-slide',
        'morandi-dock-gentle-slide',
        'parchment-dock-unfold'
      ]);
    });
  });
});
