export const astrolabeDialCss = `/* Scoped radial_ring viewport & mobile layout overrides */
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
