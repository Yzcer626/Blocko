import { SkinManifestSchema } from '@blocko/core';
import type { SkinPackageDefinition } from '../../types';
import manifestJson from './manifest.json';

const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90">
  <rect width="160" height="90" fill="#090d16"/>
  <rect x="10" y="10" width="140" height="15" rx="3" fill="#06b6d4"/>
  <rect x="10" y="32" width="40" height="48" rx="4" fill="#0f172a" stroke="#334155"/>
  <rect x="56" y="32" width="40" height="48" rx="4" fill="#0f172a" stroke="#06b6d4"/>
  <rect x="102" y="32" width="48" height="48" rx="4" fill="#1e293b" stroke="#ec4899"/>
</svg>`;

export const cyberDarkTokens: Record<string, string> = {
  '--bg': '#090d16',
  '--card-bg': '#0f172a',
  '--card-border': 'rgba(255, 255, 255, 0.12)',
  '--card-shadow': '0 8px 32px rgba(0, 0, 0, 0.5)',
  '--text-main': '#f8fafc',
  '--text-sub': '#94a3b8',
  '--text-muted': '#788ca4',
  '--primary': '#06b6d4',
  '--primary-hover': '#22d3ee',
  '--accent': '#ec4899',
  '--today-bg': 'rgba(6, 182, 212, 0.15)',
  '--today-border': '#06b6d4',
  '--cell-bg': '#0b1329',
  '--cell-hover': '#16203a',
  '--timeline-border': '#1e293b',
  '--slice-bg': 'rgba(6, 182, 212, 0.18)',
  '--switcher-bg': 'rgba(255, 255, 255, 0.08)',
  '--weekend-color': '#fbbf24',
  '--solar-term-color': '#38bdf8',
  '--badge-rest-bg': 'rgba(34, 197, 94, 0.2)',
  '--badge-rest-text': '#4ade80',
  '--badge-work-bg': 'rgba(239, 68, 68, 0.2)',
  '--badge-work-text': '#f87171',
  '--cat-work-bg': 'rgba(6, 182, 212, 0.2)',
  '--cat-work-border': '#06b6d4',
  '--cat-life-bg': 'rgba(16, 185, 129, 0.2)',
  '--cat-life-border': '#10b981',
  '--cat-dev-bg': 'rgba(236, 72, 153, 0.2)',
  '--cat-dev-border': '#ec4899',
  '--cat-health-bg': 'rgba(245, 158, 11, 0.2)',
  '--cat-health-border': '#f59e0b',
  '--bg-canvas': '#090d16',
  '--bg-surface': '#0f172a',
  '--bg-surface-hover': '#16203a',
  '--bg-muted': '#1e293b',
  '--text-primary': '#f8fafc',
  '--text-secondary': '#94a3b8',
  '--border-subtle': '#1e293b',
  '--border-strong': '#334155',
  '--accent-primary': '#06b6d4',
  '--accent-primary-hover': '#22d3ee',
  '--accent-text': '#090d16',
  '--status-rest': '#f87171',
  '--status-work': '#94a3b8',
  '--status-indicator': '#ec4899',
  '--shadow-sm': '0 2px 6px rgba(0, 0, 0, 0.45)',
  '--shadow-md': '0 8px 24px rgba(0, 0, 0, 0.55)',
  '--shadow-lg': '0 14px 36px rgba(0, 0, 0, 0.7)'
};

export const cyberDarkCss = `:root[data-skin="cyber-dark"] {
  --bg: #090d16;
  --card-bg: #0f172a;
  --card-border: rgba(255, 255, 255, 0.12);
  --card-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
  --text-main: #f8fafc;
  --text-sub: #94a3b8;
  --text-muted: #788ca4;
  --primary: #06b6d4;
  --primary-hover: #22d3ee;
  --accent: #ec4899;
  --today-bg: rgba(6, 182, 212, 0.15);
  --today-border: #06b6d4;
  --cell-bg: #0b1329;
  --cell-hover: #16203a;
  --timeline-border: #1e293b;
  --slice-bg: rgba(6, 182, 212, 0.18);
  --switcher-bg: rgba(255, 255, 255, 0.08);
  --weekend-color: #fbbf24;
  --solar-term-color: #38bdf8;
  --badge-rest-bg: rgba(34, 197, 94, 0.2);
  --badge-rest-text: #4ade80;
  --badge-work-bg: rgba(239, 68, 68, 0.2);
  --badge-work-text: #f87171;
  --cat-work-bg: rgba(6, 182, 212, 0.2);
  --cat-work-border: #06b6d4;
  --cat-life-bg: rgba(16, 185, 129, 0.2);
  --cat-life-border: #10b981;
  --cat-dev-bg: rgba(236, 72, 153, 0.2);
  --cat-dev-border: #ec4899;
  --cat-health-bg: rgba(245, 158, 11, 0.2);
  --cat-health-border: #f59e0b;
  --bg-canvas: #090d16;
  --bg-surface: #0f172a;
  --bg-surface-hover: #16203a;
  --bg-muted: #1e293b;
  --text-primary: #f8fafc;
  --text-secondary: #94a3b8;
  --border-subtle: #1e293b;
  --border-strong: #334155;
  --accent-primary: #06b6d4;
  --accent-primary-hover: #22d3ee;
  --accent-text: #090d16;
  --status-rest: #f87171;
  --status-work: #94a3b8;
  --status-indicator: #ec4899;
  --shadow-sm: 0 2px 6px rgba(0, 0, 0, 0.45);
  --shadow-md: 0 8px 24px rgba(0, 0, 0, 0.55);
  --shadow-lg: 0 14px 36px rgba(0, 0, 0, 0.7);
}

@keyframes cyber-dock-glow-slide {
  0% {
    opacity: 0;
    transform: translateX(36px) skewX(-2deg);
    filter: drop-shadow(0 0 18px rgba(6, 182, 212, 0.85));
  }
  70% {
    transform: translateX(-4px) skewX(0.5deg);
  }
  100% {
    opacity: 1;
    transform: translateX(0) skewX(0);
    filter: drop-shadow(0 0 6px rgba(6, 182, 212, 0.25));
  }
}

@keyframes cyber-dock-glow-retract {
  0% {
    opacity: 1;
    transform: translateX(0) skewX(0);
    filter: drop-shadow(0 0 6px rgba(6, 182, 212, 0.25));
  }
  100% {
    opacity: 0;
    transform: translateX(36px) skewX(-2deg);
    filter: drop-shadow(0 0 16px rgba(6, 182, 212, 0));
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
  animation: cyber-dock-glow-slide 0.32s cubic-bezier(0.2, 0.9, 0.3, 1) forwards;
}

.blocko-global-preview-host[data-preview-state="closing"] .part-slot-preview,
.blocko-global-preview-host[data-preview-state="closing"] .part-month-preview,
.blocko-global-preview-host[data-preview-state="closing"] .part-preview-card,
.blocko-global-preview-host[data-preview-state="closing"] .part-event-detail-preview {
  animation: cyber-dock-glow-retract 0.20s cubic-bezier(0.4, 0, 1, 1) forwards;
}

[data-skin="cyber-dark"] .blocko-global-preview-host .blocko-card,
[data-skin="cyber-dark"] .blocko-slice .part-preview-card {
  background: var(--card-bg, #0f172a);
  backdrop-filter: blur(16px);
  border: 1px solid var(--today-border, #06b6d4);
  box-shadow: 0 0 24px rgba(6, 182, 212, 0.15), inset 0 0 16px rgba(6, 182, 212, 0.05);
  border-radius: 12px;
  color: var(--text-main, #f8fafc);
}

[data-skin="cyber-dark"] .blocko-global-preview-host .card-header h3,
[data-skin="cyber-dark"] .blocko-global-preview-host .preview-title,
[data-skin="cyber-dark"] .blocko-slice .part-preview-card .preview-title {
  color: var(--primary-hover, #22d3ee);
  text-shadow: 0 0 8px rgba(34, 211, 238, 0.5);
  letter-spacing: 0.5px;
}

[data-skin="cyber-dark"] .blocko-global-preview-host .part-day-date,
[data-skin="cyber-dark"] .blocko-global-preview-host .part-month-title {
  color: var(--primary, #06b6d4);
  text-shadow: 0 0 10px rgba(6, 182, 212, 0.4);
}

[data-skin="cyber-dark"] .blocko-global-preview-host .part-day-lunar-group {
  background: var(--cell-bg, #0b1329);
  border: 1px solid var(--cat-dev-border, #ec4899);
  box-shadow: inset 0 0 8px rgba(236, 72, 153, 0.1);
  color: var(--text-sub, #94a3b8);
}

[data-skin="cyber-dark"] .blocko-global-preview-host .part-month-stats {
  background: var(--cell-bg, #0b1329);
  border: 1px solid var(--primary, #06b6d4);
  color: var(--text-sub, #94a3b8);
}

[data-skin="cyber-dark"] .blocko-global-preview-host .part-agenda-item,
[data-skin="cyber-dark"] .blocko-global-preview-host .part-month-agenda-item {
  background: var(--cell-bg, #0b1329);
  border: 1px solid var(--card-border, rgba(255, 255, 255, 0.12));
  transition: all 0.2s ease;
}

[data-skin="cyber-dark"] .blocko-global-preview-host .part-agenda-item:hover,
[data-skin="cyber-dark"] .blocko-global-preview-host .part-month-agenda-item:hover {
  border-color: var(--accent, #ec4899);
  box-shadow: 0 0 14px rgba(236, 72, 153, 0.4);
  transform: translateX(-2px);
}

[data-skin="cyber-dark"] .blocko-global-preview-host .preview-time-bar,
[data-skin="cyber-dark"] .blocko-global-preview-host .preview-meta-section,
[data-skin="cyber-dark"] .blocko-global-preview-host .preview-notes-section {
  color: var(--text-sub, #94a3b8);
}

[data-skin="cyber-dark"] .blocko-global-preview-host .preview-actions .preview-btn {
  border: 1px solid var(--timeline-border, #1e293b);
  border-radius: 8px;
}`;

const cyberDarkManifest = SkinManifestSchema.parse({
  ...manifestJson,
  tokens: cyberDarkTokens,
  css_override: cyberDarkCss
});

export const cyberDarkSkin: SkinPackageDefinition = {
  id: 'cyber-dark',
  bundle_id: 'com.blocko.skin.cyber-dark',
  name: '赛博霓虹 (暗夜)',
  author: 'Blocko Cyberpunk Studio',
  description: '深邃暗夜基调，霓虹青粉边缘发光脉冲与赛博数码弹入',
  thumbnail: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg.trim())}`,
  isDownloaded: true,
  version: '4.7.0',
  tokens: cyberDarkTokens,
  rawCss: cyberDarkCss,
  manifest: cyberDarkManifest,
  assets: { preview: 'preview.svg' }
};
