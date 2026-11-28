import { DesignTokensInjector, type DlcSkinItem } from '@blocko/ui';
import { SKIN_ID_REGEX, TOPOLOGY_MODES, type SkinManifest, type TopologyMode } from '@blocko/core';
import { CalendarAppContext } from '../calendar-state';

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

export function readDownloadedSkinIds(storageKey: string): string[] {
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
