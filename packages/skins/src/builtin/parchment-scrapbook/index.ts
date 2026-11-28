import { SkinManifestSchema } from '@blocko/core';
import type { SkinPackageDefinition } from '../../types';
import manifestJson from './manifest.json';

const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90">
  <rect width="160" height="90" fill="#fdfbf7"/>
  <rect x="10" y="10" width="140" height="15" rx="3" fill="#b45309"/>
  <rect x="10" y="32" width="40" height="48" rx="4" fill="#fef3c7" stroke="#f59e0b"/>
  <rect x="56" y="32" width="40" height="48" rx="4" fill="#ffffff" stroke="#e2e8f0"/>
  <rect x="102" y="32" width="48" height="48" rx="4" fill="#fef3c7" stroke="#b45309"/>
</svg>`;

export const parchmentScrapbookTokens: Record<string, string> = {
  '--bg': '#fbf8f1',
  '--card-bg': '#fffdf9',
  '--card-border': '#e7dfcb',
  '--card-shadow': '0 6px 18px rgba(180, 83, 9, 0.06)',
  '--text-main': '#292524',
  '--text-sub': '#78716c',
  '--text-muted': '#a8a29e',
  '--primary': '#b45309',
  '--primary-hover': '#92400e',
  '--accent': '#d97706',
  '--today-bg': '#fef3c7',
  '--today-border': '#b45309',
  '--cell-bg': '#ffffff',
  '--cell-hover': '#fdfaf2',
  '--timeline-border': '#ece5d4',
  '--slice-bg': '#fef3c7',
  '--switcher-bg': '#e7dfcb',
  '--weekend-color': '#b45309',
  '--solar-term-color': '#92400e',
  '--badge-rest-bg': '#ecfccb',
  '--badge-rest-text': '#3f6212',
  '--badge-work-bg': '#fee2e2',
  '--badge-work-text': '#991b1b',
  '--cat-work-bg': 'rgba(180, 83, 9, 0.15)',
  '--cat-work-border': '#b45309',
  '--cat-life-bg': 'rgba(101, 163, 13, 0.15)',
  '--cat-life-border': '#65a30d',
  '--cat-dev-bg': 'rgba(147, 51, 234, 0.15)',
  '--cat-dev-border': '#9333ea',
  '--cat-health-bg': 'rgba(217, 119, 6, 0.15)',
  '--cat-health-border': '#d97706',
  '--bg-canvas': '#fbf8f1',
  '--bg-surface': '#fffdf9',
  '--bg-surface-hover': '#fdfaf2',
  '--bg-muted': '#e7dfcb',
  '--text-primary': '#292524',
  '--text-secondary': '#78716c',
  '--border-subtle': '#ece5d4',
  '--border-strong': '#d6caa9',
  '--accent-primary': '#b45309',
  '--accent-primary-hover': '#92400e',
  '--accent-text': '#fffdf9',
  '--status-rest': '#3f6212',
  '--status-work': '#991b1b',
  '--status-indicator': '#b45309',
  '--shadow-sm': '0 2px 6px rgba(180, 83, 9, 0.06)',
  '--shadow-md': '0 6px 18px rgba(180, 83, 9, 0.08)',
  '--shadow-lg': '0 12px 28px rgba(180, 83, 9, 0.12)'
};

export const parchmentScrapbookCss = `:root[data-skin="parchment-scrapbook"] {
  --bg: #fbf8f1;
  --card-bg: #fffdf9;
  --card-border: #e7dfcb;
  --card-shadow: 0 6px 18px rgba(180, 83, 9, 0.06);
  --text-main: #292524;
  --text-sub: #78716c;
  --text-muted: #a8a29e;
  --primary: #b45309;
  --primary-hover: #92400e;
  --accent: #d97706;
  --today-bg: #fef3c7;
  --today-border: #b45309;
  --cell-bg: #ffffff;
  --cell-hover: #fdfaf2;
  --timeline-border: #ece5d4;
  --slice-bg: #fef3c7;
  --switcher-bg: #e7dfcb;
  --weekend-color: #b45309;
  --solar-term-color: #92400e;
  --badge-rest-bg: #ecfccb;
  --badge-rest-text: #3f6212;
  --badge-work-bg: #fee2e2;
  --badge-work-text: #991b1b;
  --cat-work-bg: rgba(180, 83, 9, 0.15);
  --cat-work-border: #b45309;
  --cat-life-bg: rgba(101, 163, 13, 0.15);
  --cat-life-border: #65a30d;
  --cat-dev-bg: rgba(147, 51, 234, 0.15);
  --cat-dev-border: #9333ea;
  --cat-health-bg: rgba(217, 119, 6, 0.15);
  --cat-health-border: #d97706;
  --bg-canvas: #fbf8f1;
  --bg-surface: #fffdf9;
  --bg-surface-hover: #fdfaf2;
  --bg-muted: #e7dfcb;
  --text-primary: #292524;
  --text-secondary: #78716c;
  --border-subtle: #ece5d4;
  --border-strong: #d6caa9;
  --accent-primary: #b45309;
  --accent-primary-hover: #92400e;
  --accent-text: #fffdf9;
  --status-rest: #3f6212;
  --status-work: #991b1b;
  --status-indicator: #b45309;
  --shadow-sm: 0 2px 6px rgba(180, 83, 9, 0.06);
  --shadow-md: 0 6px 18px rgba(180, 83, 9, 0.08);
  --shadow-lg: 0 12px 28px rgba(180, 83, 9, 0.12);
}

@keyframes parchment-dock-unfold {
  0% {
    opacity: 0;
    transform: translateX(28px) rotate(2.5deg) scale(0.95);
  }
  70% {
    transform: translateX(-3px) rotate(-0.5deg) scale(1.01);
  }
  100% {
    opacity: 1;
    transform: translateX(0) rotate(0deg) scale(1);
  }
}

@keyframes parchment-dock-fold {
  0% {
    opacity: 1;
    transform: translateX(0) rotate(0deg) scale(1);
  }
  100% {
    opacity: 0;
    transform: translateX(28px) rotate(2.5deg) scale(0.95);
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
  animation: parchment-dock-unfold 0.38s cubic-bezier(0.34, 1.4, 0.64, 1) forwards;
  transform-origin: top right;
}

.blocko-global-preview-host[data-preview-state="closing"] .part-slot-preview,
.blocko-global-preview-host[data-preview-state="closing"] .part-month-preview,
.blocko-global-preview-host[data-preview-state="closing"] .part-preview-card,
.blocko-global-preview-host[data-preview-state="closing"] .part-event-detail-preview {
  animation: parchment-dock-fold 0.20s cubic-bezier(0.4, 0, 1, 1) forwards;
  transform-origin: top right;
}

/* Free-board scrapbook canvas & note card styling */
[data-skin="parchment-scrapbook"] .blocko-canvas-viewport[data-topology-type="free_board"] {
  background-color: var(--bg, #fbf8f1);
  background-image: radial-gradient(var(--border-strong, #d6caa9) 1px, transparent 1px);
  background-size: 20px 20px;
}

[data-skin="parchment-scrapbook"] .blocko-canvas-viewport[data-topology-type="free_board"] .blocko-slot {
  background: var(--card-bg, #fffdf9);
  border: 1.5px dashed var(--border-strong, #d6caa9);
  border-radius: 6px;
  box-shadow: var(--card-shadow, 0 6px 18px rgba(180, 83, 9, 0.06));
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

[data-skin="parchment-scrapbook"] .blocko-canvas-viewport[data-topology-type="free_board"] .blocko-slot:hover {
  transform: translateY(-2px) rotate(-0.35deg);
  box-shadow: var(--shadow-lg, 0 12px 28px rgba(180, 83, 9, 0.12));
}

[data-skin="parchment-scrapbook"] .blocko-canvas-viewport[data-topology-type="free_board"] .blocko-slice {
  background: var(--slice-bg, #fef3c7);
  border: 1px solid var(--today-border, #b45309);
  border-radius: 4px;
  box-shadow: var(--shadow-sm, 0 2px 6px rgba(180, 83, 9, 0.06));
}

[data-skin="parchment-scrapbook"] .blocko-global-preview-host .blocko-card,
[data-skin="parchment-scrapbook"] .blocko-slice .part-preview-card {
  background: var(--card-bg, #fffdf9);
  border: 2px dashed var(--border-strong, #d6caa9);
  border-radius: 6px;
  box-shadow: var(--shadow-md, 0 8px 24px rgba(180, 83, 9, 0.08));
  position: relative;
  color: var(--text-main, #292524);
}

[data-skin="parchment-scrapbook"] .blocko-global-preview-host .card-header {
  border-bottom: 2px dashed var(--card-border, #e7dfcb);
  padding-bottom: 8px;
}

[data-skin="parchment-scrapbook"] .blocko-global-preview-host .card-header h3,
[data-skin="parchment-scrapbook"] .blocko-global-preview-host .preview-title,
[data-skin="parchment-scrapbook"] .blocko-slice .part-preview-card .preview-title {
  color: var(--primary, #b45309);
  font-family: serif, "Noto Serif SC", sans-serif;
  font-weight: 700;
  letter-spacing: 1px;
}

[data-skin="parchment-scrapbook"] .blocko-global-preview-host .part-day-date,
[data-skin="parchment-scrapbook"] .blocko-global-preview-host .part-month-title {
  color: var(--primary-hover, #92400e);
  font-family: serif, "Noto Serif SC", sans-serif;
}

[data-skin="parchment-scrapbook"] .blocko-global-preview-host .part-day-lunar-group,
[data-skin="parchment-scrapbook"] .blocko-global-preview-host .part-month-stats {
  background: var(--cell-hover, #fdfaf2);
  border: 1px solid var(--card-border, #e7dfcb);
  border-radius: 4px;
  color: var(--text-sub, #78716c);
}

[data-skin="parchment-scrapbook"] .blocko-global-preview-host .part-agenda-item,
[data-skin="parchment-scrapbook"] .blocko-global-preview-host .part-month-agenda-item {
  background: var(--today-bg, #fef3c7);
  border: 1px solid var(--card-border, #e7dfcb);
  border-radius: 4px;
  box-shadow: var(--shadow-sm, 0 2px 6px rgba(180, 83, 9, 0.05));
  transition: all 0.2s ease;
}

[data-skin="parchment-scrapbook"] .blocko-global-preview-host .part-agenda-item:hover,
[data-skin="parchment-scrapbook"] .blocko-global-preview-host .part-month-agenda-item:hover {
  border-color: var(--primary, #b45309);
  transform: translateY(-2px) rotate(-0.5deg);
  box-shadow: var(--shadow-md, 0 4px 10px rgba(180, 83, 9, 0.12));
}

[data-skin="parchment-scrapbook"] .blocko-global-preview-host .preview-time-bar,
[data-skin="parchment-scrapbook"] .blocko-global-preview-host .preview-meta-section,
[data-skin="parchment-scrapbook"] .blocko-global-preview-host .preview-notes-section {
  color: var(--text-sub, #78716c);
}

[data-skin="parchment-scrapbook"] .blocko-global-preview-host .preview-actions .preview-btn {
  border: 1px dashed var(--border-strong, #d6caa9);
  border-radius: 4px;
}`;

const parchmentScrapbookManifest = SkinManifestSchema.parse({
  ...manifestJson,
  tokens: parchmentScrapbookTokens,
  css_override: parchmentScrapbookCss
});

export const parchmentScrapbookSkin: SkinPackageDefinition = {
  id: 'parchment-scrapbook',
  bundle_id: 'com.blocko.skin.parchment-scrapbook',
  name: '复古手账 · 撕纸便签',
  author: 'Vintage Paper Studio',
  description: '复古手账便签风格，微倾斜纸张展开动效、虚线缝合边与暖琥珀印章质感',
  thumbnail: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg.trim())}`,
  isDownloaded: true,
  version: '4.7.0',
  tokens: parchmentScrapbookTokens,
  rawCss: parchmentScrapbookCss,
  manifest: parchmentScrapbookManifest,
  assets: { preview: 'preview.svg' }
};
