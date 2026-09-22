import { TauriWindowAdapter } from './adapters/tauri-window.adapter';
import { TauriNotificationAdapter } from './adapters/tauri-notify.adapter';
import { generateMonthMatrix } from '@blocko/ui';
import { getHolidayStatus, getLunarDateInfo } from '@blocko/core';

export const windowAdapter = new TauriWindowAdapter();
export const notificationAdapter = new TauriNotificationAdapter();

// Setup global hotkey (Win+Alt+C) listener
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.altKey && e.code === 'KeyC') {
      e.preventDefault();
      console.log('[Desktop] Quick capture hotkey triggered');
      windowAdapter.setMode('mini-widget');
    }
  });
}

function initDesktopApp() {
  const app = document.getElementById('app');
  if (!app) return;

  const now = new Date();
  let currentYear = now.getFullYear();
  let currentMonth = now.getMonth() + 1;

  app.innerHTML = `
    <div class="desktop-container">
      <header class="desktop-header">
        <div class="desktop-brand">
          <div class="desktop-logo">🪟</div>
          <div>
            <h1 class="desktop-title">时块 · Blocko Desktop (Windows)</h1>
            <p class="desktop-subtitle">基于 Tauri 2.0 + Rust 架构 | 零后台硬件常驻 | 计划任务唤醒</p>
          </div>
        </div>
        <div class="desktop-controls">
          <button id="btn-prev" class="btn btn-ghost">◀ 上个月</button>
          <span id="current-month-label" class="month-indicator"></span>
          <button id="btn-next" class="btn btn-ghost">下个月 ▶</button>
          <button id="btn-today" class="btn btn-primary">今天</button>
          <button id="btn-mode-widget" class="btn btn-accent">🗗 迷你小窗 (Win+Alt+C)</button>
          <button id="btn-mode-standard" class="btn btn-ghost">🗖 标准大窗</button>
        </div>
      </header>

      <main class="desktop-main">
        <section class="desktop-card calendar-section">
          <div class="weekdays-bar">
            <span>周一</span><span>周二</span><span>周三</span><span>周四</span><span>周五</span><span class="weekend">周六</span><span class="weekend">周日</span>
          </div>
          <div id="calendar-grid" class="calendar-grid"></div>
        </section>

        <aside class="desktop-sidebar">
          <div class="desktop-card info-card">
            <h3>🖥️ Windows 原生能力就绪</h3>
            <ul class="spec-list">
              <li><span class="tag green">原生托盘</span> 托盘常驻与右键菜单已就绪 (Cargo.toml + main.rs)</li>
              <li><span class="tag green">零后台调度</span> 接入 Windows Task Scheduler 计划任务唤醒</li>
              <li><span class="tag blue">双窗体形态</span> 支持标准主窗 (Main) 与桌面悬浮小组件 (Widget)</li>
              <li><span class="tag purple">数据存储</span> 本地原生 SQLite (rusqlite) 高速离线存储</li>
            </ul>
          </div>

          <div class="desktop-card details-card">
            <h3>📅 选中日期历法详情</h3>
            <div id="selected-day-details" class="details-content">
              点击左侧日期查看农历、节气与国务院节假日调休状态。
            </div>
          </div>
        </aside>
      </main>
    </div>
  `;

  // Desktop Style
  const style = document.createElement('style');
  style.textContent = `
    :root {
      --bg: #090d16;
      --card-bg: rgba(17, 24, 39, 0.85);
      --card-border: rgba(255, 255, 255, 0.08);
      --text: #f3f4f6;
      --text-sub: #9ca3af;
      --primary: #2563eb;
      --accent: #7c3aed;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: radial-gradient(circle at 50% 0%, #172554 0%, var(--bg) 100%);
      color: var(--text);
      font-family: "Segoe UI Variable Text", "Microsoft YaHei", sans-serif;
      min-height: 100vh;
      user-select: none;
    }
    .desktop-container { max-width: 1200px; margin: 0 auto; padding: 24px; }
    .desktop-header {
      display: flex; justify-content: space-between; align-items: center;
      margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid var(--card-border);
    }
    .desktop-brand { display: flex; align-items: center; gap: 14px; }
    .desktop-logo { font-size: 30px; }
    .desktop-title { font-size: 22px; font-weight: 700; }
    .desktop-subtitle { font-size: 12px; color: var(--text-sub); }
    .desktop-controls { display: flex; align-items: center; gap: 8px; }
    .month-indicator { font-weight: 700; font-size: 16px; min-width: 120px; text-align: center; }
    .btn {
      padding: 6px 12px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.1);
      cursor: pointer; font-size: 13px; font-weight: 500; transition: all 0.2s;
    }
    .btn-ghost { background: rgba(255,255,255,0.05); color: #e5e7eb; }
    .btn-ghost:hover { background: rgba(255,255,255,0.12); }
    .btn-primary { background: var(--primary); color: #fff; border: none; }
    .btn-primary:hover { filter: brightness(1.1); }
    .btn-accent { background: var(--accent); color: #fff; border: none; }
    .desktop-main { display: grid; grid-template-columns: 1fr 340px; gap: 20px; }
    .desktop-card {
      background: var(--card-bg); border: 1px solid var(--card-border);
      border-radius: 12px; padding: 18px; backdrop-filter: blur(8px);
    }
    .weekdays-bar {
      display: grid; grid-template-columns: repeat(7, 1fr); text-align: center;
      font-weight: 600; font-size: 13px; color: var(--text-sub); margin-bottom: 10px;
    }
    .weekdays-bar .weekend { color: #fbbf24; }
    .calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); grid-auto-rows: 90px; gap: 6px; }
    .cell {
      background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.05);
      border-radius: 8px; padding: 8px; display: flex; flex-direction: column;
      justify-content: space-between; cursor: pointer; transition: 0.15s;
    }
    .cell:hover { background: rgba(255,255,255,0.08); border-color: rgba(255,255,255,0.2); }
    .cell.today { border: 1.5px solid #3b82f6; background: rgba(59, 130, 246, 0.15); }
    .cell.other { opacity: 0.35; }
    .cell-top { display: flex; justify-content: space-between; align-items: center; }
    .cell-num { font-weight: bold; font-size: 15px; }
    .cell-badge { font-size: 10px; padding: 1px 4px; border-radius: 3px; }
    .cell-badge.rest { background: rgba(16, 185, 129, 0.2); color: #34d399; }
    .cell-badge.work { background: rgba(239, 68, 68, 0.2); color: #f87171; }
    .cell-lunar { font-size: 11px; color: var(--text-sub); }
    .cell-lunar.term { color: #38bdf8; font-weight: 600; }
    .desktop-sidebar { display: flex; flex-direction: column; gap: 16px; }
    .desktop-sidebar h3 { font-size: 15px; margin-bottom: 10px; }
    .spec-list { list-style: none; display: flex; flex-direction: column; gap: 10px; font-size: 12px; }
    .tag { font-size: 10px; padding: 2px 6px; border-radius: 4px; font-weight: bold; margin-right: 6px; }
    .tag.green { background: #065f46; color: #a7f3d0; }
    .tag.blue { background: #1e40af; color: #bfdbfe; }
    .tag.purple { background: #581c87; color: #e9d5ff; }
    .details-content { font-size: 13px; line-height: 1.8; color: #d1d5db; background: rgba(0,0,0,0.3); padding: 12px; border-radius: 8px; }
  `;
  document.head.appendChild(style);

  function renderGrid(y: number, m: number) {
    const label = document.getElementById('current-month-label');
    if (label) label.textContent = `${y}年 ${String(m).padStart(2, '0')}月`;

    const grid = document.getElementById('calendar-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const cells = generateMonthMatrix(y, m, true);
    cells.forEach((c) => {
      const el = document.createElement('div');
      el.className = `cell ${!c.isCurrentMonth ? 'other' : ''} ${c.isToday ? 'today' : ''}`;
      let bHtml = '';
      if (c.holiday) {
        bHtml = c.holiday.isWorkday
          ? `<span class="cell-badge work">班</span>`
          : `<span class="cell-badge rest">休</span>`;
      }
      el.innerHTML = `
        <div class="cell-top">
          <span class="cell-num">${c.day}</span>
          ${bHtml}
        </div>
        <div class="cell-lunar ${c.lunar.solarTerm ? 'term' : ''}">${c.displayLunarText}</div>
      `;
      el.addEventListener('click', () => {
        const det = document.getElementById('selected-day-details');
        if (det) {
          det.innerHTML = `
            <div style="font-weight: bold; font-size: 16px; color: #60a5fa; margin-bottom: 6px;">${c.dateKey}</div>
            <div>农历：${c.lunar.lunarYearChinese} ${c.lunar.lunarMonthChinese}${c.lunar.lunarDayChinese}</div>
            <div>干支：${c.lunar.ganzhiYear}年 【${c.lunar.zodiac}】</div>
            <div>节气：${c.lunar.solarTerm || '无'}</div>
            <div>休班：${c.holiday ? `${c.holiday.name} (${c.holiday.isWorkday ? '需调休补班' : '休假放假'})` : '正常工作日/周末'}</div>
          `;
        }
      });
      grid.appendChild(el);
    });
  }

  // Bind controls
  document.getElementById('btn-prev')?.addEventListener('click', () => {
    currentMonth--;
    if (currentMonth < 1) { currentMonth = 12; currentYear--; }
    renderGrid(currentYear, currentMonth);
  });
  document.getElementById('btn-next')?.addEventListener('click', () => {
    currentMonth++;
    if (currentMonth > 12) { currentMonth = 1; currentYear++; }
    renderGrid(currentYear, currentMonth);
  });
  document.getElementById('btn-today')?.addEventListener('click', () => {
    const t = new Date();
    currentYear = t.getFullYear();
    currentMonth = t.getMonth() + 1;
    renderGrid(currentYear, currentMonth);
  });
  document.getElementById('btn-mode-widget')?.addEventListener('click', () => {
    windowAdapter.setMode('mini-widget');
  });
  document.getElementById('btn-mode-standard')?.addEventListener('click', () => {
    windowAdapter.setMode('standard');
  });

  renderGrid(currentYear, currentMonth);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initDesktopApp);
} else {
  initDesktopApp();
}
