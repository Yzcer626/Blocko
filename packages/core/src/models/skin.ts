import { z } from 'zod';

/**
 * 画布原生支持的三种提前硬编码拓扑模式白名单 (CANVAS_ENGINE_SPEC.md §2.1)
 * 皮肤唯一可使用的引擎硬编码契约即为这三种拓扑模式之一
 */
export const TOPOLOGY_MODES = ['linear_grid', 'radial_ring', 'free_board'] as const;
export type TopologyMode = (typeof TOPOLOGY_MODES)[number];

export const VIEW_IDS = ['day', 'week', 'month', 'year'] as const;
export const ViewIdSchema = z.enum(VIEW_IDS);
export type ViewId = z.infer<typeof ViewIdSchema>;

export const ANCHOR_MODES = [
  'slice_relative',
  'slot_center',
  'viewport_dock',
  'in_situ',
  'drawer_bottom',
  'drawer_side',
  'viewport_modal'
] as const;
export type AnchorMode = (typeof ANCHOR_MODES)[number];

export const SKIN_ID_REGEX = /^[a-z0-9][a-z0-9-_]{0,63}$/;
export const BUNDLE_ID_REGEX = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/;
export const SEMVER_REGEX = /^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/;
export const CSS_TOKEN_KEY_REGEX = /^--[a-zA-Z0-9_-]+$/;
export const CSS_ANIMATION_NAME_REGEX = /^[a-zA-Z_-][a-zA-Z0-9_-]{0,63}$/;

const RESERVED_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function containsHtmlAngleBrackets(value: string): boolean {
  return /[<>]/.test(value);
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * Validates that a manifest preview/shapes asset reference is a safe relative path
 * or a safe image data URI (never javascript:, http(s):, traversal, etc.).
 */
export function isSafeAssetRef(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || hasControlChars(trimmed)) return false;

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:')) {
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
      return true;
    }
    if (lower.startsWith('data:image/svg+xml')) {
      const commaIdx = trimmed.indexOf(',');
      if (commaIdx === -1) return false;
      const meta = lower.slice(0, commaIdx);
      const rawPayload = trimmed.slice(commaIdx + 1);
      let decoded = '';
      try {
        decoded = meta.includes(';base64')
          ? atob(rawPayload)
          : decodeURIComponent(rawPayload);
      } catch {
        return false;
      }
      if (/<!\s*(?:doctype|entity)\b/i.test(decoded)) {
        return false;
      }
      const stripped = decoded.replace(/<!--[\s\S]*?-->/g, '');
      if (
        stripped.includes('<!--') ||
        /<\s*(?:[a-z0-9_-]+:)?(?:script|foreignobject|iframe|object|embed|applet|style|animate(?:motion|transform|color)?|set)\b/i.test(
          stripped
        ) ||
        /[\s/]on[a-z]+\s*=/i.test(stripped) ||
        /(?:javascript|vbscript):/i.test(stripped)
      ) {
        return false;
      }
      // Validate href/xlink:href/src/action/data attributes allow only #local-id fragment references
      const attrUriRegex =
        /\b(?:[a-z0-9_-]+:)?(href|src|action|formaction|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
      let attrMatch: RegExpExecArray | null;
      while ((attrMatch = attrUriRegex.exec(stripped)) !== null) {
        const attrVal = (attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '').trim();
        if (attrVal && !/^#[a-zA-Z_][a-zA-Z0-9_.:-]*$/.test(attrVal)) {
          return false;
        }
      }
      return true;
    }
    return false;
  }

  // Relative asset path validation
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('\\') ||
    trimmed.includes(':') ||
    /%(?:2e|2f|5c|00)/i.test(trimmed) ||
    /[?#]/.test(trimmed)
  ) {
    return false;
  }

  const normalized = trimmed.replace(/\\/g, '/');
  const segments = normalized.split('/');
  if (segments.some(s => !s || s === '.' || s === '..')) {
    return false;
  }

  return /\.(?:png|jpe?g|webp|gif|svg)$/i.test(normalized);
}

export const SkinTokensSchema = z
  .record(
    z.string().regex(CSS_TOKEN_KEY_REGEX, 'CSS Token 键名必须以 -- 开头且仅包含字母、数字、下划线或连字符'),
    z.string()
  )
  .superRefine((obj, ctx) => {
    for (const key of Object.getOwnPropertyNames(obj)) {
      if (RESERVED_PROTO_KEYS.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `禁止使用原型链保留键名: ${key}`
        });
      }
    }
  });

// Topology Viewport & Interactive Preview configuration schema
export const TopologyConfigSchema = z.object({
  type: z.enum(TOPOLOGY_MODES, {
    errorMap: () => ({
      message: `非法画布拓扑模式。画布引擎仅支持以下 3 种提前硬编码的拓扑模式: ${TOPOLOGY_MODES.join(', ')}`
    })
  }),
  radius_px: z.number().positive('radius_px 必须为正数').optional(),
  center_offset: z.tuple([z.number(), z.number()]).optional()
});

export const ViewportConfigSchema = z.object({
  pannable: z.boolean().default(true),
  pan_bounds: z
    .union([
      z.literal('unlimited'),
      z
        .object({
          min_x: z.number(),
          max_x: z.number(),
          min_y: z.number(),
          max_y: z.number(),
          damping: z.number().min(0).max(1).optional()
        })
        .refine(b => b.min_x <= b.max_x && b.min_y <= b.max_y, {
          message: 'pan_bounds 必须满足 min_x <= max_x 且 min_y <= max_y'
        })
    ])
    .default('unlimited'),
  zoomable: z.boolean().default(true),
  zoom_range: z
    .tuple([z.number(), z.number()])
    .refine(([min, max]) => min > 0 && min <= max, {
      message: 'zoom_range 必须满足 min > 0 且 min <= max'
    })
    .optional()
});

export const InteractivePreviewConfigSchema = z.object({
  trigger: z.enum(['hover_and_focus', 'click', 'always_visible']).default('hover_and_focus'),
  anchor_mode: z.enum(ANCHOR_MODES).default('slice_relative'),
  teleport: z.boolean().default(false),
  toggle_on_reclick: z.boolean().default(true),
  offset: z.tuple([z.number(), z.number()]).optional(),
  animation: z
    .string()
    .regex(CSS_ANIMATION_NAME_REGEX, 'animation 必须为合法的 CSS 关键帧标识符')
    .optional()
});

export const SkinPreviewConfigSchema = z.object({
  layout_archetype: z.enum(['linear_flow', 'stack_overlap', 'freeform_canvas']).default('linear_flow'),
  interactive_preview: InteractivePreviewConfigSchema.default({
    trigger: 'hover_and_focus',
    anchor_mode: 'slice_relative',
    teleport: false,
    toggle_on_reclick: true
  }),
  // Tiered preview definitions completely controlled by skin packages
  event_preview: InteractivePreviewConfigSchema.optional(),
  day_preview: InteractivePreviewConfigSchema.optional(),
  month_preview: InteractivePreviewConfigSchema.optional(),
  shapes: z
    .string()
    .refine(isSafeAssetRef, 'preview.shapes 必须为安全的相对资产路径或图像 Data URI')
    .optional()
});

export const NavigationJumpSchema = z.object({
  trigger: z.enum(['click', 'dblclick']).default('dblclick'),
  target_view: ViewIdSchema,
  enabled: z.boolean().default(true)
});

export type NavigationJump = z.infer<typeof NavigationJumpSchema>;

export const SkinViewAnimationConfigSchema = z.object({
  engine: z.enum(['lottie', 'dotlottie', 'rive']).optional(),
  src: z
    .string()
    .refine(isSafeAssetRef, '动效资源路径必须为安全的相对路径')
    .optional(),
  trigger: z.enum(['viewport', 'on_toggle_complete', 'ambient']).optional(),
  inputs: z.record(z.string(), z.string()).optional()
});

export const SkinViewDefinitionSchema = z.object({
  temporal_context: z
    .object({
      unit: ViewIdSchema.default('day'),
      window_size: z.number().positive().default(7),
      step_stride: z.number().positive().default(7)
    })
    .optional(),
  topology: TopologyConfigSchema.default({ type: 'linear_grid' }),
  viewport: ViewportConfigSchema.default({ pannable: true, pan_bounds: 'unlimited', zoomable: true }),
  navigation_jump: NavigationJumpSchema.optional(),
  preview: SkinPreviewConfigSchema.optional(),
  animations: z.record(z.string(), z.union([SkinViewAnimationConfigSchema, z.unknown()])).optional()
});

export const SkinManifestSchema = z.object({
  $schema: z.string().optional(),
  id: z
    .string()
    .regex(SKIN_ID_REGEX, '皮肤 id 必须为 1~64 位小写字母、数字、连字符或下划线'),
  bundle_id: z
    .string()
    .regex(BUNDLE_ID_REGEX, 'bundle_id 必须符合反向域名规范 (如 com.blocko.skin.default-light)')
    .optional(),
  name: z
    .string()
    .min(1, '皮肤名称不能为空')
    .max(50, '皮肤名称不能超过50字符')
    .refine(v => !containsHtmlAngleBrackets(v), '皮肤名称禁止包含 HTML 标签字符 (< 或 >)'),
  version: z.string().regex(SEMVER_REGEX, '版本号必须符合 SemVer (如 1.0.0)'),
  author: z
    .string()
    .min(1, '作者信息不能为空')
    .max(80, '作者信息不能超过80字符')
    .refine(v => !containsHtmlAngleBrackets(v), '作者信息禁止包含 HTML 标签字符 (< 或 >)'),
  minAppVersion: z.string().regex(SEMVER_REGEX, '最低应用版本必须符合 SemVer').default('1.0.0'),
  min_engine_version: z
    .string()
    .regex(SEMVER_REGEX, 'min_engine_version 必须符合 SemVer (如 2.0.0)')
    .optional(),
  description: z
    .string()
    .max(300, '皮肤描述不能超过300字符')
    .refine(v => !containsHtmlAngleBrackets(v), '皮肤描述禁止包含 HTML 标签字符 (< 或 >)')
    .optional(),
  meta: z
    .object({
      name: z
        .string()
        .max(50)
        .refine(v => !containsHtmlAngleBrackets(v), 'meta.name 禁止包含 < 或 >')
        .optional(),
      author: z
        .string()
        .max(80)
        .refine(v => !containsHtmlAngleBrackets(v), 'meta.author 禁止包含 < 或 >')
        .optional(),
      description: z
        .string()
        .max(300)
        .refine(v => !containsHtmlAngleBrackets(v), 'meta.description 禁止包含 < 或 >')
        .optional(),
      preview: z
        .string()
        .refine(isSafeAssetRef, 'meta.preview 必须为安全的相对资产路径或图像 Data URI')
        .optional()
    })
    .optional(),
  navigation: z
    .object({
      default_view: ViewIdSchema.default('month'),
      supported_views: z.array(ViewIdSchema).default(['day', 'week', 'month', 'year']),
      switcher_ui: z.string().optional(),
      jumps: z
        .record(
          z.string(),
          z.object({
            source: ViewIdSchema.optional(),
            target: ViewIdSchema,
            trigger: z.enum(['click', 'dblclick']).default('dblclick')
          })
        )
        .optional()
    })
    .optional(),
  views: z.record(ViewIdSchema, SkinViewDefinitionSchema).optional(),
  tokens: SkinTokensSchema.default({}),
  css_override: z.string().optional(),
  signature: z.string().optional()
});

export type SkinManifest = z.infer<typeof SkinManifestSchema>;
export type SkinViewDefinition = z.infer<typeof SkinViewDefinitionSchema>;
export type InteractivePreviewConfig = z.infer<typeof InteractivePreviewConfigSchema>;
export type SkinPreviewConfig = z.infer<typeof SkinPreviewConfigSchema>;

/**
 * Canonical DLC Skin Item shared across @blocko/core, @blocko/skins, @blocko/ui, and apps.
 */
export interface DlcSkinItem {
  id: string;
  bundle_id?: string | undefined;
  name: string;
  author: string;
  description: string;
  thumbnail: string;
  tokens: Record<string, string>;
  isDownloaded: boolean;
  version: string;
  manifest?: SkinManifest | undefined;
  rawCss?: string | undefined;
}

/**
 * Full-manifest Theme Sandbox contract for runtime skin loaders.
 */
export interface ICoreThemeSandbox {
  verifyAndLoad(packageData: Uint8Array): Promise<SkinManifest>;
  applyTheme(manifest: SkinManifest): Promise<void>;
  rollbackToDefault(): Promise<void>;
}
