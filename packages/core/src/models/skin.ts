import { z } from 'zod';

export const SkinTokensSchema = z.record(
  z.string(),
  z.string()
);

export const SkinManifestSchema = z.object({
  id: z.string().min(1, '皮肤唯一标识不能为空'),
  name: z.string().min(1, '皮肤名称不能为空').max(50, '皮肤名称不能超过50字符'),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, '版本号必须符合 SemVer (如 1.0.0)'),
  author: z.string().min(1, '作者信息不能为空'),
  minAppVersion: z.string().regex(/^\d+\.\d+\.\d+$/, '最低应用版本必须符合 SemVer'),
  tokens: SkinTokensSchema,
  signature: z.string().optional()
});

export type SkinManifest = z.infer<typeof SkinManifestSchema>;
