import type { SkinPackageDefinition } from './types';
import { defaultLightSkin } from './builtin/default-light';
import { cyberDarkSkin } from './builtin/cyber-dark';
import { morandiNatureSkin } from './builtin/morandi-nature';
import { parchmentScrapbookSkin } from './builtin/parchment-scrapbook';

export * from './types';
export * from './builtin/default-light';
export * from './builtin/cyber-dark';
export * from './builtin/morandi-nature';
export * from './builtin/parchment-scrapbook';

/**
 * 官方内置 4 款标准皮肤包集合 (符合 SKIN_PROTOCOL_SPEC.md v4.7 规范)
 */
export const BUILTIN_SKINS: SkinPackageDefinition[] = [
  defaultLightSkin,
  cyberDarkSkin,
  morandiNatureSkin,
  parchmentScrapbookSkin
];

/**
 * 根据 ID 查询皮肤包
 */
export function getSkinById(id: string): SkinPackageDefinition | undefined {
  return BUILTIN_SKINS.find((skin) => skin.id === id);
}

/**
 * 获取所有可用内置皮肤包
 */
export function getAllSkins(): SkinPackageDefinition[] {
  return [...BUILTIN_SKINS];
}
