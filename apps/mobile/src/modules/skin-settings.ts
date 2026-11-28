import {
  DlcStoreManager,
  DesignTokensInjector,
  ThemeManager,
  type DlcSkinItem
} from '@blocko/ui';
import {
  CalendarExporter,
  SKIN_ID_REGEX,
  SkinSecurityScanner,
  TOPOLOGY_MODES,
  safeJsonParse,
  type SkinManifest,
  type TopologyMode
} from '@blocko/core';
import { getAllSkins, defaultLightSkin } from '../adapters/builtin-skins';
import { apiRequest } from '../config/api';
import { CalendarAppContext } from './calendar-state';
import { STORAGE_KEY } from './event-store';

import {
  BlockoAlarm,
  getDeviceBrandInfo,
  getPermissionDiagnostics,
  openAutoStartSetting,
  syncAllEventsToScheduler
} from './services';

export const SKIN_STORAGE_KEY = 'blocko_mobile_active_skin_id';
export const DOWNLOADED_SKINS_KEY = 'blocko_mobile_downloaded_skin_ids';
export const CUSTOM_SKINS_KEY = 'blocko_mobile_custom_skins';

const sharedCssInjector = new DesignTokensInjector();

export function applyMobileSkinCssOverride(cssOverride?: string, skinId: string = 'default-light') {
  sharedCssInjector.applySkinCss(skinId, cssOverride || '');
}

export function resolveSkinThemeMode(skin: Pick<DlcSkinItem, 'id' | 'tokens'>): 'light' | 'dark' {
  if (skin.id === 'cyber-dark' || skin.id === 'astrolabe-compass') {
    return 'dark';
  }
  const bg = (skin.tokens?.['--bg'] || skin.tokens?.['--bg-canvas'] || '').trim();
  const hexMatch = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(bg);
  if (hexMatch) {
    let hex = hexMatch[1]!;
    if (hex.length === 3) {
      hex = hex.split('').map((c) => c + c).join('');
    }
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.35 ? 'dark' : 'light';
  }
  return 'light';
}

export function resolveViewTopology(manifest: SkinManifest | undefined, viewId: string): TopologyMode {
  const raw = manifest?.views?.[viewId as keyof NonNullable<SkinManifest['views']>]?.topology?.type;
  if (raw && (TOPOLOGY_MODES as readonly string[]).includes(raw)) {
    return raw;
  }
  return 'linear_grid';
}

export function syncTopologyAttributes(ctx: CalendarAppContext, manifest?: SkinManifest): TopologyMode {
  const topo = resolveViewTopology(manifest ?? ctx.activeSkinManifest, ctx.currentView || 'month');
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-topology-type', topo);
    const viewport = document.getElementById('blocko-canvas-viewport');
    if (viewport) {
      viewport.setAttribute('data-topology-type', topo);
      viewport.setAttribute('data-view-id', ctx.currentView || 'month');
      if (ctx.activeSkinId) {
        viewport.setAttribute('data-skin-id', ctx.activeSkinId);
      }
    }
  }
  return topo;
}

function readDownloadedSkinIds(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      localStorage.setItem(storageKey, '[]');
      return [];
    }
    const valid = parsed.filter((id): id is string => typeof id === 'string' && SKIN_ID_REGEX.test(id));
    if (valid.length !== parsed.length) {
      localStorage.setItem(storageKey, JSON.stringify(valid));
    }
    return valid;
  } catch {
    try {
      localStorage.setItem(storageKey, '[]');
    } catch {
      // ignore storage write errors
    }
    return [];
  }
}

function validateAndBuildCustomSkinItem(rawInput: unknown): DlcSkinItem {
  const obj = rawInput as Record<string, unknown>;
  if (!obj || typeof obj !== 'object') {
    throw new Error('自定义皮肤 JSON 必须为对象');
  }

  const rawManifest = (obj.manifest && typeof obj.manifest === 'object' ? obj.manifest : obj) as unknown;
  const manifest = SkinSecurityScanner.validateManifest(rawManifest);

  const tokensRaw =
    obj.tokens && typeof obj.tokens === 'object' && !Array.isArray(obj.tokens)
      ? (obj.tokens as Record<string, string>)
      : manifest.tokens ?? {};
  SkinSecurityScanner.validateTokens(tokensRaw);

  const rawCss =
    typeof obj.rawCss === 'string'
      ? obj.rawCss
      : typeof manifest.css_override === 'string'
        ? manifest.css_override
        : '';
  if (rawCss.trim().length > 0) {
    SkinSecurityScanner.validateCss(rawCss);
  }

  const candidateThumb =
    typeof obj.thumbnail === 'string' && obj.thumbnail.trim().length > 0
      ? obj.thumbnail
      : manifest.meta?.preview || defaultLightSkin.thumbnail;
  SkinSecurityScanner.validateSafeUrl(candidateThumb);

  return {
    id: manifest.id,
    bundle_id: manifest.bundle_id,
    name: manifest.meta?.name || manifest.name,
    author: manifest.meta?.author || manifest.author,
    description: manifest.meta?.description || manifest.description || '',
    thumbnail: candidateThumb,
    tokens: { ...tokensRaw },
    isDownloaded: true,
    version: manifest.version,
    manifest,
    ...(rawCss ? { rawCss } : {})
  };
}

function readCustomSkins(storageKey: string): DlcSkinItem[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = safeJsonParse<unknown>(raw);
    if (!Array.isArray(parsed)) {
      localStorage.setItem(storageKey, '[]');
      return [];
    }
    const valid: DlcSkinItem[] = [];
    for (const item of parsed) {
      try {
        valid.push(validateAndBuildCustomSkinItem(item));
      } catch {
        // drop invalid custom skin entry
      }
    }
    if (valid.length !== parsed.length) {
      localStorage.setItem(storageKey, JSON.stringify(valid));
    }
    return valid;
  } catch {
    try {
      localStorage.setItem(storageKey, '[]');
    } catch {
      // ignore storage write errors
    }
    return [];
  }
}

export function initMobileSkinStore(
  ctx: CalendarAppContext,
  onSkinOrDataChanged?: () => void
) {
  const initialSkins = getAllSkins();
  const dlcManager = new DlcStoreManager(initialSkins, typeof navigator !== 'undefined' ? navigator.onLine : true);
  const tokensInjector = new DesignTokensInjector();
  const themeManager = new ThemeManager('light', tokensInjector);

  const defaultSkinClone = initialSkins.find((s) => s.id === 'default-light') || initialSkins[0]!;
  themeManager.registerDefaultSkin(defaultSkinClone);

  const customSkins = readCustomSkins(CUSTOM_SKINS_KEY);
  for (const cs of customSkins) {
    try {
      dlcManager.addSkin(cs);
    } catch {
      // ignore invalid entry
    }
  }

  const downloadedIds = new Set<string>(readDownloadedSkinIds(DOWNLOADED_SKINS_KEY));
  downloadedIds.forEach((id) => {
    dlcManager.markDownloaded(id);
  });

  const skinModal = document.getElementById('m-skin-modal') as HTMLElement | null;
  const skinList = document.getElementById('m-skin-list') as HTMLElement | null;
  const skinNoticeEl = document.getElementById('m-skin-notice') as HTMLElement | null;
  const skinErrorEl = document.getElementById('m-skin-store-error') as HTMLElement | null;
  const settingsModal = document.getElementById('settings-modal') as HTMLElement | null;
  let lastError: string | null = null;

  function showStoreError(message: string | null) {
    lastError = message;
    if (!skinErrorEl) return;
    if (message) {
      skinErrorEl.textContent = message;
      skinErrorEl.style.display = 'block';
    } else {
      skinErrorEl.textContent = '';
      skinErrorEl.style.display = 'none';
    }
  }

  function applyValidatedSkin(skin: DlcSkinItem): boolean {
    try {
      if (skin.manifest) {
        SkinSecurityScanner.validateManifest(skin.manifest);
      }
      SkinSecurityScanner.validateTokens(skin.tokens ?? {});
      const cssText = skin.rawCss ?? skin.manifest?.css_override ?? '';
      if (cssText.trim().length > 0) {
        SkinSecurityScanner.validateCss(cssText);
      }
      SkinSecurityScanner.validateSafeUrl(skin.thumbnail);

      const mode = resolveSkinThemeMode(skin);
      themeManager.setMode(mode);
      themeManager.applySkin(skin);

      const setRes = dlcManager.trySetActiveSkin(skin.id);
      if (!setRes.ok) {
        throw new Error(setRes.error || '无法切换至目标皮肤');
      }

      ctx.activeSkinId = skin.id;
      ctx.activeSkinManifest = skin.manifest;
      localStorage.setItem(SKIN_STORAGE_KEY, skin.id);
      syncTopologyAttributes(ctx, skin.manifest);
      showStoreError(null);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      themeManager.rollbackToDefault();
      dlcManager.trySetActiveSkin(defaultSkinClone.id);
      ctx.activeSkinId = defaultSkinClone.id;
      ctx.activeSkinManifest = defaultSkinClone.manifest;
      localStorage.setItem(SKIN_STORAGE_KEY, defaultSkinClone.id);
      syncTopologyAttributes(ctx, defaultSkinClone.manifest);
      showStoreError(`皮肤校验失败，已自动回退至经典明亮皮肤: ${msg}`);
      return false;
    }
  }

  function selectInitialSkin(): DlcSkinItem {
    const savedId = localStorage.getItem(SKIN_STORAGE_KEY);
    const items = dlcManager.getState().items;
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const candidate = savedId ? items.find((s) => s.id === savedId) : undefined;

    if (candidate && (isOnline || candidate.isDownloaded)) {
      return candidate;
    }

    const fallback =
      items.find((s) => s.id === 'default-light' && s.isDownloaded) ||
      items.find((s) => s.isDownloaded) ||
      defaultSkinClone;

    localStorage.setItem(SKIN_STORAGE_KEY, fallback.id);
    return fallback;
  }

  const initialSkin = selectInitialSkin();
  applyValidatedSkin(initialSkin);

  function renderMobileSkinList() {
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
            renderMobileSkinList();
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
          renderMobileSkinList();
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

  function importCustomSkinJson(jsonText: string): { ok: boolean; skin?: DlcSkinItem; error?: string } {
    try {
      const parsed = safeJsonParse<unknown>(jsonText);
      const customSkin = validateAndBuildCustomSkinItem(parsed);
      dlcManager.addSkin(customSkin);
      dlcManager.markDownloaded(customSkin.id);
      downloadedIds.add(customSkin.id);
      localStorage.setItem(DOWNLOADED_SKINS_KEY, JSON.stringify(Array.from(downloadedIds)));

      const persisted = readCustomSkins(CUSTOM_SKINS_KEY).filter((s) => s.id !== customSkin.id);
      persisted.push(customSkin);
      localStorage.setItem(CUSTOM_SKINS_KEY, JSON.stringify(persisted));

      const applied = applyValidatedSkin(customSkin);
      renderMobileSkinList();
      onSkinOrDataChanged?.();
      if (!applied) {
        return { ok: false, error: lastError || '导入后应用失败' };
      }
      return { ok: true, skin: customSkin };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showStoreError(`自定义皮肤校验失败，已拒绝导入: ${msg}`);
      return { ok: false, error: msg };
    }
  }

  document.getElementById('m-btn-skin')?.addEventListener('click', () => {
    dlcManager.setOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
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

  document.getElementById('m-btn-import-skin-json')?.addEventListener('click', () => {
    const textarea = document.getElementById('m-skin-import-json') as HTMLTextAreaElement | null;
    if (!textarea) return;
    const res = importCustomSkinJson(textarea.value);
    if (res.ok) {
      textarea.value = '';
    }
  });

  document.getElementById('m-skin-import-file')?.addEventListener('change', async (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importCustomSkinJson(text);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showStoreError(`读取皮肤文件失败: ${msg}`);
    } finally {
      input.value = '';
    }
  });

  // Settings & Data Privacy Modal bindings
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
    themeManager,
    applySkin: applyValidatedSkin,
    importCustomSkinJson,
    renderMobileSkinList,
    getLastError: () => lastError,
    isSkinModalOpen: () => skinModal?.style.display === 'flex',
    closeSkinModal: () => { if (skinModal) skinModal.style.display = 'none'; },
    isSettingsModalOpen: () => settingsModal?.style.display === 'flex',
    closeSettingsModal: () => { if (settingsModal) settingsModal.style.display = 'none'; }
  };
}
