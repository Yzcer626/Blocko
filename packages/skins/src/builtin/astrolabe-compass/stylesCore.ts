export const astrolabeCoreCss = `:root[data-skin="astrolabe-compass"] {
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
}`;
