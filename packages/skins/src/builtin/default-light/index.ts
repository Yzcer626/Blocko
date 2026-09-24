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
  '--cat-health-border': '#f59e0b'
};

export const defaultLightCss = `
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

.blocko-global-preview-host[data-preview-active="true"] .part-slot-preview,
.blocko-global-preview-host[data-preview-active="true"] .part-month-preview {
  animation: default-dock-slide-in 0.28s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

.blocko-global-preview-host .blocko-card {
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 4px 20px -2px rgba(15, 23, 42, 0.05);
  border-radius: 12px;
}
.blocko-global-preview-host .card-header h3 {
  color: #0f172a;
  font-weight: 600;
}
.blocko-global-preview-host .part-agenda-item {
  border: 1px solid #e2e8f0;
  transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}
.blocko-global-preview-host .part-agenda-item:hover {
  border-color: #2563eb;
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(37, 99, 235, 0.08);
}
`;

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
  manifest: {
    ...manifestJson,
    tokens: defaultLightTokens,
    css_override: defaultLightCss
  } as SkinPackageDefinition['manifest']
};
