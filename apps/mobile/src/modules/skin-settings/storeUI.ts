import { type DlcSkinItem, type DlcStoreManager } from '@blocko/ui';
import { CalendarExporter, SkinSecurityScanner } from '@blocko/core';
import { defaultLightSkin } from '../../adapters/builtin-skins';
import { apiRequest } from '../../config/api';
import { CalendarAppContext } from '../calendar-state';
import { wipeAllLocalData } from '../event-store';
import {
  BlockoAlarm,
  getDeviceBrandInfo,
  getPermissionDiagnostics,
  openAutoStartSetting,
  syncAllEventsToScheduler
} from '../services';
import { validateAndBuildCustomSkinItem } from './customSkins';
import { DOWNLOADED_SKINS_KEY, resolveViewTopology } from './helpers';

export interface RenderSkinListDeps {
  ctx: CalendarAppContext;
  dlcManager: DlcStoreManager;
  downloadedIds: Set<string>;
  skinList: HTMLElement | null;
  skinNoticeEl: HTMLElement | null;
  applyValidatedSkin: (skin: DlcSkinItem) => boolean;
  showStoreError: (msg: string | null) => void;
  onSkinOrDataChanged?: (() => void) | undefined;
}

export function renderSkinListCards(deps: RenderSkinListDeps) {
  const {
    ctx,
    dlcManager,
    downloadedIds,
    skinList,
    skinNoticeEl,
    applyValidatedSkin,
    showStoreError,
    onSkinOrDataChanged
  } = deps;
  if (!skinList) return;
  skinList.replaceChildren();
  const { available, notice } = dlcManager.getDisplaySkins();

  if (skinNoticeEl) {
    if (notice) {
      skinNoticeEl.replaceChildren();
      const strong = document.createElement('strong');
      strong.textContent = '离线提示: ';
      const span = document.createElement('span');
      span.textContent = notice;
      skinNoticeEl.appendChild(strong);
      skinNoticeEl.appendChild(span);
      skinNoticeEl.style.display = 'block';
    } else {
      skinNoticeEl.replaceChildren();
      skinNoticeEl.style.display = 'none';
    }
  }

  const currentState = dlcManager.getState();

  available.forEach((skin) => {
    const isApplied = currentState.activeSkinId === skin.id;
    const isDownloaded = skin.isDownloaded || downloadedIds.has(skin.id);
    const card = document.createElement('div');
    card.className = `m-skin-item ${isApplied ? 'active-skin' : ''}`;
    card.setAttribute('data-skin-card-id', skin.id);

    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'm-skin-thumb-wrap';
    const thumbImg = document.createElement('img');
    thumbImg.className = 'm-skin-thumb';
    thumbImg.alt = skin.name;
    try {
      SkinSecurityScanner.validateSafeUrl(skin.thumbnail);
      thumbImg.src = skin.thumbnail;
    } catch {
      thumbImg.src = defaultLightSkin.thumbnail;
    }
    thumbWrap.appendChild(thumbImg);

    const metaDiv = document.createElement('div');
    metaDiv.className = 'm-skin-meta';

    const nameDiv = document.createElement('div');
    nameDiv.className = 'm-skin-name';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = skin.name;
    nameDiv.appendChild(nameSpan);

    if (isApplied) {
      const appliedTag = document.createElement('span');
      appliedTag.className = 'm-skin-tag';
      appliedTag.textContent = '已装配';
      nameDiv.appendChild(appliedTag);
    }
    if (!isDownloaded) {
      const cloudTag = document.createElement('span');
      cloudTag.className = 'm-skin-tag m-skin-tag-cloud';
      cloudTag.textContent = '云端';
      nameDiv.appendChild(cloudTag);
    }

    const descDiv = document.createElement('div');
    descDiv.className = 'm-skin-desc';
    descDiv.textContent = skin.description;

    const topologyLabel = resolveViewTopology(skin.manifest, ctx.currentView || 'month');
    const authorDiv = document.createElement('div');
    authorDiv.className = 'm-skin-author';
    authorDiv.textContent = `${skin.author} · v${skin.version} · ${topologyLabel}`;

    metaDiv.appendChild(nameDiv);
    metaDiv.appendChild(descDiv);
    metaDiv.appendChild(authorDiv);

    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'm-skin-actions';
    actionsDiv.style.display = 'flex';
    actionsDiv.style.gap = '8px';

    if (!isDownloaded) {
      const downloadBtn = document.createElement('button');
      downloadBtn.className = 'm-btn m-btn-secondary m-btn-download';
      downloadBtn.textContent = '下载';
      downloadBtn.addEventListener('click', async () => {
        downloadBtn.disabled = true;
        downloadBtn.textContent = '下载中...';
        try {
          try {
            const res = await apiRequest<{ status: string; skin?: unknown }>(
              `/api/skins/${encodeURIComponent(skin.id)}/download`
            );
            if (res.ok && res.data?.skin) {
              const validatedRemote = validateAndBuildCustomSkinItem(res.data.skin);
              dlcManager.addSkin(validatedRemote);
            }
          } catch (netErr) {
            console.warn('[SkinStore] Server download fallback to local bundled package:', netErr);
          }

          await new Promise((resolve) => setTimeout(resolve, 300));
          dlcManager.markDownloaded(skin.id);
          downloadedIds.add(skin.id);
          localStorage.setItem(DOWNLOADED_SKINS_KEY, JSON.stringify(Array.from(downloadedIds)));
          renderSkinListCards(deps);
        } catch (e: unknown) {
          downloadBtn.disabled = false;
          downloadBtn.textContent = '重试';
          const msg = e instanceof Error ? e.message : '未知异常';
          showStoreError(`皮肤下载失败: ${msg}`);
        }
      });
      actionsDiv.appendChild(downloadBtn);
    } else {
      const applyBtn = document.createElement('button');
      applyBtn.className = `m-btn ${isApplied ? 'm-btn-ghost' : 'm-btn-primary'} m-btn-apply`;
      applyBtn.disabled = isApplied;
      applyBtn.textContent = isApplied ? '已生效' : '使用';
      applyBtn.addEventListener('click', () => {
        applyValidatedSkin(skin);
        renderSkinListCards(deps);
        onSkinOrDataChanged?.();
      });
      actionsDiv.appendChild(applyBtn);
    }

    card.appendChild(thumbWrap);
    card.appendChild(metaDiv);
    card.appendChild(actionsDiv);
    skinList.appendChild(card);
  });
}

function triggerFileDownload(content: string, mimeType: string, filename: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function bindSettingsModalAndDiagnostics(
  ctx: CalendarAppContext,
  settingsModal: HTMLElement | null,
  onSkinOrDataChanged?: () => void
) {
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
    triggerFileDownload(
      icsContent,
      'text/calendar;charset=utf-8',
      `blocko-mobile-calendar-${new Date().toISOString().split('T')[0]}.ics`
    );
  });

  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    const jsonContent = CalendarExporter.exportToJson({ events: ctx.events });
    triggerFileDownload(
      jsonContent,
      'application/json;charset=utf-8',
      `blocko-mobile-events-backup-${new Date().toISOString().split('T')[0]}.json`
    );
  });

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

      const descAutostart = document.getElementById('desc-perm-autostart');
      if (descAutostart && brandInfo.guideText) {
        descAutostart.textContent = brandInfo.guideText;
      }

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

  if (typeof MutationObserver !== 'undefined') {
    const settingsObserver = new MutationObserver(() => {
      if (settingsModal && settingsModal.style.display === 'flex') {
        refreshDiagnostics();
      }
    });
    if (settingsModal) {
      settingsObserver.observe(settingsModal, { attributes: true, attributeFilter: ['style'] });
    }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('focus', () => {
      if (settingsModal && settingsModal.style.display === 'flex') {
        refreshDiagnostics();
      }
    });
  }

  document.getElementById('btn-wipe-data')?.addEventListener('click', async () => {
    const confirmed = confirm('确定要物理擦除移动端本地所有日程与配置数据吗？此操作无法撤销！');
    if (!confirmed) return;
    try {
      await wipeAllLocalData();
      ctx.events = [];
      syncAllEventsToScheduler([]);
      if (settingsModal) settingsModal.style.display = 'none';
      onSkinOrDataChanged?.();
      alert('本地数据已物理粉碎擦除，应用已恢复初始状态。');
    } catch (err) {
      console.error('[DataPrivacy] Failed to shred mobile local data:', err);
      alert('本地数据擦除过程中发生异常，请重试。');
    }
  });
}
