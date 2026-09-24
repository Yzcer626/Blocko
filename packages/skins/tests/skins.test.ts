import { describe, it, expect } from 'vitest';
import { SkinSecurityScanner, TOPOLOGY_MODES } from '@blocko/core';
import {
  BUILTIN_SKINS,
  getSkinById,
  getAllSkins,
  defaultLightSkin,
  cyberDarkSkin,
  morandiNatureSkin,
  parchmentScrapbookSkin
} from '../src/index';

describe('@blocko/skins Package Architecture & Skin Protocol Compliance', () => {
  it('exports exactly 4 distinct builtin skins', () => {
    expect(BUILTIN_SKINS).toHaveLength(4);
    const ids = BUILTIN_SKINS.map((s) => s.id);
    expect(ids).toEqual([
      'default-light',
      'cyber-dark',
      'morandi-nature',
      'parchment-scrapbook'
    ]);
  });

  it('provides getSkinById lookup utility', () => {
    expect(getSkinById('default-light')).toBe(defaultLightSkin);
    expect(getSkinById('cyber-dark')).toBe(cyberDarkSkin);
    expect(getSkinById('morandi-nature')).toBe(morandiNatureSkin);
    expect(getSkinById('parchment-scrapbook')).toBe(parchmentScrapbookSkin);
    expect(getSkinById('non-existent')).toBeUndefined();
  });

  it('validates every skin manifest with SkinSecurityScanner strictly', () => {
    for (const skin of BUILTIN_SKINS) {
      expect(() => SkinSecurityScanner.validateManifest(skin.manifest)).not.toThrow();
      const validated = SkinSecurityScanner.validateManifest(skin.manifest);
      expect(validated.id).toBe(skin.id);
      expect(validated.bundle_id).toBe(skin.bundle_id);
      expect(validated.version).toBe('4.7.0');
    }
  });

  it('ensures all views across all skins strictly conform to the 3 hardcoded topology modes (CANVAS_ENGINE_SPEC §2.1)', () => {
    for (const skin of BUILTIN_SKINS) {
      const views = skin.manifest.views;
      expect(views).toBeDefined();
      if (views) {
        for (const [viewName, viewDef] of Object.entries(views)) {
          expect(
            TOPOLOGY_MODES.includes(viewDef.topology.type as any),
            `Skin "${skin.id}" view "${viewName}" uses invalid topology: ${viewDef.topology.type}`
          ).toBe(true);
        }
      }
    }
  });

  it('ensures all skins provide rich tokens, css overrides, and valid thumbnails', () => {
    for (const skin of BUILTIN_SKINS) {
      expect(Object.keys(skin.tokens).length).toBeGreaterThan(15);
      expect(skin.tokens['--bg']).toBeDefined();
      expect(skin.tokens['--primary']).toBeDefined();
      expect(skin.rawCss).toContain('@keyframes');
      expect(skin.thumbnail.startsWith('data:image/svg+xml;')).toBe(true);
    }
  });

  it('ensures all default skins define navigation_jump and toggle_on_reclick in their manifests', () => {
    for (const skin of BUILTIN_SKINS) {
      const manifest = skin.manifest;
      expect(manifest.views?.year?.navigation_jump).toEqual({
        trigger: 'dblclick',
        target_view: 'month',
        enabled: true
      });
      expect(manifest.views?.month?.navigation_jump).toEqual({
        trigger: 'dblclick',
        target_view: 'day',
        enabled: true
      });
      expect(manifest.views?.year?.preview?.interactive_preview?.toggle_on_reclick).toBe(true);
      expect(manifest.views?.month?.preview?.interactive_preview?.toggle_on_reclick).toBe(true);
      expect(manifest.navigation?.jumps).toBeDefined();
    }
  });
});

