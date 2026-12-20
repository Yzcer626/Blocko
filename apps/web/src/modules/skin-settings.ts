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
import { CalendarAppContext } from './calendar-state';
import { containDialogFocus } from './dialog-focus';
import { bindBackupRestore } from './backup-restore';
import {
  wipeAllLocalData
} from './event-store';

export const SKIN_STORAGE_KEY = 'blocko_active_skin_id';
export const DOWNLOADED_SKINS_KEY = 'blocko_downloaded_skin_ids';
export const CUSTOM_SKINS_KEY = 'blocko_custom_skins';

const sharedCssInjector = new DesignTokensInjector();

export function applySkinCssOverride(cssOverride?: string, skinId: string = 'default-light') {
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
        // drop invalid/tampered custom skin entry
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

export function initSkinStoreAndSettings(
  ctx: CalendarAppContext,
  onSkinOrDataChanged: () => void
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
      // skip invalid entry
    }
  }

  const downloadedIds = new Set<string>(readDownloadedSkinIds(DOWNLOADED_SKINS_KEY));
  downloadedIds.forEach((id) => {
    dlcManager.markDownloaded(id);
  });

  const skinStoreModal = document.getElementById('skin-store-modal') as HTMLElement | null;
  const skinStoreGrid = document.getElementById('skin-store-grid') as HTMLElement | null;
  const skinStoreError = document.getElementById('skin-store-error') as HTMLElement | null;
  const settingsModal = document.getElementById('settings-modal') as HTMLElement | null;
  let lastError: string | null = null;
  let trialSkin: DlcSkinItem | null = null;
  if (skinStoreModal) containDialogFocus(skinStoreModal);

  function showStoreError(message: string | null) {
    lastError = message;
    if (!skinStoreError) return;
    if (message) {
      skinStoreError.textContent = message;
      skinStoreError.style.display = 'block';
    } else {
      skinStoreError.textContent = '';
      skinStoreError.style.display = 'none';
    }
  }

  function applyValidatedSkin(skin: DlcSkinItem, preview = false): boolean {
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

      if (!preview) {
        const setRes = dlcManager.trySetActiveSkin(skin.id);
        if (!setRes.ok) throw new Error(setRes.error || '无法切换至目标皮肤');
        localStorage.setItem(SKIN_STORAGE_KEY, skin.id);
      }

      ctx.activeSkinId = skin.id;
      ctx.activeSkinManifest = skin.manifest;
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

  function finishTrial(keep: boolean) {
    if (!trialSkin) return;
    const state = dlcManager.getState();
    const original = state.items.find((item) => item.id === state.activeSkinId) ?? defaultSkinClone;
    const viewedId = trialSkin.id;
    applyValidatedSkin(keep ? trialSkin : original);
    trialSkin = null;
    skinStoreModal?.classList.remove('skin-trial-active');
    renderSkinStoreGrid();
    onSkinOrDataChanged();
    const next = skinStoreGrid?.querySelector<HTMLElement>(`[data-skin-card-id="${viewedId}"] .btn-preview-skin`);
    (next ?? document.getElementById('btn-skin-modal-close'))?.focus();
  }

  document.getElementById('btn-end-skin-trial')?.addEventListener('click', () => finishTrial(false));
  document.getElementById('btn-keep-skin-trial')?.addEventListener('click', () => finishTrial(true));

  function closeSkinModal() {
    if (trialSkin) {
      finishTrial(false);
      return;
    }
    if (skinStoreModal) skinStoreModal.style.display = 'none';
    document.getElementById('btn-skin-store')?.focus();
  }

  function renderSkinStoreGrid() {
    if (!skinStoreGrid) return;
    skinStoreGrid.replaceChildren();
    const { available, notice } = dlcManager.getDisplaySkins();

    if (notice) {
      const offlineNotice = document.createElement('p');
      offlineNotice.className = 'skin-store-offline-notice';
      offlineNotice.textContent = notice;
      skinStoreGrid.appendChild(offlineNotice);
    }

    const currentState = dlcManager.getState();

    available.forEach((skin) => {
      const isApplied = currentState.activeSkinId === skin.id;
      const isDownloaded = skin.isDownloaded || downloadedIds.has(skin.id);
      const card = document.createElement('div');
      card.className = `skin-card ${isApplied ? 'active-skin' : ''}`;
      card.setAttribute('data-skin-card-id', skin.id);

      const previewWrap = document.createElement('div');
      previewWrap.className = 'skin-preview-wrap';
      const previewImg = document.createElement('img');
      previewImg.className = 'skin-preview-img';
      previewImg.alt = skin.name;
      try {
        SkinSecurityScanner.validateSafeUrl(skin.thumbnail);
        previewImg.src = skin.thumbnail;
      } catch {
        previewImg.src = defaultLightSkin.thumbnail;
      }
      previewWrap.appendChild(previewImg);

      const infoDiv = document.createElement('div');
      infoDiv.className = 'skin-card-info';

      const titleDiv = document.createElement('div');
      titleDiv.className = 'skin-card-title';
      const titleSpan = document.createElement('span');
      titleSpan.textContent = skin.name;
      titleDiv.appendChild(titleSpan);

      if (isApplied) {
        const appliedBadge = document.createElement('span');
        appliedBadge.className = 'skin-badge-applied';
        appliedBadge.textContent = '当前装配';
        titleDiv.appendChild(appliedBadge);
      }
      if (!isDownloaded) {
        const cloudBadge = document.createElement('span');
        cloudBadge.className = 'skin-badge-cloud';
        cloudBadge.textContent = '云端 DLC';
        titleDiv.appendChild(cloudBadge);
      }

      const descDiv = document.createElement('div');
      descDiv.className = 'skin-card-desc';
      descDiv.textContent = skin.description;

      const topologyLabel = resolveViewTopology(skin.manifest, ctx.currentView || 'month');
      const authorDiv = document.createElement('div');
      authorDiv.className = 'skin-card-author';
      authorDiv.textContent = `作者: ${skin.author} · v${skin.version} · 拓扑: ${topologyLabel}`;

      infoDiv.appendChild(titleDiv);
      infoDiv.appendChild(descDiv);
      infoDiv.appendChild(authorDiv);

      const actionsDiv = document.createElement('div');
      actionsDiv.className = 'skin-card-actions';

      if (!isDownloaded) {
        const downloadBtn = document.createElement('button');
        downloadBtn.className = 'btn btn-secondary btn-download-skin';
        downloadBtn.style.flex = '1';
        const btnText = document.createElement('span');
        btnText.className = 'btn-text';
        btnText.textContent = '点击下载';
        downloadBtn.appendChild(btnText);

        downloadBtn.addEventListener('click', async () => {
          downloadBtn.disabled = true;
          btnText.textContent = '下载中...';
          try {
            await new Promise((resolve) => setTimeout(resolve, 300));
            dlcManager.markDownloaded(skin.id);
            downloadedIds.add(skin.id);
            localStorage.setItem(DOWNLOADED_SKINS_KEY, JSON.stringify(Array.from(downloadedIds)));
            const wasFocused = document.activeElement === downloadBtn || document.activeElement === document.body;
            renderSkinStoreGrid();
            if (wasFocused && skinStoreModal?.style.display === 'flex' && !trialSkin) {
              skinStoreGrid.querySelector<HTMLElement>(`[data-skin-card-id="${skin.id}"] .btn-preview-skin`)?.focus();
            }
          } catch {
            downloadBtn.disabled = false;
            btnText.textContent = '重试下载';
            showStoreError('皮肤下载失败，请检查网络连接');
          }
        });
        actionsDiv.appendChild(downloadBtn);
      } else {
        if (!isApplied) {
          const trial = document.createElement('button');
          trial.className = 'btn btn-ghost btn-preview-skin';
          trial.textContent = '预览';
          trial.addEventListener('click', () => {
            if (!applyValidatedSkin(skin, true)) return;
            trialSkin = skin;
            const name = document.getElementById('skin-trial-name');
            if (name) name.textContent = `预览 · ${skin.name}`;
            skinStoreModal?.classList.add('skin-trial-active');
            onSkinOrDataChanged();
            document.getElementById('btn-end-skin-trial')?.focus();
          });
          actionsDiv.appendChild(trial);
        }
        const applyBtn = document.createElement('button');
        applyBtn.className = 'btn btn-primary btn-apply-skin';
        applyBtn.style.flex = '1';
        applyBtn.disabled = isApplied;
        applyBtn.textContent = isApplied ? '已生效' : '装配皮肤';
        applyBtn.addEventListener('click', () => {
          applyValidatedSkin(skin);
          renderSkinStoreGrid();
          onSkinOrDataChanged();
          document.getElementById('btn-skin-modal-close')?.focus();
        });
        actionsDiv.appendChild(applyBtn);
      }

      card.appendChild(previewWrap);
      card.appendChild(infoDiv);
      card.appendChild(actionsDiv);
      skinStoreGrid.appendChild(card);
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
      renderSkinStoreGrid();
      onSkinOrDataChanged();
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

  document.getElementById('btn-skin-store')?.addEventListener('click', () => {
    dlcManager.setOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    renderSkinStoreGrid();
    if (skinStoreModal) skinStoreModal.style.display = 'flex';
    document.getElementById('btn-skin-modal-close')?.focus();
  });

  document.getElementById('btn-skin-modal-close')?.addEventListener('click', closeSkinModal);

  skinStoreModal?.addEventListener('click', (e) => {
    if (e.target === skinStoreModal) {
      closeSkinModal();
    }
  });

  document.getElementById('btn-import-skin-json')?.addEventListener('click', () => {
    const textarea = document.getElementById('skin-import-json') as HTMLTextAreaElement | null;
    if (!textarea) return;
    const res = importCustomSkinJson(textarea.value);
    if (res.ok) {
      textarea.value = '';
    }
  });

  document.getElementById('skin-import-file')?.addEventListener('change', async (e) => {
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

  const resetBackup = bindBackupRestore(ctx, onSkinOrDataChanged);

  function openSettings() {
    resetBackup?.();
    if (settingsModal) settingsModal.style.display = 'flex';
  }

  function closeSettingsModal() {
    if (settingsModal) settingsModal.style.display = 'none';
  }
  document.getElementById('btn-settings-modal-close')?.addEventListener('click', closeSettingsModal);

  settingsModal?.addEventListener('click', (e) => {
    if (e.target === settingsModal) {
      closeSettingsModal();
    }
  });

  document.getElementById('btn-export-ics')?.addEventListener('click', () => {
    const icsContent = CalendarExporter.exportToIcs(ctx.events, Intl.DateTimeFormat().resolvedOptions().timeZone);
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blocko-calendar-${new Date().toISOString().split('T')[0]}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    const jsonContent = CalendarExporter.exportToJson({ events: ctx.events });
    const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blocko-events-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('btn-wipe-data')?.addEventListener('click', async () => {
    const confirmed = confirm('确定要物理擦除所有本地日程与配置数据吗？此操作无法撤销！');
    if (!confirmed) return;
    try {
      await wipeAllLocalData();
      ctx.events = [];
      if (settingsModal) settingsModal.style.display = 'none';
      onSkinOrDataChanged();
      alert('本地数据已物理粉碎擦除，应用已恢复初始状态。');
    } catch (err) {
      console.error('[DataPrivacy] Failed to shred local data:', err);
      alert('本地数据擦除过程中发生异常，请重试。');
    }
  });

  return {
    dlcManager,
    tokensInjector,
    themeManager,
    applySkin: applyValidatedSkin,
    importCustomSkinJson,
    renderSkinStoreGrid,
    getLastError: () => lastError,
    openSettings,
    isSkinModalOpen: () => skinStoreModal?.style.display === 'flex',
    closeSkinModal,
    isSettingsModalOpen: () => settingsModal?.style.display === 'flex',
    closeSettingsModal
  };
}
