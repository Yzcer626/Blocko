import type { DlcSkinItem, SkinManifest } from '@blocko/core';

export interface SkinAssetsConfig {
  preview?: string;
  shapes?: string;
  slot_bg?: string;
  [key: string]: string | undefined;
}

export interface SkinAnimationsConfig {
  [key: string]: unknown;
}

export interface SkinPackageDefinition extends DlcSkinItem {
  id: string;
  bundle_id: string;
  name: string;
  author: string;
  description: string;
  thumbnail: string;
  tokens: Record<string, string>;
  isDownloaded: boolean;
  version: string;
  manifest: SkinManifest;
  rawCss: string;
  assets?: SkinAssetsConfig;
  animations?: SkinAnimationsConfig;
}
