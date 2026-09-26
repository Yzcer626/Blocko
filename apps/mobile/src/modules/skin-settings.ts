import { DlcStoreManager, DesignTokensInjector } from '@blocko/ui';
import { CalendarExporter } from '@blocko/core';
import { BUILTIN_SKINS } from '../adapters/builtin-skins';
import { CalendarAppContext } from './calendar-state';
import { STORAGE_KEY } from './event-store';
import {
  BlockoAlarm,
  getDeviceBrandInfo,
  getPermissionDiagnostics,
  openAutoStartSetting,
  syncAllEventsToScheduler
} from './services';

export function applyMobileSkinCssOverride(cssOverride?: string) {
  let styleEl = document.getElementById('blocko-skin-css') as HTMLStyleElement;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'blocko-skin-css';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = cssOverride || '';
}

export function initMobileSkinStore(
  ctx: CalendarAppContext,
  onSkinOrDataChanged?: () => void
) {
  const dlcManager = new DlcStoreManager(BUILTIN_SKINS, navigator.onLine);
  const tokensInjector = new DesignTokensInjector();

  const SKIN_STORAGE_KEY = 'blocko_mobile_active_skin_id';
  const savedSkinId = localStorage.getItem(SKIN_STORAGE_KEY) || 'default-light';
  const initialSkin = BUILTIN_SKINS.find((s) => s.id === savedSkinId) || BUILTIN_SKINS[0]!;

  ctx.activeSkinId = initialSkin.id;
  dlcManager.setActiveSkin(initialSkin.id);
  tokensInjector.applyTokens(initialSkin.tokens);
  applyMobileSkinCssOverride(initialSkin.manifest?.css_override);
  document.documentElement.setAttribute('data-skin', initialSkin.id);
  document.documentElement.setAttribute('data-theme', initialSkin.id === 'cyber-dark' ? 'dark' : 'light');

  const skinModal = document.getElementById('m-skin-modal') as HTMLElement;
  const skinList = document.getElementById('m-skin-list') as HTMLElement;
  const settingsModal = document.getElementById('settings-modal') as HTMLElement;

  function renderMobileSkinList() {
    if (!skinList) return;
    skinList.innerHTML = '';
    const { available } = dlcManager.getDisplaySkins();
    const currentState = dlcManager.getState();

    available.forEach((skin) => {
      const isApplied = currentState.activeSkinId === skin.id;
      const card = document.createElement('div');
      card.className = `m-skin-item ${isApplied ? 'active-skin' : ''}`;

      card.innerHTML = `
        <div class="m-skin-thumb-wrap">
          <img class="m-skin-thumb" alt="${skin.name}" />
        </div>
        <div class="m-skin-meta">
          <div class="m-skin-name">
            <span>${skin.name}</span>
            ${isApplied ? '<span class="m-skin-tag">已装配</span>' : ''}
          </div>
          <div class="m-skin-desc">${skin.description}</div>
        </div>
        <button class="m-btn ${isApplied ? 'm-btn-ghost' : 'm-btn-primary'} m-btn-apply" ${isApplied ? 'disabled' : ''}>
          ${isApplied ? '已生效' : '使用'}
        </button>
      `;

      const thumbImg = card.querySelector('.m-skin-thumb') as HTMLImageElement;
      if (thumbImg) {
        thumbImg.src = skin.thumbnail;
      }

      const applyBtn = card.querySelector('.m-btn-apply') as HTMLButtonElement;
      applyBtn?.addEventListener('click', () => {
        tokensInjector.clearTokens();
        tokensInjector.applyTokens(skin.tokens);
        applyMobileSkinCssOverride(skin.manifest?.css_override);
        dlcManager.setActiveSkin(skin.id);
        ctx.activeSkinId = skin.id;
        localStorage.setItem(SKIN_STORAGE_KEY, skin.id);
        document.documentElement.setAttribute('data-skin', skin.id);
        document.documentElement.setAttribute('data-theme', skin.id === 'cyber-dark' ? 'dark' : 'light');
        renderMobileSkinList();
        onSkinOrDataChanged?.();
      });

      skinList.appendChild(card);
    });
  }

  document.getElementById('m-btn-skin')?.addEventListener('click', () => {
    dlcManager.setOnline(navigator.onLine);
    renderMobileSkinList();
    if (skinModal) skinModal.style.display = 'flex';
  });

  document.getElementById('m-btn-skin-close')?.addEventListener('click', () => {
    if (skinModal) skinModal.style.display = 'none';
  });

  skinModal?.addEventListener('click', (e) => {
    if (e.target === skinModal) {
      skinModal.style.display = 'none';
    }
  });

  // Settings & Data Privacy Modal bindings
  document.getElementById('m-btn-settings')?.addEventListener('click', () => {
    if (settingsModal) settingsModal.style.display = 'flex';
  });

  document.getElementById('btn-settings-modal-close')?.addEventListener('click', () => {
    if (settingsModal) settingsModal.style.display = 'none';
  });

  settingsModal?.addEventListener('click', (e) => {
    if (e.target === settingsModal) {
      settingsModal.style.display = 'none';
    }
  });

  document.getElementById('btn-export-ics')?.addEventListener('click', () => {
    const icsContent = CalendarExporter.exportToIcs(ctx.events);
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blocko-mobile-calendar-${new Date().toISOString().split('T')[0]}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    const jsonContent = CalendarExporter.exportToJson({ events: ctx.events });
    const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blocko-mobile-events-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // ==========================================
  // 提醒防漏检 / 权限自检诊断模块交互
  // ==========================================
  async function refreshDiagnostics() {
    try {
      const [brandInfo, diag] = await Promise.all([
        getDeviceBrandInfo(),
        getPermissionDiagnostics()
      ]);

      const badgeEl = document.getElementById('m-diag-device-badge');
      if (badgeEl) {
        badgeEl.textContent = brandInfo.displayName;
      }

      // Notification perm
      const dotNotify = document.getElementById('dot-perm-notify');
      const statusNotify = document.getElementById('status-perm-notify');
      const btnFixNotify = document.getElementById('btn-fix-perm-notify') as HTMLButtonElement | null;
      if (diag.notificationsEnabled) {
        dotNotify?.classList.add('ok');
        dotNotify?.classList.remove('warn', 'error');
        if (statusNotify) statusNotify.textContent = '已开启 (正常)';
        if (btnFixNotify) {
          btnFixNotify.textContent = '已开启';
          btnFixNotify.disabled = true;
        }
      } else {
        dotNotify?.classList.add('warn');
        dotNotify?.classList.remove('ok');
        if (statusNotify) statusNotify.textContent = '未开启 (无提醒)';
        if (btnFixNotify) {
          btnFixNotify.textContent = '去开启通知';
          btnFixNotify.disabled = false;
        }
      }

      // Battery whitelist
      const dotBattery = document.getElementById('dot-perm-battery');
      const statusBattery = document.getElementById('status-perm-battery');
      const btnFixBattery = document.getElementById('btn-fix-perm-battery') as HTMLButtonElement | null;
      if (diag.batteryOptimizationsIgnored) {
        dotBattery?.classList.add('ok');
        dotBattery?.classList.remove('warn', 'error');
        if (statusBattery) statusBattery.textContent = '已加白 (高可靠)';
        if (btnFixBattery) {
          btnFixBattery.textContent = '已加白';
          btnFixBattery.disabled = true;
        }
      } else {
        dotBattery?.classList.add('warn');
        dotBattery?.classList.remove('ok');
        if (statusBattery) statusBattery.textContent = '受省电限制';
        if (btnFixBattery) {
          btnFixBattery.textContent = '一键申请加白';
          btnFixBattery.disabled = false;
        }
      }

      // Autostart guide
      const descAutostart = document.getElementById('desc-perm-autostart');
      if (descAutostart && brandInfo.guideText) {
        descAutostart.textContent = brandInfo.guideText;
      }

      // RTC alarms
      const statusRtc = document.getElementById('status-perm-rtc');
      if (statusRtc) {
        statusRtc.textContent = `${diag.pendingAlarmsCount} 个待响闹钟`;
      }
    } catch (err) {
      console.warn('[Diagnostics] Failed refreshing diagnostics:', err);
    }
  }

  document.getElementById('btn-fix-perm-notify')?.addEventListener('click', async () => {
    await BlockoAlarm.openNotificationSettings();
  });

  document.getElementById('btn-fix-perm-battery')?.addEventListener('click', async () => {
    await BlockoAlarm.requestIgnoreBatteryOptimizations();
    setTimeout(refreshDiagnostics, 1200);
  });

  document.getElementById('btn-fix-perm-autostart')?.addEventListener('click', async () => {
    await openAutoStartSetting();
  });

  document.getElementById('btn-resync-alarms')?.addEventListener('click', () => {
    syncAllEventsToScheduler(ctx.events);
    alert('已根据最新日程重新向系统硬件 RTC 注册所有未来闹钟！');
    setTimeout(refreshDiagnostics, 400);
  });

  const settingsObserver = new MutationObserver(() => {
    if (settingsModal && settingsModal.style.display === 'flex') {
      refreshDiagnostics();
    }
  });
  if (settingsModal) {
    settingsObserver.observe(settingsModal, { attributes: true, attributeFilter: ['style'] });
  }

  window.addEventListener('focus', () => {
    if (settingsModal && settingsModal.style.display === 'flex') {
      refreshDiagnostics();
    }
  });

  document.getElementById('btn-wipe-data')?.addEventListener('click', () => {
    const confirmed = confirm('确定要物理擦除移动端本地所有日程与配置数据吗？此操作无法撤销！');
    if (!confirmed) return;
    localStorage.removeItem(STORAGE_KEY);
    ctx.events = [];
    if (settingsModal) settingsModal.style.display = 'none';
    onSkinOrDataChanged?.();
    alert('本地数据已物理粉碎擦除，应用已恢复初始状态。');
  });

  return {
    dlcManager,
    tokensInjector,
    isSkinModalOpen: () => skinModal?.style.display === 'flex',
    closeSkinModal: () => { if (skinModal) skinModal.style.display = 'none'; },
    isSettingsModalOpen: () => settingsModal?.style.display === 'flex',
    closeSettingsModal: () => { if (settingsModal) settingsModal.style.display = 'none'; }
  };
}
