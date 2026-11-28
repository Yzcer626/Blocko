import { SkinManifestSchema } from '@blocko/core';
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
  <!-- 罗盘外环与十字刻度 -->
  <circle cx="80" cy="45" r="36" fill="none" stroke="rgba(129, 140, 248, 0.25)" stroke-width="1.5" stroke-dasharray="2,3"/>
  <circle cx="80" cy="45" r="26" fill="none" stroke="url(#ring-grad)" stroke-width="2"/>
  <circle cx="80" cy="45" r="14" fill="rgba(129, 140, 248, 0.12)" stroke="rgba(56, 189, 248, 0.5)" stroke-width="1"/>
  <!-- 星点槽位 -->
  <circle cx="80" cy="19" r="3.5" fill="#38bdf8"/>
  <circle cx="106" cy="45" r="3" fill="#818cf8"/>
  <circle cx="80" cy="71" r="3" fill="#818cf8"/>
  <circle cx="54" cy="45" r="3" fill="#a855f7"/>
  <!-- 交叉天体轴线 -->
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
  '--celestial-ring-glow': '0 0 32px rgba(129, 140, 248, 0.35)',
  '--celestial-compass-dial': 'conic-gradient(from 0deg, rgba(99, 102, 241, 0.15), rgba(56, 189, 248, 0.25), rgba(168, 85, 247, 0.2), rgba(99, 102, 241, 0.15))',
  '--bg-canvas': '#060913',
  '--bg-surface': '#0c1224',
  '--bg-surface-hover': '#131b34',
  '--bg-muted': '#1e293b',
  '--text-primary': '#f1f5f9',
  '--text-secondary': '#94a3b8',
  '--border-subtle': 'rgba(99, 102, 241, 0.18)',
  '--border-strong': 'rgba(129, 140, 248, 0.35)',
  '--accent-primary': '#818cf8',
  '--accent-primary-hover': '#a5b4fc',
  '--accent-text': '#060913',
  '--status-rest': '#6ee7b7',
  '--status-work': '#fda4af',
  '--status-indicator': '#38bdf8',
  '--shadow-sm': '0 2px 8px rgba(2, 6, 23, 0.55)',
  '--shadow-md': '0 12px 32px rgba(2, 6, 23, 0.7)',
  '--shadow-lg': '0 16px 40px rgba(2, 6, 23, 0.85)'
};

export const astrolabeCompassCss = `:root[data-skin="astrolabe-compass"] {
  --bg: #060913;
  --card-bg: #0c1224;
  --card-border: rgba(99, 102, 241, 0.28);
  --card-shadow: 0 12px 40px rgba(2, 6, 23, 0.75), 0 0 24px rgba(99, 102, 241, 0.15);
  --text-main: #f1f5f9;
  --text-sub: #94a3b8;
  --text-muted: #64748b;
  --primary: #818cf8;
  --primary-hover: #a5b4fc;
  --accent: #38bdf8;
  --today-bg: rgba(129, 140, 248, 0.2);
  --today-border: #818cf8;
  --cell-bg: #0a0f1d;
  --cell-hover: #131b34;
  --timeline-border: rgba(99, 102, 241, 0.18);
  --slice-bg: rgba(129, 140, 248, 0.22);
  --switcher-bg: rgba(255, 255, 255, 0.08);
  --weekend-color: #f59e0b;
  --solar-term-color: #38bdf8;
  --badge-rest-bg: rgba(52, 211, 153, 0.2);
  --badge-rest-text: #6ee7b7;
  --badge-work-bg: rgba(244, 63, 94, 0.2);
  --badge-work-text: #fda4af;
  --cat-work-bg: rgba(129, 140, 248, 0.22);
  --cat-work-border: #818cf8;
  --cat-life-bg: rgba(56, 189, 248, 0.22);
  --cat-life-border: #38bdf8;
  --cat-dev-bg: rgba(168, 85, 247, 0.22);
  --cat-dev-border: #a855f7;
  --cat-health-bg: rgba(245, 158, 11, 0.22);
  --cat-health-border: #f59e0b;
  --celestial-ring-radius: 280px;
  --celestial-ring-glow: 0 0 32px rgba(129, 140, 248, 0.35);
  --celestial-compass-dial: conic-gradient(from 0deg, rgba(99, 102, 241, 0.15), rgba(56, 189, 248, 0.25), rgba(168, 85, 247, 0.2), rgba(99, 102, 241, 0.15));
  --bg-canvas: #060913;
  --bg-surface: #0c1224;
  --bg-surface-hover: #131b34;
  --bg-muted: #1e293b;
  --text-primary: #f1f5f9;
  --text-secondary: #94a3b8;
  --border-subtle: rgba(99, 102, 241, 0.18);
  --border-strong: rgba(129, 140, 248, 0.35);
  --accent-primary: #818cf8;
  --accent-primary-hover: #a5b4fc;
  --accent-text: #060913;
  --status-rest: #6ee7b7;
  --status-work: #fda4af;
  --status-indicator: #38bdf8;
  --shadow-sm: 0 2px 8px rgba(2, 6, 23, 0.55);
  --shadow-md: 0 12px 32px rgba(2, 6, 23, 0.7);
  --shadow-lg: 0 16px 40px rgba(2, 6, 23, 0.85);
}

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
  animation: astrolabe-orbit-expand 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  transform-origin: center center;
}

.blocko-global-preview-host[data-preview-state="closing"] .part-slot-preview,
.blocko-global-preview-host[data-preview-state="closing"] .part-month-preview,
.blocko-global-preview-host[data-preview-state="closing"] .part-preview-card,
.blocko-global-preview-host[data-preview-state="closing"] .part-event-detail-preview {
  animation: astrolabe-orbit-retract 0.22s cubic-bezier(0.4, 0, 1, 1) forwards;
  transform-origin: center center;
}

[data-skin="astrolabe-compass"] .blocko-global-preview-host .blocko-card,
[data-skin="astrolabe-compass"] .blocko-slice .part-preview-card {
  background: radial-gradient(circle at top right, rgba(19, 28, 56, 0.92), var(--card-bg, #0c1224));
  backdrop-filter: blur(18px);
  border: 1px solid var(--border-strong, rgba(129, 140, 248, 0.35));
  box-shadow: var(--card-shadow, 0 16px 40px rgba(2, 6, 23, 0.75)), inset 0 0 20px rgba(99, 102, 241, 0.12);
  border-radius: 14px;
  color: var(--text-main, #f1f5f9);
}

[data-skin="astrolabe-compass"] .blocko-global-preview-host .card-header h3,
[data-skin="astrolabe-compass"] .blocko-global-preview-host .preview-title,
[data-skin="astrolabe-compass"] .blocko-slice .part-preview-card .preview-title {
  color: var(--primary-hover, #a5b4fc);
  text-shadow: 0 0 10px rgba(165, 180, 252, 0.5);
  letter-spacing: 0.8px;
  font-weight: 600;
}

[data-skin="astrolabe-compass"] .blocko-global-preview-host .part-day-date,
[data-skin="astrolabe-compass"] .blocko-global-preview-host .part-month-title {
  color: var(--primary, #818cf8);
  text-shadow: 0 0 12px rgba(129, 140, 248, 0.45);
}

[data-skin="astrolabe-compass"] .blocko-global-preview-host .part-day-lunar-group {
  background: var(--cell-bg, #0a0f1d);
  border: 1px solid var(--accent, #38bdf8);
  box-shadow: inset 0 0 10px rgba(56, 189, 248, 0.1);
  border-radius: 8px;
  color: var(--text-sub, #94a3b8);
}

[data-skin="astrolabe-compass"] .blocko-global-preview-host .part-month-stats {
  background: var(--cell-bg, #0a0f1d);
  border: 1px solid var(--border-strong, rgba(129, 140, 248, 0.35));
  border-radius: 8px;
  color: var(--text-sub, #94a3b8);
}

[data-skin="astrolabe-compass"] .blocko-global-preview-host .part-agenda-item,
[data-skin="astrolabe-compass"] .blocko-global-preview-host .part-month-agenda-item {
  background: var(--cell-bg, #0a0f1d);
  border: 1px solid var(--card-border, rgba(99, 102, 241, 0.28));
  border-radius: 6px;
  transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}

[data-skin="astrolabe-compass"] .blocko-global-preview-host .part-agenda-item:hover,
[data-skin="astrolabe-compass"] .blocko-global-preview-host .part-month-agenda-item:hover {
  border-color: var(--accent, #38bdf8);
  box-shadow: 0 0 16px rgba(56, 189, 248, 0.35);
  transform: translateY(-1px) scale(1.01);
}

[data-skin="astrolabe-compass"] .blocko-global-preview-host .preview-time-bar,
[data-skin="astrolabe-compass"] .blocko-global-preview-host .preview-meta-section,
[data-skin="astrolabe-compass"] .blocko-global-preview-host .preview-notes-section {
  color: var(--text-sub, #94a3b8);
}

[data-skin="astrolabe-compass"] .blocko-global-preview-host .preview-actions .preview-btn {
  border: 1px solid var(--card-border, rgba(99, 102, 241, 0.28));
  border-radius: 8px;
}

/* Scoped radial_ring viewport & mobile layout overrides */
[data-skin="astrolabe-compass"] .blocko-canvas-viewport[data-topology-type="radial_ring"],
[data-skin="astrolabe-compass"] .m-month-matrix-wrapper,
[data-skin="astrolabe-compass"] #m-week-timeline-viewport,
[data-skin="astrolabe-compass"] #m-day-timeline-viewport,
[data-skin="astrolabe-compass"] #m-view-container-year {
  background: radial-gradient(circle at center, #0b1126 0%, var(--bg, #060913) 70%, #03050a 100%);
}

[data-skin="astrolabe-compass"] .m-month-matrix-wrapper {
  height: 350px !important;
  min-height: 350px !important;
  max-height: 350px !important;
  flex: 0 0 350px !important;
  overflow: visible !important;
  touch-action: pan-y !important;
  margin-bottom: 0px !important;
  background: radial-gradient(circle at center, rgba(16, 24, 52, 0.95) 0%, rgba(6, 9, 19, 0.98) 75%) !important;
  border-bottom: 1px solid rgba(129, 140, 248, 0.25) !important;
  border-radius: 0 0 16px 16px !important;
  box-shadow: 0 8px 32px rgba(2, 6, 23, 0.8) !important;
}

[data-skin="astrolabe-compass"] .m-weekdays,
[data-skin="astrolabe-compass"] .m-grid-prev,
[data-skin="astrolabe-compass"] .m-grid-next,
[data-skin="astrolabe-compass"] .m-week-h-spacer-l,
[data-skin="astrolabe-compass"] .m-week-h-spacer-r,
[data-skin="astrolabe-compass"] #m-week-hours-col,
[data-skin="astrolabe-compass"] #m-day-hours-col {
  display: none !important;
}

[data-skin="astrolabe-compass"] .m-month-swiper-viewport {
  overflow: visible !important;
  width: 100% !important;
  height: 100% !important;
  flex: 1 !important;
}

[data-skin="astrolabe-compass"] .m-month-fold-wrapper {
  width: 100% !important;
  height: 100% !important;
  transform: none !important;
}

[data-skin="astrolabe-compass"] .m-month-swiper-track {
  width: 100% !important;
  height: 100% !important;
  transform: none !important;
  display: flex !important;
}

[data-skin="astrolabe-compass"] #m-calendar-grid {
  display: flex !important;
  width: 100% !important;
  height: 100% !important;
  flex: 1 1 100% !important;
  grid-template-columns: none !important;
  grid-template-rows: none !important;
  gap: 0 !important;
  padding: 0 !important;
  align-items: center !important;
  justify-content: center !important;
  background: transparent !important;
}

[data-skin="astrolabe-compass"] .m-month-bottom-sheet-viewport {
  flex: 1 !important;
  min-height: 0 !important;
  overflow: hidden !important;
}

[data-skin="astrolabe-compass"] #m-week-header,
[data-skin="astrolabe-compass"] #m-day-header {
  border-bottom: 1px solid rgba(129, 140, 248, 0.25) !important;
  background: rgba(12, 18, 36, 0.9) !important;
  backdrop-filter: blur(12px) !important;
  min-height: 40px !important;
  padding: 0 !important;
}

[data-skin="astrolabe-compass"] #m-week-timeline-viewport,
[data-skin="astrolabe-compass"] #m-day-timeline-viewport {
  overflow: hidden !important;
  background: transparent !important;
}

[data-skin="astrolabe-compass"] #m-week-timeline-scroll,
[data-skin="astrolabe-compass"] #m-day-timeline-scroll {
  display: flex !important;
  flex-direction: column !important;
  overflow-y: auto !important;
  overflow-x: hidden !important;
  border: none !important;
  background: transparent !important;
  border-radius: 0 !important;
  padding-bottom: 60px !important;
  height: 100% !important;
}

[data-skin="astrolabe-compass"] #m-week-columns,
[data-skin="astrolabe-compass"] #m-day-column {
  display: flex !important;
  flex-direction: column !important;
  width: 100% !important;
  height: auto !important;
  min-height: auto !important;
  background: transparent !important;
  background-image: none !important;
  padding: 0 !important;
}

[data-skin="astrolabe-compass"] #m-year-grid {
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  width: 100% !important;
  height: 100% !important;
  flex: 1 !important;
  grid-template-columns: none !important;
  overflow: hidden !important;
}

[data-skin="astrolabe-compass"] .astrolabe-dial-container {
  position: relative;
  width: 100%;
  height: 350px;
  min-height: 350px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  user-select: none;
  flex-shrink: 0;
}

[data-skin="astrolabe-compass"] .astrolabe-agenda-card {
  width: 100%;
  margin-top: 8px;
  margin-bottom: 12px;
  background: rgba(12, 18, 36, 0.85);
  border: 1px solid var(--card-border, rgba(129, 140, 248, 0.28));
  border-radius: 12px;
  padding: 12px;
  box-shadow: 0 4px 20px rgba(2, 6, 23, 0.5);
  box-sizing: border-box;
}

[data-skin="astrolabe-compass"] .astrolabe-agenda-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--timeline-border, rgba(129, 140, 248, 0.18));
  padding-bottom: 8px;
  margin-bottom: 8px;
}

[data-skin="astrolabe-compass"] .astrolabe-agenda-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--accent, #38bdf8);
  display: flex;
  align-items: center;
  gap: 6px;
}

[data-skin="astrolabe-compass"] .astrolabe-agenda-sub {
  font-size: 11px;
  color: var(--text-sub, #94a3b8);
}

[data-skin="astrolabe-compass"] .astrolabe-agenda-empty {
  color: var(--text-muted, #64748b);
  font-size: 11px;
  text-align: center;
  padding: 16px 0;
}

[data-skin="astrolabe-compass"] .astrolabe-agenda-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

[data-skin="astrolabe-compass"] .astrolabe-agenda-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: rgba(15, 23, 42, 0.7);
  border: 1px solid rgba(99, 102, 241, 0.22);
  border-left-width: 3px;
  border-radius: 6px;
  padding: 8px 10px;
  cursor: pointer;
  transition: all 0.18s ease;
}

[data-skin="astrolabe-compass"] .astrolabe-agenda-item:hover {
  border-color: var(--accent, #38bdf8);
  transform: translateY(-1px);
}

[data-skin="astrolabe-compass"] .astrolabe-agenda-item-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-main, #f1f5f9);
}

[data-skin="astrolabe-compass"] .astrolabe-agenda-item-time {
  font-size: 10px;
  color: var(--text-sub, #94a3b8);
  margin-top: 2px;
}

[data-skin="astrolabe-compass"] .astrolabe-agenda-add-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
  padding: 8px;
  margin-top: 8px;
  background: rgba(129, 140, 248, 0.12);
  border: 1px dashed rgba(129, 140, 248, 0.35);
  border-radius: 6px;
  color: var(--primary-hover, #a5b4fc);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.15s ease;
}

[data-skin="astrolabe-compass"] .astrolabe-agenda-add-btn:hover {
  background: rgba(129, 140, 248, 0.2);
  border-color: var(--accent, #38bdf8);
  color: var(--accent, #38bdf8);
}

[data-skin="astrolabe-compass"] .astrolabe-celestial-canvas {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

[data-skin="astrolabe-compass"] .astrolabe-orbit-ring {
  position: absolute;
  border-radius: 50%;
  border: 1px dashed rgba(129, 140, 248, 0.22);
  box-shadow: inset 0 0 16px rgba(99, 102, 241, 0.08), 0 0 16px rgba(99, 102, 241, 0.08);
  pointer-events: none;
}

[data-skin="astrolabe-compass"] .astrolabe-center-hub {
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

[data-skin="astrolabe-compass"] .astrolabe-center-title {
  color: var(--accent, #38bdf8);
  font-weight: 700;
  font-size: 13px;
  letter-spacing: 0.5px;
  text-shadow: 0 0 8px rgba(56, 189, 248, 0.5);
}

[data-skin="astrolabe-compass"] .astrolabe-center-sub {
  color: var(--text-sub, #94a3b8);
  font-size: 10px;
  margin-top: 2px;
}

[data-skin="astrolabe-compass"] .astrolabe-node {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(129, 140, 248, 0.3);
  color: var(--text-main, #f1f5f9);
  cursor: pointer;
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.22s, box-shadow 0.22s;
  z-index: 5;
}

[data-skin="astrolabe-compass"] .astrolabe-node:hover,
[data-skin="astrolabe-compass"] .astrolabe-node.selected {
  border-color: var(--accent, #38bdf8);
  transform: translate(-50%, -50%) scale(1.15);
  box-shadow: 0 0 18px rgba(56, 189, 248, 0.6);
  background: rgba(30, 41, 59, 0.95);
  z-index: 15;
}

[data-skin="astrolabe-compass"] .astrolabe-node.is-today {
  border-color: var(--accent, #38bdf8);
  box-shadow: 0 0 16px rgba(56, 189, 248, 0.5);
  animation: astrolabe-star-pulse 3s infinite ease-in-out;
}

[data-skin="astrolabe-compass"] .astrolabe-node-day {
  font-weight: 700;
  font-size: 12px;
  line-height: 1;
}

[data-skin="astrolabe-compass"] .astrolabe-node-lunar {
  font-size: 8.5px;
  color: var(--text-sub, #94a3b8);
  margin-top: 2px;
  transform: scale(0.9);
}

[data-skin="astrolabe-compass"] .astrolabe-node-dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--accent, #38bdf8);
  margin-top: 2px;
  box-shadow: 0 0 6px var(--accent, #38bdf8);
}

[data-skin="astrolabe-compass"] .astrolabe-ray-pointer {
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

[data-skin="astrolabe-compass"] .astrolabe-event-arc {
  fill: none;
  stroke-linecap: round;
  cursor: pointer;
  transition: stroke-width 0.2s, opacity 0.2s, filter 0.2s;
}

[data-skin="astrolabe-compass"] .astrolabe-event-arc:hover {
  stroke-width: 9px;
  filter: drop-shadow(0 0 8px rgba(56, 189, 248, 0.8));
}`;

const astrolabeCompassManifest = SkinManifestSchema.parse({
  ...manifestJson,
  tokens: astrolabeCompassTokens,
  css_override: astrolabeCompassCss
});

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
  manifest: astrolabeCompassManifest,
  assets: { preview: 'preview.svg' }
};
