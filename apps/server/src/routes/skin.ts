import { Hono } from 'hono';
import { BUILTIN_SKINS, getSkinById } from '@blocko/skins';

export const skinRoutes = new Hono();

/**
 * GET /api/skins
 * 获取可用皮肤包目录（含云端 DLC 皮肤包）
 */
skinRoutes.get('/', (c) => {
  const skinSummaries = BUILTIN_SKINS.map((s) => ({
    id: s.id,
    bundle_id: s.bundle_id,
    name: s.name,
    author: s.author,
    description: s.description,
    version: s.version,
    thumbnail: s.thumbnail,
    isDownloaded: s.isDownloaded,
    topologyType: s.manifest?.views?.month?.topology?.type || 'linear_grid'
  }));

  return c.json({
    status: 'ok',
    skins: skinSummaries
  });
});

/**
 * GET /api/skins/:id/download
 * 从服务器下载指定皮肤完整资产包（manifest、tokens、rawCss）至本地
 */
skinRoutes.get('/:id/download', (c) => {
  const skinId = c.req.param('id');
  const skin = getSkinById(skinId);

  if (!skin) {
    return c.json({ error: 'Skin package not found' }, 404);
  }

  return c.json({
    status: 'ok',
    skin: {
      ...skin,
      isDownloaded: true,
      downloaded_at: Date.now()
    }
  });
});
