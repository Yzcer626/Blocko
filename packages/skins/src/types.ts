import type { SkinManifest } from '@blocko/core';
import type { DlcSkinItem } from '@blocko/ui';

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
}
