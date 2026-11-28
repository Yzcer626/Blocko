import type { SkinPackageDefinition } from './types';
import { defaultLightSkin } from './builtin/default-light';
import { cyberDarkSkin } from './builtin/cyber-dark';
import { morandiNatureSkin } from './builtin/morandi-nature';
import { parchmentScrapbookSkin } from './builtin/parchment-scrapbook';
import { astrolabeCompassSkin } from './builtin/astrolabe-compass';

export * from './types';
export * from './builtin/default-light';
export * from './builtin/cyber-dark';
export * from './builtin/morandi-nature';
export * from './builtin/parchment-scrapbook';
export * from './builtin/astrolabe-compass';

function cloneSkinDefinition(skin: SkinPackageDefinition): SkinPackageDefinition {
  return {
    ...skin,
    tokens: { ...skin.tokens },
    manifest: structuredClone(skin.manifest),
    ...(skin.assets ? { assets: { ...skin.assets } } : {}),
    ...(skin.animations ? { animations: structuredClone(skin.animations) } : {})
  };
}

/**
 * 官方标准皮肤包集合 (包含 4 款默认内置 + 第 5 款星轨罗盘云端/下载皮肤，符合 SKIN_PROTOCOL_SPEC.md v4.7 规范)
 */
export const BUILTIN_SKINS: SkinPackageDefinition[] = [
  defaultLightSkin,
  cyberDarkSkin,
  morandiNatureSkin,
  parchmentScrapbookSkin,
  astrolabeCompassSkin
];

/**
 * 仅获取默认已本地安装就绪的皮肤包
 */
export const DEFAULT_INSTALLED_SKINS: SkinPackageDefinition[] = BUILTIN_SKINS.filter(
  (skin) => skin.isDownloaded
);

/**
 * 根据 ID 查询皮肤包
 */
export function getSkinById(id: string): SkinPackageDefinition | undefined {
  return BUILTIN_SKINS.find((skin) => skin.id === id);
}

/**
 * 获取所有可用内置/商店皮肤包（返回防御性深拷贝，防止调用方篡改共享内置配置）
 */
export function getAllSkins(): SkinPackageDefinition[] {
  return BUILTIN_SKINS.map(cloneSkinDefinition);
}
