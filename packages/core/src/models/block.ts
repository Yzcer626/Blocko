import { z } from 'zod';

export const CategorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(50).transform(val => val.trim()),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, '必须是合法的16进制颜色代码(#RRGGBB)'),
  icon: z.string().optional(),
  sort_order: z.number().int().default(0),
  is_default: z.boolean().default(false),
  created_at: z.number().int().positive(),
  updated_at: z.number().int().positive()
});

export type Category = z.infer<typeof CategorySchema>;

export const CanvasBlockTypeSchema = z.enum([
  'event_card',
  'note_card',
  'sticker',
  'countdown',
  'habit_tracker'
]);

export type CanvasBlockType = z.infer<typeof CanvasBlockTypeSchema>;

export const CanvasBlockSchema = z.object({
  id: z.string().uuid(),
  type: CanvasBlockTypeSchema,
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().positive().finite(),
  height: z.number().positive().finite(),
  z_index: z.number().int().default(0),
  flow_col_span: z.number().int().min(1).max(96).default(12),
  content: z.record(z.unknown()).default({}),
  created_at: z.number().int().positive(),
  updated_at: z.number().int().positive(),
  is_deleted: z.union([z.literal(0), z.literal(1)]).default(0)
});

export type CanvasBlock = z.infer<typeof CanvasBlockSchema>;
