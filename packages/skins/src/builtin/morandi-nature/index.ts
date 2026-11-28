import { SkinManifestSchema } from '@blocko/core';
import type { SkinPackageDefinition } from '../../types';
import manifestJson from './manifest.json';

const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90">
  <rect width="160" height="90" fill="#f4f1ea"/>
  <rect x="10" y="10" width="140" height="15" rx="3" fill="#607274"/>
  <rect x="10" y="32" width="40" height="48" rx="4" fill="#ffffff" stroke="#ded0b6"/>
  <rect x="56" y="32" width="40" height="48" rx="4" fill="#ffffff" stroke="#ded0b6"/>
  <rect x="102" y="32" width="48" height="48" rx="4" fill="#eae7b1" stroke="#607274"/>
</svg>`;

export const morandiNatureTokens: Record<string, string> = {
  '--bg': '#f4f1ea',
  '--card-bg': '#faf8f5',
  '--card-border': '#ded0b6',
  '--card-shadow': '0 4px 16px rgba(96, 114, 116, 0.08)',
  '--text-main': '#2c3333',
  '--text-sub': '#607274',
  '--text-muted': '#939b9b',
  '--primary': '#607274',
  '--primary-hover': '#4f5d5e',
  '--accent': '#b2a59b',
  '--today-bg': '#ede8dc',
  '--today-border': '#607274',
  '--cell-bg': '#ffffff',
  '--cell-hover': '#f9f8f4',
  '--timeline-border': '#e2ded5',
  '--slice-bg': '#ece7dd',
  '--switcher-bg': '#ded8cd',
  '--weekend-color': '#c2410c',
  '--solar-term-color': '#0f766e',
  '--badge-rest-bg': '#e2ece9',
  '--badge-rest-text': '#2d6a4f',
  '--badge-work-bg': '#f5e6e8',
  '--badge-work-text': '#9d0208',
  '--cat-work-bg': 'rgba(96, 114, 116, 0.15)',
  '--cat-work-border': '#607274',
  '--cat-life-bg': 'rgba(101, 143, 110, 0.15)',
  '--cat-life-border': '#4d7c57',
  '--cat-dev-bg': 'rgba(123, 104, 154, 0.15)',
  '--cat-dev-border': '#7b689a',
  '--cat-health-bg': 'rgba(197, 144, 78, 0.15)',
  '--cat-health-border': '#b87d3b',
  '--bg-canvas': '#f4f1ea',
  '--bg-surface': '#faf8f5',
  '--bg-surface-hover': '#f9f8f4',
  '--bg-muted': '#ded8cd',
  '--text-primary': '#2c3333',
  '--text-secondary': '#607274',
  '--border-subtle': '#e2ded5',
  '--border-strong': '#ded0b6',
  '--accent-primary': '#607274',
  '--accent-primary-hover': '#4f5d5e',
  '--accent-text': '#faf8f5',
  '--status-rest': '#2d6a4f',
  '--status-work': '#9d0208',
  '--status-indicator': '#c2410c',
  '--shadow-sm': '0 2px 6px rgba(96, 114, 116, 0.06)',
  '--shadow-md': '0 4px 16px rgba(96, 114, 116, 0.1)',
  '--shadow-lg': '0 10px 26px rgba(96, 114, 116, 0.14)'
};

export const morandiNatureCss = `:root[data-skin="morandi-nature"] {
  --bg: #f4f1ea;
  --card-bg: #faf8f5;
  --card-border: #ded0b6;
  --card-shadow: 0 4px 16px rgba(96, 114, 116, 0.08);
  --text-main: #2c3333;
  --text-sub: #607274;
  --text-muted: #939b9b;
  --primary: #607274;
  --primary-hover: #4f5d5e;
  --accent: #b2a59b;
  --today-bg: #ede8dc;
  --today-border: #607274;
  --cell-bg: #ffffff;
  --cell-hover: #f9f8f4;
  --timeline-border: #e2ded5;
  --slice-bg: #ece7dd;
  --switcher-bg: #ded8cd;
  --weekend-color: #c2410c;
  --solar-term-color: #0f766e;
  --badge-rest-bg: #e2ece9;
  --badge-rest-text: #2d6a4f;
  --badge-work-bg: #f5e6e8;
  --badge-work-text: #9d0208;
  --cat-work-bg: rgba(96, 114, 116, 0.15);
  --cat-work-border: #607274;
  --cat-life-bg: rgba(101, 143, 110, 0.15);
  --cat-life-border: #4d7c57;
  --cat-dev-bg: rgba(123, 104, 154, 0.15);
  --cat-dev-border: #7b689a;
  --cat-health-bg: rgba(197, 144, 78, 0.15);
  --cat-health-border: #b87d3b;
  --bg-canvas: #f4f1ea;
  --bg-surface: #faf8f5;
  --bg-surface-hover: #f9f8f4;
  --bg-muted: #ded8cd;
  --text-primary: #2c3333;
  --text-secondary: #607274;
  --border-subtle: #e2ded5;
  --border-strong: #ded0b6;
  --accent-primary: #607274;
  --accent-primary-hover: #4f5d5e;
  --accent-text: #faf8f5;
  --status-rest: #2d6a4f;
  --status-work: #9d0208;
  --status-indicator: #c2410c;
  --shadow-sm: 0 2px 6px rgba(96, 114, 116, 0.06);
  --shadow-md: 0 4px 16px rgba(96, 114, 116, 0.1);
  --shadow-lg: 0 10px 26px rgba(96, 114, 116, 0.14);
}

@keyframes morandi-dock-gentle-slide {
  0% {
    opacity: 0;
    transform: translateY(24px) scale(0.97);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes morandi-dock-gentle-retract {
  0% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
  100% {
    opacity: 0;
    transform: translateY(20px) scale(0.97);
  }
}

.blocko-slice[data-preview-active="false"] .part-preview-card,
.blocko-slot[data-slot-preview-active="false"] .part-slot-preview,
.blocko-month-cluster[data-month-preview-active="false"] .part-month-preview {
  display: none;
  opacity: 0;
  pointer-events: none;
}

.blocko-slice[data-preview-active="true"] .part-preview-card,
.blocko-global-preview-host[data-preview-active="true"]:not([data-preview-state="closing"]) .part-slot-preview,
.blocko-global-preview-host[data-preview-active="true"]:not([data-preview-state="closing"]) .part-month-preview,
.blocko-global-preview-host[data-preview-active="true"]:not([data-preview-state="closing"]) .part-preview-card,
.blocko-global-preview-host[data-preview-active="true"]:not([data-preview-state="closing"]) .part-event-detail-preview {
  display: flex;
  flex-direction: column;
  opacity: 1;
  pointer-events: auto;
  animation: morandi-dock-gentle-slide 0.36s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.blocko-global-preview-host[data-preview-state="closing"] .part-slot-preview,
.blocko-global-preview-host[data-preview-state="closing"] .part-month-preview,
.blocko-global-preview-host[data-preview-state="closing"] .part-preview-card,
.blocko-global-preview-host[data-preview-state="closing"] .part-event-detail-preview {
  animation: morandi-dock-gentle-retract 0.20s cubic-bezier(0.4, 0, 1, 1) forwards;
}

[data-skin="morandi-nature"] .blocko-global-preview-host .blocko-card,
[data-skin="morandi-nature"] .blocko-slice .part-preview-card {
  background: var(--card-bg, #faf8f5);
  border: 1.5px solid var(--card-border, #ded0b6);
  border-radius: 16px;
  box-shadow: var(--card-shadow, 0 6px 20px rgba(96, 114, 116, 0.08));
  color: var(--text-main, #2c3333);
}

[data-skin="morandi-nature"] .blocko-global-preview-host .card-header h3,
[data-skin="morandi-nature"] .blocko-global-preview-host .preview-title,
[data-skin="morandi-nature"] .blocko-slice .part-preview-card .preview-title {
  color: var(--text-main, #2c3333);
  font-weight: 600;
}

[data-skin="morandi-nature"] .blocko-global-preview-host .part-day-date,
[data-skin="morandi-nature"] .blocko-global-preview-host .part-month-title {
  color: var(--primary, #607274);
}

[data-skin="morandi-nature"] .blocko-global-preview-host .part-day-lunar-group,
[data-skin="morandi-nature"] .blocko-global-preview-host .part-month-stats {
  background: var(--slice-bg, #ece7dd);
  border: 1px solid var(--card-border, #ded0b6);
  border-radius: 12px;
  color: var(--text-sub, #607274);
}

[data-skin="morandi-nature"] .blocko-global-preview-host .part-agenda-item,
[data-skin="morandi-nature"] .blocko-global-preview-host .part-month-agenda-item {
  background: var(--cell-bg, #ffffff);
  border: 1px solid var(--timeline-border, #e2ded5);
  border-radius: 12px;
  transition: all 0.25s ease;
}

[data-skin="morandi-nature"] .blocko-global-preview-host .part-agenda-item:hover,
[data-skin="morandi-nature"] .blocko-global-preview-host .part-month-agenda-item:hover {
  border-color: var(--primary, #607274);
  background: var(--cell-hover, #f9f8f4);
  transform: translateY(-2px);
}

[data-skin="morandi-nature"] .blocko-global-preview-host .preview-time-bar,
[data-skin="morandi-nature"] .blocko-global-preview-host .preview-meta-section,
[data-skin="morandi-nature"] .blocko-global-preview-host .preview-notes-section {
  color: var(--text-sub, #607274);
}

[data-skin="morandi-nature"] .blocko-global-preview-host .preview-actions .preview-btn {
  border: 1px solid var(--card-border, #ded0b6);
  border-radius: 10px;
}`;

const morandiNatureManifest = SkinManifestSchema.parse({
  ...manifestJson,
  tokens: morandiNatureTokens,
  css_override: morandiNatureCss
});

export const morandiNatureSkin: SkinPackageDefinition = {
  id: 'morandi-nature',
  bundle_id: 'com.blocko.skin.morandi-nature',
  name: '莫兰迪 · 舒缓自然',
  author: 'Nordic Palette Lab',
  description: '低饱和度大地与鼠尾草绿，轻柔垂直微浮展开与有机圆角美学',
  thumbnail: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg.trim())}`,
  isDownloaded: true,
  version: '4.7.0',
  tokens: morandiNatureTokens,
  rawCss: morandiNatureCss,
  manifest: morandiNatureManifest,
  assets: { preview: 'preview.svg' }
};
