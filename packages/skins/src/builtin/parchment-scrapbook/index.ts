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
  '--cat-health-border': '#d97706'
};

export const parchmentScrapbookCss = `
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

.blocko-global-preview-host[data-preview-active="true"] .part-slot-preview,
.blocko-global-preview-host[data-preview-active="true"] .part-month-preview {
  animation: parchment-dock-unfold 0.38s cubic-bezier(0.34, 1.4, 0.64, 1) forwards;
  transform-origin: top right;
}

.blocko-global-preview-host .blocko-card {
  background: #fffdf9;
  border: 2px dashed #d6caa9;
  border-radius: 6px;
  box-shadow: 0 8px 24px rgba(180, 83, 9, 0.08);
  position: relative;
}
.blocko-global-preview-host .card-header {
  border-bottom: 2px dashed #e7dfcb;
  padding-bottom: 8px;
}
.blocko-global-preview-host .card-header h3 {
  color: #b45309;
  font-family: serif, "Noto Serif SC", sans-serif;
  font-weight: 700;
  letter-spacing: 1px;
}
.blocko-global-preview-host .part-day-date,
.blocko-global-preview-host .part-month-title {
  color: #78350f;
  font-family: serif, "Noto Serif SC", sans-serif;
}
.blocko-global-preview-host .part-day-lunar-group {
  background: #fbf6ec;
  border: 1px solid #e7dfcb;
  border-radius: 4px;
  color: #78716c;
}
.blocko-global-preview-host .part-agenda-item,
.blocko-global-preview-host .part-month-agenda-item {
  background: #fefce8;
  border: 1px solid #fef08a;
  border-radius: 4px;
  box-shadow: 0 2px 6px rgba(180, 83, 9, 0.05);
  transition: all 0.2s ease;
}
.blocko-global-preview-host .part-agenda-item:hover,
.blocko-global-preview-host .part-month-agenda-item:hover {
  border-color: #b45309;
  transform: translateY(-2px) rotate(-0.5deg);
  box-shadow: 0 4px 10px rgba(180, 83, 9, 0.12);
}
`;

export const parchmentScrapbookSkin: SkinPackageDefinition = {
  id: 'parchment-scrapbook',
  bundle_id: 'com.blocko.skin.parchment-scrapbook',
  name: '复古手账 · 撕纸便签',
  author: 'Vintage Paper Studio',
  description: '复古手账便签风格，微倾斜纸张展开动效、虚线缝合边与暖琥珀印章质感',
  thumbnail: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg.trim())}`,
  isDownloaded: false,
  version: '4.7.0',
  tokens: parchmentScrapbookTokens,
  rawCss: parchmentScrapbookCss,
  manifest: {
    ...manifestJson,
    tokens: parchmentScrapbookTokens,
    css_override: parchmentScrapbookCss
  } as SkinPackageDefinition['manifest']
};
