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
  '--cat-health-border': '#b87d3b'
};

export const morandiNatureCss = `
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

.blocko-global-preview-host[data-preview-active="true"] .part-slot-preview,
.blocko-global-preview-host[data-preview-active="true"] .part-month-preview {
  animation: morandi-dock-gentle-slide 0.36s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.blocko-global-preview-host .blocko-card {
  background: #faf8f5;
  border: 1.5px solid #ded0b6;
  border-radius: 16px;
  box-shadow: 0 6px 20px rgba(96, 114, 116, 0.08);
}
.blocko-global-preview-host .card-header h3 {
  color: #2c3333;
  font-weight: 600;
}
.blocko-global-preview-host .part-day-date,
.blocko-global-preview-host .part-month-title {
  color: #607274;
}
.blocko-global-preview-host .part-day-lunar-group {
  background: #ece7dd;
  border: 1px solid #ded0b6;
  border-radius: 12px;
  color: #607274;
}
.blocko-global-preview-host .part-agenda-item,
.blocko-global-preview-host .part-month-agenda-item {
  background: #ffffff;
  border: 1px solid #e2ded5;
  border-radius: 12px;
  transition: all 0.25s ease;
}
.blocko-global-preview-host .part-agenda-item:hover,
.blocko-global-preview-host .part-month-agenda-item:hover {
  border-color: #607274;
  background: #f9f8f4;
  transform: translateY(-2px);
}
`;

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
  manifest: {
    ...manifestJson,
    tokens: morandiNatureTokens,
    css_override: morandiNatureCss
  } as SkinPackageDefinition['manifest']
};
