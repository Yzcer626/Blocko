import { SkinManifestSchema } from '@blocko/core';
import type { SkinPackageDefinition } from '../../types';
import manifestJson from './manifest.json';
import { previewSvg } from './previewSvg';
import { astrolabeCompassCss } from './styles';
import { astrolabeCompassTokens } from './tokens';

export { astrolabeCompassTokens } from './tokens';
export { astrolabeCompassCss } from './styles';

const astrolabeCompassManifest = SkinManifestSchema.parse({
  ...manifestJson,
  tokens: astrolabeCompassTokens,
  css_override: astrolabeCompassCss
});

export const astrolabeCompassSkin: SkinPackageDefinition = {
  id: 'astrolabe-compass',
  bundle_id: 'com.blocko.skin.astrolabe-compass',
  name: '星轨罗盘 · 宿度周天',
  author: 'Blocko Celestial Observatory',
  description: '古今天文星象与天体仪美学，极坐标环形时空罗盘、星辉流光旋转脉冲与星云宿度展开',
  thumbnail: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg.trim())}`,
  isDownloaded: false,
  version: '4.7.0',
  tokens: astrolabeCompassTokens,
  rawCss: astrolabeCompassCss,
  manifest: astrolabeCompassManifest,
  assets: { preview: 'preview.svg' }
};
