import type { SkinPackageDefinition } from '../../types';
import manifestJson from './manifest.json';

const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90">
  <defs>
    <radialGradient id="space-grad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#0b1126"/>
      <stop offset="100%" stop-color="#060913"/>
    </radialGradient>
    <linearGradient id="ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#818cf8"/>
      <stop offset="50%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#a855f7"/>
    </linearGradient>
  </defs>
  <rect width="160" height="90" fill="url(#space-grad)"/>
  <circle cx="80" cy="45" r="36" fill="none" stroke="rgba(129, 140, 248, 0.25)" stroke-width="1.5" stroke-dasharray="2,3"/>
  <circle cx="80" cy="45" r="26" fill="none" stroke="url(#ring-grad)" stroke-width="2"/>
  <circle cx="80" cy="45" r="14" fill="rgba(129, 140, 248, 0.12)" stroke="rgba(56, 189, 248, 0.5)" stroke-width="1"/>
  <circle cx="80" cy="19" r="3.5" fill="#38bdf8"/>
  <circle cx="106" cy="45" r="3" fill="#818cf8"/>
  <circle cx="80" cy="71" r="3" fill="#818cf8"/>
  <circle cx="54" cy="45" r="3" fill="#a855f7"/>
  <line x1="80" y1="5" x2="80" y2="85" stroke="rgba(99, 102, 241, 0.3)" stroke-width="0.8"/>
  <line x1="40" y1="45" x2="120" y2="45" stroke="rgba(99, 102, 241, 0.3)" stroke-width="0.8"/>
  <circle cx="80" cy="45" r="3" fill="#f1f5f9"/>
</svg>`;

export const astrolabeCompassTokens: Record<string, string> = {
  '--bg': '#060913',
  '--card-bg': '#0c1224',
  '--card-border': 'rgba(99, 102, 241, 0.28)',
  '--card-shadow': '0 12px 40px rgba(2, 6, 23, 0.75), 0 0 24px rgba(99, 102, 241, 0.15)',
  '--text-main': '#f1f5f9',
  '--text-sub': '#94a3b8',
  '--text-muted': '#64748b',
  '--primary': '#818cf8',
  '--primary-hover': '#a5b4fc',
  '--accent': '#38bdf8',
  '--today-bg': 'rgba(129, 140, 248, 0.2)',
  '--today-border': '#818cf8',
  '--cell-bg': '#0a0f1d',
  '--cell-hover': '#131b34',
  '--timeline-border': 'rgba(99, 102, 241, 0.18)',
  '--slice-bg': 'rgba(129, 140, 248, 0.22)',
  '--switcher-bg': 'rgba(255, 255, 255, 0.08)',
  '--weekend-color': '#f59e0b',
  '--solar-term-color': '#38bdf8',
  '--badge-rest-bg': 'rgba(52, 211, 153, 0.2)',
  '--badge-rest-text': '#6ee7b7',
  '--badge-work-bg': 'rgba(244, 63, 94, 0.2)',
  '--badge-work-text': '#fda4af',
  '--cat-work-bg': 'rgba(129, 140, 248, 0.22)',
  '--cat-work-border': '#818cf8',
  '--cat-life-bg': 'rgba(56, 189, 248, 0.22)',
  '--cat-life-border': '#38bdf8',
  '--cat-dev-bg': 'rgba(168, 85, 247, 0.22)',
  '--cat-dev-border': '#a855f7',
  '--cat-health-bg': 'rgba(245, 158, 11, 0.22)',
  '--cat-health-border': '#f59e0b',
  '--celestial-ring-radius': '280px',
  '--celestial-ring-glow': '0 0 32px rgba(129, 140, 248, 0.35)'
};

export const astrolabeCompassCss = `
@keyframes astrolabe-orbit-expand {
  0% {
    opacity: 0;
    transform: scale(0.92) rotate(-8deg);
    filter: drop-shadow(0 0 24px rgba(129, 140, 248, 0.9));
  }
  60% {
    transform: scale(1.02) rotate(1deg);
  }
  100% {
    opacity: 1;
    transform: scale(1) rotate(0deg);
    filter: drop-shadow(0 0 10px rgba(129, 140, 248, 0.25));
  }
}

@keyframes astrolabe-orbit-retract {
  0% {
    opacity: 1;
    transform: scale(1) rotate(0deg);
  }
  100% {
    opacity: 0;
    transform: scale(0.92) rotate(6deg);
    filter: drop-shadow(0 0 4px rgba(129, 140, 248, 0));
  }
}

@keyframes astrolabe-star-pulse {
  0%, 100% {
    opacity: 0.6;
    box-shadow: 0 0 8px rgba(129, 140, 248, 0.4);
  }
  50% {
    opacity: 1;
    box-shadow: 0 0 18px rgba(56, 189, 248, 0.85);
  }
}

.blocko-global-preview-host[data-preview-active="true"]:not([data-preview-state="closing"]) .part-slot-preview,
.blocko-global-preview-host[data-preview-active="true"]:not([data-preview-state="closing"]) .part-month-preview,
.blocko-global-preview-host[data-preview-active="true"]:not([data-preview-state="closing"]) .part-event-detail-preview {
  animation: astrolabe-orbit-expand 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  transform-origin: center center;
}

.blocko-global-preview-host[data-preview-state="closing"] .part-slot-preview,
.blocko-global-preview-host[data-preview-state="closing"] .part-month-preview,
.blocko-global-preview-host[data-preview-state="closing"] .part-event-detail-preview {
  animation: astrolabe-orbit-retract 0.22s cubic-bezier(0.4, 0, 1, 1) forwards;
  transform-origin: center center;
}

.blocko-global-preview-host .blocko-card {
  background: radial-gradient(circle at top right, rgba(19, 28, 56, 0.92), rgba(12, 18, 36, 0.95));
  backdrop-filter: blur(18px);
  border: 1px solid rgba(129, 140, 248, 0.35);
  box-shadow: 0 16px 40px rgba(2, 6, 23, 0.75), inset 0 0 20px rgba(99, 102, 241, 0.12);
  border-radius: 14px;
}

.blocko-global-preview-host .card-header h3 {
  color: #a5b4fc;
  text-shadow: 0 0 10px rgba(165, 180, 252, 0.5);
  letter-spacing: 0.8px;
  font-weight: 600;
}

.blocko-global-preview-host .part-day-date,
.blocko-global-preview-host .part-month-title {
  color: #818cf8;
  text-shadow: 0 0 12px rgba(129, 140, 248, 0.45);
}

.blocko-global-preview-host .part-day-lunar-group {
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(56, 189, 248, 0.35);
  box-shadow: inset 0 0 10px rgba(56, 189, 248, 0.1);
  border-radius: 8px;
}

.blocko-global-preview-host .part-month-stats {
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(129, 140, 248, 0.3);
  border-radius: 8px;
}

.blocko-global-preview-host .part-agenda-item,
.blocko-global-preview-host .part-month-agenda-item {
  background: rgba(15, 23, 42, 0.75);
  border: 1px solid rgba(99, 102, 241, 0.22);
  border-radius: 6px;
  transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}

.blocko-global-preview-host .part-agenda-item:hover,
.blocko-global-preview-host .part-month-agenda-item:hover {
  border-color: #38bdf8;
  box-shadow: 0 0 16px rgba(56, 189, 248, 0.35);
  transform: translateY(-1px) scale(1.01);
}

.blocko-canvas-viewport[data-topology-type="radial_ring"],
[data-skin="astrolabe-compass"] .m-month-matrix-wrapper,
[data-skin="astrolabe-compass"] #m-week-timeline-viewport,
[data-skin="astrolabe-compass"] #m-day-timeline-viewport,
[data-skin="astrolabe-compass"] #m-view-container-year {
  background: radial-gradient(circle at center, #0b1126 0%, #060913 70%, #03050a 100%);
}

.astrolabe-dial-container {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  user-select: none;
}

.astrolabe-celestial-canvas {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.astrolabe-orbit-ring {
  position: absolute;
  border-radius: 50%;
  border: 1px dashed rgba(129, 140, 248, 0.22);
  box-shadow: inset 0 0 16px rgba(99, 102, 241, 0.08), 0 0 16px rgba(99, 102, 241, 0.08);
  pointer-events: none;
}

.astrolabe-center-hub {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: radial-gradient(circle at center, rgba(30, 41, 59, 0.95), rgba(15, 23, 42, 0.9));
  border: 1px solid rgba(129, 140, 248, 0.4);
  box-shadow: 0 0 24px rgba(99, 102, 241, 0.25), inset 0 0 12px rgba(56, 189, 248, 0.2);
  z-index: 10;
  text-align: center;
  pointer-events: auto;
}

.astrolabe-center-title {
  color: #38bdf8;
  font-weight: 700;
  font-size: 13px;
  letter-spacing: 0.5px;
  text-shadow: 0 0 8px rgba(56, 189, 248, 0.5);
}

.astrolabe-center-sub {
  color: #94a3b8;
  font-size: 10px;
  margin-top: 2px;
}

.astrolabe-node {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(129, 140, 248, 0.3);
  color: #e2e8f0;
  cursor: pointer;
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.22s, box-shadow 0.22s;
  z-index: 5;
}

.astrolabe-node:hover,
.astrolabe-node.selected {
  border-color: #38bdf8;
  transform: translate(-50%, -50%) scale(1.15) !important;
  box-shadow: 0 0 18px rgba(56, 189, 248, 0.6);
  background: rgba(30, 41, 59, 0.95);
  z-index: 15;
}

.astrolabe-node.is-today {
  border-color: #38bdf8;
  box-shadow: 0 0 16px rgba(56, 189, 248, 0.5);
  animation: astrolabe-star-pulse 3s infinite ease-in-out;
}

.astrolabe-node-day {
  font-weight: 700;
  font-size: 12px;
  line-height: 1;
}

.astrolabe-node-lunar {
  font-size: 8.5px;
  color: #94a3b8;
  margin-top: 2px;
  transform: scale(0.9);
}

.astrolabe-node-dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #38bdf8;
  margin-top: 2px;
  box-shadow: 0 0 6px #38bdf8;
}

.astrolabe-ray-pointer {
  position: absolute;
  top: 50%;
  left: 50%;
  height: 2px;
  background: linear-gradient(to right, rgba(56, 189, 248, 0), rgba(56, 189, 248, 0.9) 80%, #ffffff 100%);
  transform-origin: 0 50%;
  pointer-events: none;
  box-shadow: 0 0 8px rgba(56, 189, 248, 0.7);
  z-index: 8;
}

.astrolabe-event-arc {
  fill: none;
  stroke-linecap: round;
  cursor: pointer;
  transition: stroke-width 0.2s, opacity 0.2s, filter 0.2s;
}

.astrolabe-event-arc:hover {
  stroke-width: 9px !important;
  filter: drop-shadow(0 0 8px rgba(56, 189, 248, 0.8));
}
`;

export const astrolabeCompassSkin: SkinPackageDefinition = {
  id: 'astrolabe-compass',
  bundle_id: 'com.blocko.skin.astrolabe-compass',
  name: '星轨罗盘 · 宿度周天',
  author: 'Blocko Celestial Observatory',
  description: '古今天文星象与天体仪美学，极坐标环形时空罗盘、星辉流光旋转脉冲与星云宿度展开',
  thumbnail: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg.trim())}`,
  isDownloaded: false,
  version: '4.7.0',
  tokens: astrolabeCompassTokens,
  rawCss: astrolabeCompassCss,
  manifest: {
    ...manifestJson,
    tokens: astrolabeCompassTokens,
    css_override: astrolabeCompassCss
  } as unknown as SkinPackageDefinition['manifest']
};

