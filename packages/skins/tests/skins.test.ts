import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { SkinSecurityScanner, TOPOLOGY_MODES, VIEW_IDS } from '@blocko/core';
import {
  BUILTIN_SKINS,
  DEFAULT_INSTALLED_SKINS,
  getSkinById,
  getAllSkins,
  defaultLightSkin,
  cyberDarkSkin,
  morandiNatureSkin,
  parchmentScrapbookSkin,
  astrolabeCompassSkin
} from '../src/index';

interface JsonSchemaNode {
  $ref?: string;
  const?: unknown;
  enum?: unknown[];
  oneOf?: JsonSchemaNode[];
  type?: string;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  items?: JsonSchemaNode;
  required?: string[];
  properties?: Record<string, JsonSchemaNode>;
  propertyNames?: JsonSchemaNode;
  additionalProperties?: boolean | JsonSchemaNode;
  [key: string]: unknown;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const SKINS_ROOT = resolve(__dirname, '..');
const MANIFEST_SCHEMA = JSON.parse(
  readFileSync(resolve(SKINS_ROOT, 'schemas/skin-manifest-v4.7.json'), 'utf8')
) as JsonSchemaNode;

function resolveJsonPointer(root: JsonSchemaNode, ref: string): JsonSchemaNode {
  if (!ref.startsWith('#/')) {
    throw new Error(`Unsupported $ref: ${ref}`);
  }
  const parts = ref.slice(2).split('/');
  let cur: unknown = root;
  for (const part of parts) {
    cur = cur && typeof cur === 'object' ? (cur as Record<string, unknown>)[part] : undefined;
  }
  if (!cur || typeof cur !== 'object') {
    throw new Error(`Unresolved $ref: ${ref}`);
  }
  return cur as JsonSchemaNode;
}

function validateAgainstJsonSchema(
  value: unknown,
  schemaNode: JsonSchemaNode,
  rootSchema: JsonSchemaNode,
  path = 'manifest'
): string[] {
  const schema = schemaNode.$ref ? resolveJsonPointer(rootSchema, schemaNode.$ref) : schemaNode;
  const errors: string[] = [];

  if (schema.const !== undefined && value !== schema.const) {
    errors.push(`${path}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`);
    return errors;
  }

  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${path}: value ${JSON.stringify(value)} not in enum ${JSON.stringify(schema.enum)}`);
    return errors;
  }

  if (schema.oneOf) {
    const matches = schema.oneOf.filter(
      (branch) => validateAgainstJsonSchema(value, branch, rootSchema, path).length === 0
    );
    if (matches.length !== 1) {
      errors.push(`${path}: expected exactly 1 oneOf match, got ${matches.length}`);
    }
    return errors;
  }

  if (schema.type === 'string') {
    if (typeof value !== 'string') {
      errors.push(`${path}: expected string, got ${typeof value}`);
      return errors;
    }
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${path}: string shorter than minLength ${schema.minLength}`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`${path}: string longer than maxLength ${schema.maxLength}`);
    }
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${path}: "${value}" does not match pattern ${schema.pattern}`);
    }
    return errors;
  }

  if (schema.type === 'number') {
    if (typeof value !== 'number' || Number.isNaN(value)) {
      errors.push(`${path}: expected number, got ${typeof value}`);
      return errors;
    }
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push(`${path}: ${value} < minimum ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push(`${path}: ${value} > maximum ${schema.maximum}`);
    }
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) {
      errors.push(`${path}: ${value} <= exclusiveMinimum ${schema.exclusiveMinimum}`);
    }
    return errors;
  }

  if (schema.type === 'boolean') {
    if (typeof value !== 'boolean') {
      errors.push(`${path}: expected boolean, got ${typeof value}`);
    }
    return errors;
  }

  if (schema.type === 'array') {
    if (!Array.isArray(value)) {
      errors.push(`${path}: expected array`);
      return errors;
    }
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${path}: array length ${value.length} < minItems ${schema.minItems}`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${path}: array length ${value.length} > maxItems ${schema.maxItems}`);
    }
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) {
      errors.push(`${path}: array items must be unique`);
    }
    if (schema.items) {
      value.forEach((item, idx) => {
        errors.push(...validateAgainstJsonSchema(item, schema.items!, rootSchema, `${path}[${idx}]`));
      });
    }
    return errors;
  }

  if (schema.type === 'object') {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      errors.push(`${path}: expected object`);
      return errors;
    }
    const obj = value as Record<string, unknown>;
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (!(reqKey in obj) || obj[reqKey] === undefined) {
          errors.push(`${path}.${reqKey}: missing required property`);
        }
      }
    }
    const props = schema.properties ?? {};
    for (const [key, propVal] of Object.entries(obj)) {
      if (schema.propertyNames) {
        errors.push(...validateAgainstJsonSchema(key, schema.propertyNames, rootSchema, `${path}<key:${key}>`));
      }
      if (key in props) {
        errors.push(...validateAgainstJsonSchema(propVal, props[key]!, rootSchema, `${path}.${key}`));
      } else if (schema.additionalProperties === false) {
        errors.push(`${path}.${key}: unexpected additional property`);
      } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        errors.push(
          ...validateAgainstJsonSchema(propVal, schema.additionalProperties, rootSchema, `${path}.${key}`)
        );
      }
    }
  }

  return errors;
}

describe('@blocko/skins Package Architecture & Skin Protocol Compliance', () => {
  it('exports exactly 5 distinct skins (4 default installed + 1 downloadable astrolabe-compass)', () => {
    expect(BUILTIN_SKINS).toHaveLength(5);
    const ids = BUILTIN_SKINS.map((s) => s.id);
    expect(ids).toEqual([
      'default-light',
      'cyber-dark',
      'morandi-nature',
      'parchment-scrapbook',
      'astrolabe-compass'
    ]);

    expect(parchmentScrapbookSkin.isDownloaded).toBe(true);
    expect(astrolabeCompassSkin.isDownloaded).toBe(false);
    expect(DEFAULT_INSTALLED_SKINS.map((s) => s.id)).toEqual([
      'default-light',
      'cyber-dark',
      'morandi-nature',
      'parchment-scrapbook'
    ]);
  });

  it('provides getSkinById lookup and defensive deep-cloned getAllSkins()', () => {
    expect(getSkinById('default-light')).toBe(defaultLightSkin);
    expect(getSkinById('cyber-dark')).toBe(cyberDarkSkin);
    expect(getSkinById('morandi-nature')).toBe(morandiNatureSkin);
    expect(getSkinById('parchment-scrapbook')).toBe(parchmentScrapbookSkin);
    expect(getSkinById('astrolabe-compass')).toBe(astrolabeCompassSkin);
    expect(getSkinById('non-existent')).toBeUndefined();

    const cloned = getAllSkins();
    expect(cloned).toHaveLength(5);
    cloned[0]!.isDownloaded = false;
    cloned[0]!.tokens['--bg'] = '#000000';
    if (cloned[0]!.manifest.views?.month) {
      cloned[0]!.manifest.views.month.topology.type = 'free_board';
    }

    expect(defaultLightSkin.isDownloaded).toBe(true);
    expect(defaultLightSkin.tokens['--bg']).toBe('#f8fafc');
    expect(defaultLightSkin.manifest.views?.month?.topology.type).toBe('linear_grid');
  });

  it('validates all 5 raw manifest.json files against skin-manifest-v4.7.json and rejects invalid manifests', () => {
    for (const skin of BUILTIN_SKINS) {
      const manifestPath = resolve(SKINS_ROOT, `src/builtin/${skin.id}/manifest.json`);
      const rawManifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
      const errors = validateAgainstJsonSchema(rawManifest, MANIFEST_SCHEMA, MANIFEST_SCHEMA);
      expect(errors, `JSON Schema errors in ${skin.id}/manifest.json:\n${errors.join('\n')}`).toEqual([]);
    }

    // Negative check: invalid topology and untyped anchor_mode must fail JSON Schema
    const invalidManifest = {
      id: 'bad skin!',
      name: 'Invalid',
      version: '4.7.0',
      author: 'Tester',
      views: {
        month: {
          topology: { type: 'cube_3d' },
          preview: {
            event_preview: { anchor_mode: 'floating_magic' }
          }
        }
      }
    };
    const negativeErrors = validateAgainstJsonSchema(invalidManifest, MANIFEST_SCHEMA, MANIFEST_SCHEMA);
    expect(negativeErrors.length).toBeGreaterThanOrEqual(3);
  });

  it('validates every skin manifest, CSS, tokens, and SVG with SkinSecurityScanner strictly', () => {
    for (const skin of BUILTIN_SKINS) {
      const diskManifest = JSON.parse(
        readFileSync(resolve(SKINS_ROOT, `src/builtin/${skin.id}/manifest.json`), 'utf8')
      );
      const diskCss = readFileSync(resolve(SKINS_ROOT, `src/builtin/${skin.id}/skin.tokens.css`), 'utf8');
      const diskSvg = readFileSync(resolve(SKINS_ROOT, `src/builtin/${skin.id}/preview.svg`), 'utf8');

      expect(() => SkinSecurityScanner.validateManifest(diskManifest)).not.toThrow();
      const validated = SkinSecurityScanner.validateManifest(skin.manifest);
      expect(validated.id).toBe(skin.id);
      expect(validated.bundle_id).toBe(skin.bundle_id);
      expect(validated.version).toBe('4.7.0');

      expect(() => SkinSecurityScanner.validateTokens(skin.tokens)).not.toThrow();
      expect(() => SkinSecurityScanner.validateCss(skin.rawCss)).not.toThrow();
      expect(() => SkinSecurityScanner.validateCss(diskCss)).not.toThrow();
      expect(() => SkinSecurityScanner.validateSvg(diskSvg)).not.toThrow();
      expect(() => SkinSecurityScanner.validateSafeUrl(skin.thumbnail)).not.toThrow();
    }
  });

  it('maintains 100% parity between on-disk files (manifest.json, skin.tokens.css, preview.svg) and index.ts exports', () => {
    const normalize = (s: string) => s.replace(/\r\n/g, '\n').trim();

    for (const skin of BUILTIN_SKINS) {
      const diskManifest = JSON.parse(
        readFileSync(resolve(SKINS_ROOT, `src/builtin/${skin.id}/manifest.json`), 'utf8')
      );
      const diskCss = readFileSync(resolve(SKINS_ROOT, `src/builtin/${skin.id}/skin.tokens.css`), 'utf8');
      const diskSvg = readFileSync(resolve(SKINS_ROOT, `src/builtin/${skin.id}/preview.svg`), 'utf8');

      expect(normalize(skin.rawCss)).toBe(normalize(diskCss));
      expect(skin.thumbnail).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(normalize(diskSvg))}`);
      expect(skin.tokens).toEqual(diskManifest.tokens);
      expect(skin.manifest.id).toBe(diskManifest.id);
      expect(skin.manifest.bundle_id).toBe(diskManifest.bundle_id);
      expect(skin.manifest.meta).toEqual(diskManifest.meta);
      expect(skin.manifest.navigation).toEqual(diskManifest.navigation);
      expect(skin.manifest.views).toEqual(diskManifest.views);
    }
  });

  it('ensures all 4 views across all skins strictly conform to the 3 hardcoded topology modes', () => {
    for (const skin of BUILTIN_SKINS) {
      const views = skin.manifest.views;
      expect(views).toBeDefined();
      expect(skin.manifest.navigation?.supported_views).toEqual([...VIEW_IDS]);
      for (const viewId of VIEW_IDS) {
        const viewDef = views?.[viewId];
        expect(viewDef, `Skin "${skin.id}" missing view "${viewId}"`).toBeDefined();
        if (viewDef) {
          expect(
            TOPOLOGY_MODES.includes(viewDef.topology.type),
            `Skin "${skin.id}" view "${viewId}" uses invalid topology: ${viewDef.topology.type}`
          ).toBe(true);
        }
      }
    }
  });

  it('ensures all skins provide baseline + @blocko/ui tokens and full 3-level opening/closing preview CSS', () => {
    for (const skin of BUILTIN_SKINS) {
      expect(Object.keys(skin.tokens).length).toBeGreaterThanOrEqual(40);
      expect(skin.tokens['--bg']).toBeDefined();
      expect(skin.tokens['--primary']).toBeDefined();
      expect(skin.tokens['--bg-canvas']).toBeDefined();
      expect(skin.tokens['--bg-surface']).toBeDefined();
      expect(skin.tokens['--text-primary']).toBeDefined();
      expect(skin.tokens['--accent-primary']).toBeDefined();

      expect(skin.rawCss).toContain('@keyframes');
      expect(skin.rawCss).toContain('.part-preview-card');
      expect(skin.rawCss).toContain('.part-event-detail-preview');
      expect(skin.rawCss).toContain('.part-slot-preview');
      expect(skin.rawCss).toContain('.part-month-preview');
      expect(skin.rawCss).toContain('[data-preview-state="closing"]');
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
      expect(manifest.views?.week?.navigation_jump).toEqual({
        trigger: 'dblclick',
        target_view: 'day',
        enabled: true
      });
      expect(manifest.views?.year?.preview?.interactive_preview?.toggle_on_reclick).toBe(true);
      expect(manifest.views?.month?.preview?.interactive_preview?.toggle_on_reclick).toBe(true);
      expect(manifest.navigation?.jumps).toBeDefined();
    }
  });

  it('validates parchment-scrapbook free_board topology and astrolabe-compass radial_ring topology', () => {
    expect(parchmentScrapbookSkin.manifest.views?.month?.topology.type).toBe('free_board');
    expect(parchmentScrapbookSkin.manifest.views?.year?.topology.type).toBe('free_board');
    expect(parchmentScrapbookSkin.rawCss).toContain('[data-topology-type="free_board"]');

    expect(astrolabeCompassSkin.id).toBe('astrolabe-compass');
    expect(astrolabeCompassSkin.name).toContain('星轨罗盘');
    expect(astrolabeCompassSkin.isDownloaded).toBe(false);

    const monthView = astrolabeCompassSkin.manifest.views?.month;
    expect(monthView?.topology.type).toBe('radial_ring');
    expect(monthView?.topology.radius_px).toBe(280);
    expect(monthView?.topology.center_offset).toEqual([0, 0]);

    const yearView = astrolabeCompassSkin.manifest.views?.year;
    expect(yearView?.topology.type).toBe('radial_ring');
    expect(yearView?.topology.radius_px).toBe(360);

    expect(astrolabeCompassSkin.rawCss).toContain('astrolabe-orbit-expand');
    expect(astrolabeCompassSkin.rawCss).toContain('astrolabe-orbit-retract');
    expect(astrolabeCompassSkin.rawCss).toContain('[data-skin="astrolabe-compass"]');
  });
});
