import { SkinManifestSchema } from '@blocko/core';
import type { SkinPackageDefinition } from '../../types';
import manifestJson from './manifest.json';

const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90">
  <rect width="160" height="90" fill="#f8fafc"/>
  <rect x="10" y="10" width="140" height="15" rx="3" fill="#2563eb"/>
  <rect x="10" y="32" width="40" height="48" rx="4" fill="#ffffff" stroke="#cbd5e1"/>
  <rect x="56" y="32" width="40" height="48" rx="4" fill="#ffffff" stroke="#cbd5e1"/>
  <rect x="102" y="32" width="48" height="48" rx="4" fill="#eff6ff" stroke="#3b82f6"/>
</svg>`;

export const defaultLightTokens: Record<string, string> = {
  '--bg': '#f8fafc',
  '--card-bg': '#ffffff',
  '--card-border': 'rgba(15, 23, 42, 0.08)',
  '--card-shadow': '0 4px 20px -2px rgba(15, 23, 42, 0.05)',
  '--text-main': '#0f172a',
  '--text-sub': '#64748b',
  '--text-muted': '#94a3b8',
  '--primary': '#2563eb',
  '--primary-hover': '#1d4ed8',
  '--accent': '#4f46e5',
  '--today-bg': '#eff6ff',
  '--today-border': '#3b82f6',
  '--cell-bg': '#ffffff',
  '--cell-hover': '#f8fafc',
  '--timeline-border': '#e2e8f0',
  '--slice-bg': '#eff6ff',
  '--switcher-bg': '#e2e8f0',
  '--weekend-color': '#d97706',
  '--solar-term-color': '#0284c7',
  '--badge-rest-bg': '#dcfce7',
  '--badge-rest-text': '#15803d',
  '--badge-work-bg': '#fee2e2',
  '--badge-work-text': '#b91c1c',
  '--cat-work-bg': 'rgba(37, 99, 235, 0.12)',
  '--cat-work-border': '#2563eb',
  '--cat-life-bg': 'rgba(16, 185, 129, 0.12)',
  '--cat-life-border': '#10b981',
  '--cat-dev-bg': 'rgba(139, 92, 246, 0.12)',
  '--cat-dev-border': '#8b5cf6',
  '--cat-health-bg': 'rgba(245, 158, 11, 0.12)',
  '--cat-health-border': '#f59e0b',
  '--bg-canvas': '#f8fafc',
  '--bg-surface': '#ffffff',
  '--bg-surface-hover': '#f1f5f9',
  '--bg-muted': '#e2e8f0',
  '--text-primary': '#0f172a',
  '--text-secondary': '#475569',
  '--border-subtle': '#e2e8f0',
  '--border-strong': '#cbd5e1',
  '--accent-primary': '#2563eb',
  '--accent-primary-hover': '#1d4ed8',
  '--accent-text': '#ffffff',
  '--status-rest': '#ef4444',
  '--status-work': '#64748b',
  '--status-indicator': '#ef4444',
  '--shadow-sm': '0 1px 2px 0 rgba(15, 23, 42, 0.05)',
  '--shadow-md': '0 4px 12px -2px rgba(15, 23, 42, 0.08)',
  '--shadow-lg': '0 10px 24px -4px rgba(15, 23, 42, 0.1)'
};

export const defaultLightCss = `:root[data-skin="default-light"] {
  --bg: #f8fafc;
  --card-bg: #ffffff;
  --card-border: rgba(15, 23, 42, 0.08);
  --card-shadow: 0 4px 20px -2px rgba(15, 23, 42, 0.05);
  --text-main: #0f172a;
  --text-sub: #64748b;
  --text-muted: #94a3b8;
  --primary: #2563eb;
  --primary-hover: #1d4ed8;
  --accent: #4f46e5;
  --today-bg: #eff6ff;
  --today-border: #3b82f6;
  --cell-bg: #ffffff;
  --cell-hover: #f8fafc;
  --timeline-border: #e2e8f0;
  --slice-bg: #eff6ff;
  --switcher-bg: #e2e8f0;
  --weekend-color: #d97706;
  --solar-term-color: #0284c7;
  --badge-rest-bg: #dcfce7;
  --badge-rest-text: #15803d;
  --badge-work-bg: #fee2e2;
  --badge-work-text: #b91c1c;
  --cat-work-bg: rgba(37, 99, 235, 0.12);
  --cat-work-border: #2563eb;
  --cat-life-bg: rgba(16, 185, 129, 0.12);
  --cat-life-border: #10b981;
  --cat-dev-bg: rgba(139, 92, 246, 0.12);
  --cat-dev-border: #8b5cf6;
  --cat-health-bg: rgba(245, 158, 11, 0.12);
  --cat-health-border: #f59e0b;
  --bg-canvas: #f8fafc;
  --bg-surface: #ffffff;
  --bg-surface-hover: #f1f5f9;
  --bg-muted: #e2e8f0;
  --text-primary: #0f172a;
  --text-secondary: #475569;
  --border-subtle: #e2e8f0;
  --border-strong: #cbd5e1;
  --accent-primary: #2563eb;
  --accent-primary-hover: #1d4ed8;
  --accent-text: #ffffff;
  --status-rest: #ef4444;
  --status-work: #64748b;
  --status-indicator: #ef4444;
  --shadow-sm: 0 1px 2px 0 rgba(15, 23, 42, 0.05);
  --shadow-md: 0 4px 12px -2px rgba(15, 23, 42, 0.08);
  --shadow-lg: 0 10px 24px -4px rgba(15, 23, 42, 0.1);
}

@keyframes default-dock-slide-in {
  0% {
    opacity: 0;
    transform: translateX(32px) scale(0.98);
  }
  100% {
    opacity: 1;
    transform: translateX(0) scale(1);
  }
}

@keyframes default-dock-slide-out {
  0% {
    opacity: 1;
    transform: translateX(0) scale(1);
  }
  100% {
    opacity: 0;
    transform: translateX(28px) scale(0.98);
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
  animation: default-dock-slide-in 0.28s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

.blocko-global-preview-host[data-preview-state="closing"] .part-slot-preview,
.blocko-global-preview-host[data-preview-state="closing"] .part-month-preview,
.blocko-global-preview-host[data-preview-state="closing"] .part-preview-card,
.blocko-global-preview-host[data-preview-state="closing"] .part-event-detail-preview {
  animation: default-dock-slide-out 0.20s cubic-bezier(0.4, 0, 1, 1) forwards;
}

[data-skin="default-light"] .blocko-global-preview-host .blocko-card,
[data-skin="default-light"] .blocko-slice .part-preview-card {
  background: var(--card-bg, #ffffff);
  border: 1px solid var(--card-border, rgba(15, 23, 42, 0.08));
  box-shadow: var(--card-shadow, 0 4px 20px -2px rgba(15, 23, 42, 0.05));
  border-radius: 12px;
  color: var(--text-main, #0f172a);
}

[data-skin="default-light"] .blocko-global-preview-host .card-header h3,
[data-skin="default-light"] .blocko-global-preview-host .preview-title,
[data-skin="default-light"] .blocko-slice .part-preview-card .preview-title {
  color: var(--text-main, #0f172a);
  font-weight: 600;
}

[data-skin="default-light"] .blocko-global-preview-host .part-day-date,
[data-skin="default-light"] .blocko-global-preview-host .part-month-title {
  color: var(--primary, #2563eb);
  font-weight: 700;
}

[data-skin="default-light"] .blocko-global-preview-host .part-day-lunar-group,
[data-skin="default-light"] .blocko-global-preview-host .part-month-stats {
  background: var(--bg-surface-hover, #f1f5f9);
  border: 1px solid var(--timeline-border, #e2e8f0);
  border-radius: 8px;
  color: var(--text-sub, #64748b);
}

[data-skin="default-light"] .blocko-global-preview-host .part-agenda-item,
[data-skin="default-light"] .blocko-global-preview-host .part-month-agenda-item {
  background: var(--cell-bg, #ffffff);
  border: 1px solid var(--timeline-border, #e2e8f0);
  border-radius: 8px;
  transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

[data-skin="default-light"] .blocko-global-preview-host .part-agenda-item:hover,
[data-skin="default-light"] .blocko-global-preview-host .part-month-agenda-item:hover {
  border-color: var(--primary, #2563eb);
  transform: translateY(-1px);
  box-shadow: var(--shadow-md, 0 4px 12px rgba(37, 99, 235, 0.08));
}

[data-skin="default-light"] .blocko-global-preview-host .preview-inner,
[data-skin="default-light"] .blocko-slice .part-preview-card .preview-inner {
  color: var(--text-main, #0f172a);
}

[data-skin="default-light"] .blocko-global-preview-host .preview-time-bar,
[data-skin="default-light"] .blocko-global-preview-host .preview-meta-section,
[data-skin="default-light"] .blocko-global-preview-host .preview-notes-section {
  color: var(--text-sub, #64748b);
}

[data-skin="default-light"] .blocko-global-preview-host .preview-actions .preview-btn {
  border: 1px solid var(--timeline-border, #e2e8f0);
  border-radius: 8px;
}`;

const defaultLightManifest = SkinManifestSchema.parse({
  ...manifestJson,
  tokens: defaultLightTokens,
  css_override: defaultLightCss
});

export const defaultLightSkin: SkinPackageDefinition = {
  id: 'default-light',
  bundle_id: 'com.blocko.skin.default-light',
  name: '经典明亮 (默认)',
  author: 'Blocko Design Lab',
  description: '清爽明朗的默认极简日历，平滑右侧弹性停靠展开与极简设计',
  thumbnail: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg.trim())}`,
  isDownloaded: true,
  version: '4.7.0',
  tokens: defaultLightTokens,
  rawCss: defaultLightCss,
  manifest: defaultLightManifest,
  assets: { preview: 'preview.svg' }
};
