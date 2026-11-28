import { type DlcSkinItem, type DlcStoreManager } from '@blocko/ui';
import { SkinSecurityScanner, safeJsonParse } from '@blocko/core';
import { defaultLightSkin } from '../../adapters/builtin-skins';
import { CUSTOM_SKINS_KEY, DOWNLOADED_SKINS_KEY } from './helpers';

export function validateAndBuildCustomSkinItem(rawInput: unknown): DlcSkinItem {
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

export function readCustomSkins(storageKey: string): DlcSkinItem[] {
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

export interface CustomSkinImportDeps {
  dlcManager: DlcStoreManager;
  downloadedIds: Set<string>;
  applyValidatedSkin: (skin: DlcSkinItem) => boolean;
  renderMobileSkinList: () => void;
  showStoreError: (msg: string | null) => void;
  getLastError: () => string | null;
  onSkinOrDataChanged?: (() => void) | undefined;
}

export function importCustomSkinPackage(
  jsonText: string,
  deps: CustomSkinImportDeps
): { ok: boolean; skin?: DlcSkinItem; error?: string } {
  const {
    dlcManager,
    downloadedIds,
    applyValidatedSkin,
    renderMobileSkinList,
    showStoreError,
    getLastError,
    onSkinOrDataChanged
  } = deps;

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
      return { ok: false, error: getLastError() || '导入后应用失败' };
    }
    return { ok: true, skin: customSkin };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showStoreError(`自定义皮肤校验失败，已拒绝导入: ${msg}`);
    return { ok: false, error: msg };
  }
}
