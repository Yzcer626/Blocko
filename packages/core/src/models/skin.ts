import { z } from 'zod';

export const SkinTokensSchema = z.record(
  z.string(),
  z.string()
);

/**
 * 画布原生支持的三种提前硬编码拓扑模式白名单 (CANVAS_ENGINE_SPEC.md §2.1)
 * 皮肤唯一可使用的引擎硬编码契约即为这三种拓扑模式之一
 */
export const TOPOLOGY_MODES = ['linear_grid', 'radial_ring', 'free_board'] as const;
export type TopologyMode = (typeof TOPOLOGY_MODES)[number];

// Topology Viewport & Interactive Preview configuration schema
export const TopologyConfigSchema = z.object({
  type: z.enum(TOPOLOGY_MODES, {
    errorMap: () => ({
      message: `非法画布拓扑模式。画布引擎仅支持以下 3 种提前硬编码的拓扑模式: ${TOPOLOGY_MODES.join(', ')}`
    })
  }).default('linear_grid'),
  radius_px: z.number().optional(),
  center_offset: z.tuple([z.number(), z.number()]).optional()
});

export const ViewportConfigSchema = z.object({
  pannable: z.boolean().default(true),
  pan_bounds: z.union([
    z.literal('unlimited'),
    z.object({
      min_x: z.number(),
      max_x: z.number(),
      min_y: z.number(),
      max_y: z.number(),
      damping: z.number().optional()
    })
  ]).default('unlimited'),
  zoomable: z.boolean().default(true),
  zoom_range: z.tuple([z.number(), z.number()]).optional()
});

export const InteractivePreviewConfigSchema = z.object({
  trigger: z.enum(['hover_and_focus', 'click', 'always_visible']).default('hover_and_focus'),
  anchor_mode: z.enum([
    'slice_relative',
    'slot_center',
    'viewport_dock',
    'in_situ',
    'drawer_bottom',
    'drawer_side',
    'viewport_modal'
  ]).default('slice_relative'),
  teleport: z.boolean().default(false),
  toggle_on_reclick: z.boolean().default(true).optional(),
  offset: z.tuple([z.number(), z.number()]).optional(),
  animation: z.string().optional()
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
  shapes: z.string().optional()
});

export const NavigationJumpSchema = z.object({
  trigger: z.enum(['click', 'dblclick']).default('dblclick'),
  target_view: z.enum(['day', 'week', 'month', 'year']),
  enabled: z.boolean().default(true)
});

export type NavigationJump = z.infer<typeof NavigationJumpSchema>;

export const SkinViewDefinitionSchema = z.object({
  temporal_context: z.object({
    unit: z.enum(['day', 'week', 'month', 'year']).default('day'),
    window_size: z.number().default(7),
    step_stride: z.number().default(7)
  }).optional(),
  topology: TopologyConfigSchema.default({ type: 'linear_grid' }),
  viewport: ViewportConfigSchema.default({ pannable: true, pan_bounds: 'unlimited', zoomable: true }),
  navigation_jump: NavigationJumpSchema.optional(),
  preview: SkinPreviewConfigSchema.optional(),
  animations: z.record(z.string(), z.unknown()).optional()
});

export const SkinManifestSchema = z.object({
  $schema: z.string().optional(),
  id: z.string().min(1, '皮肤唯一标识不能为空'),
  bundle_id: z.string().optional(),
  name: z.string().min(1, '皮肤名称不能为空').max(50, '皮肤名称不能超过50字符'),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, '版本号必须符合 SemVer (如 1.0.0)'),
  author: z.string().min(1, '作者信息不能为空'),
  minAppVersion: z.string().regex(/^\d+\.\d+\.\d+$/, '最低应用版本必须符合 SemVer').default('1.0.0'),
  min_engine_version: z.string().optional(),
  description: z.string().optional(),
  meta: z.object({
    name: z.string().optional(),
    author: z.string().optional(),
    description: z.string().optional(),
    preview: z.string().optional()
  }).optional(),
  navigation: z.object({
    default_view: z.string().default('month'),
    supported_views: z.array(z.string()).default(['day', 'week', 'month', 'year']),
    switcher_ui: z.string().optional(),
    jumps: z.record(z.string(), z.object({
      source: z.string().optional(),
      target: z.string(),
      trigger: z.enum(['click', 'dblclick']).default('dblclick')
    })).optional()
  }).optional(),
  views: z.record(z.string(), SkinViewDefinitionSchema).optional(),
  tokens: SkinTokensSchema.default({}),
  css_override: z.string().optional(),
  signature: z.string().optional()
});

export type SkinManifest = z.infer<typeof SkinManifestSchema>;
export type SkinViewDefinition = z.infer<typeof SkinViewDefinitionSchema>;
