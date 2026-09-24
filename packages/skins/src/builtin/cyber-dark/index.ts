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
  '--cat-health-border': '#f59e0b'
};

export const cyberDarkCss = `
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

.blocko-global-preview-host[data-preview-active="true"] .part-slot-preview,
.blocko-global-preview-host[data-preview-active="true"] .part-month-preview {
  animation: cyber-dock-glow-slide 0.32s cubic-bezier(0.2, 0.9, 0.3, 1) forwards;
}

.blocko-global-preview-host .blocko-card {
  background: rgba(15, 23, 42, 0.88);
  backdrop-filter: blur(16px);
  border: 1px solid rgba(6, 182, 212, 0.35);
  box-shadow: 0 0 24px rgba(6, 182, 212, 0.15), inset 0 0 16px rgba(6, 182, 212, 0.05);
  border-radius: 12px;
}
.blocko-global-preview-host .card-header h3 {
  color: #22d3ee;
  text-shadow: 0 0 8px rgba(34, 211, 238, 0.5);
  letter-spacing: 0.5px;
}
.blocko-global-preview-host .part-day-date,
.blocko-global-preview-host .part-month-title {
  color: #06b6d4;
  text-shadow: 0 0 10px rgba(6, 182, 212, 0.4);
}
.blocko-global-preview-host .part-day-lunar-group {
  background: rgba(11, 19, 41, 0.9);
  border: 1px solid rgba(236, 72, 153, 0.3);
  box-shadow: inset 0 0 8px rgba(236, 72, 153, 0.1);
}
.blocko-global-preview-host .part-month-stats {
  background: rgba(11, 19, 41, 0.9);
  border: 1px solid rgba(6, 182, 212, 0.3);
}
.blocko-global-preview-host .part-agenda-item,
.blocko-global-preview-host .part-month-agenda-item {
  background: rgba(11, 19, 41, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.1);
  transition: all 0.2s ease;
}
.blocko-global-preview-host .part-agenda-item:hover,
.blocko-global-preview-host .part-month-agenda-item:hover {
  border-color: #ec4899;
  box-shadow: 0 0 14px rgba(236, 72, 153, 0.4);
  transform: translateX(-2px);
}
`;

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
  manifest: {
    ...manifestJson,
    tokens: cyberDarkTokens,
    css_override: cyberDarkCss
  } as SkinPackageDefinition['manifest']
};
