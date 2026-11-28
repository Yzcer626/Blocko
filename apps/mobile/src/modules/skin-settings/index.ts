import {
  DlcStoreManager,
  DesignTokensInjector,
  ThemeManager,
  type DlcSkinItem
} from '@blocko/ui';
import { SkinSecurityScanner } from '@blocko/core';
import { getAllSkins } from '../../adapters/builtin-skins';
import { CalendarAppContext } from '../calendar-state';
import { importCustomSkinPackage, readCustomSkins } from './customSkins';
import {
  CUSTOM_SKINS_KEY,
  DOWNLOADED_SKINS_KEY,
  SKIN_STORAGE_KEY,
  readDownloadedSkinIds,
  resolveSkinThemeMode,
  syncTopologyAttributes
} from './helpers';
import { bindSettingsModalAndDiagnostics, renderSkinListCards } from './storeUI';

export {
  SKIN_STORAGE_KEY,
  DOWNLOADED_SKINS_KEY,
  CUSTOM_SKINS_KEY,
  applyMobileSkinCssOverride,
  resolveSkinThemeMode,
  resolveViewTopology,
  syncTopologyAttributes
} from './helpers';

export function initMobileSkinStore(
  ctx: CalendarAppContext,
  onSkinOrDataChanged?: () => void
) {
  const initialSkins = getAllSkins();
  const dlcManager = new DlcStoreManager(
    initialSkins,
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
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
    renderSkinListCards({
      ctx,
      dlcManager,
      downloadedIds,
      skinList,
      skinNoticeEl,
      applyValidatedSkin,
      showStoreError,
      onSkinOrDataChanged
    });
  }

  function importCustomSkinJson(jsonText: string) {
    return importCustomSkinPackage(jsonText, {
      dlcManager,
      downloadedIds,
      applyValidatedSkin,
      renderMobileSkinList,
      showStoreError,
      getLastError: () => lastError,
      onSkinOrDataChanged
    });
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

  bindSettingsModalAndDiagnostics(ctx, settingsModal, onSkinOrDataChanged);

  return {
    dlcManager,
    tokensInjector,
    themeManager,
    applySkin: applyValidatedSkin,
    importCustomSkinJson,
    renderMobileSkinList,
    getLastError: () => lastError,
    isSkinModalOpen: () => skinModal?.style.display === 'flex',
    closeSkinModal: () => {
      if (skinModal) skinModal.style.display = 'none';
    },
    isSettingsModalOpen: () => settingsModal?.style.display === 'flex',
    closeSettingsModal: () => {
      if (settingsModal) settingsModal.style.display = 'none';
    }
  };
}
