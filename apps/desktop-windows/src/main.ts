import { TauriWindowAdapter } from './adapters/tauri-window.adapter';
import { TauriNotificationAdapter } from './adapters/tauri-notify.adapter';
import { generateMonthMatrix } from '@blocko/ui';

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
      --bg: #f8fafc;
      --card-bg: #ffffff;
      --card-border: rgba(15, 23, 42, 0.07);
      --card-shadow: 0 4px 20px -2px rgba(15, 23, 42, 0.05), 0 2px 6px -1px rgba(15, 23, 42, 0.02);
      --text: #0f172a;
      --text-sub: #64748b;
      --primary: #2563eb;
      --primary-hover: #1d4ed8;
      --accent: #4f46e5;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Microsoft YaHei", sans-serif;
      min-height: 100vh;
      user-select: none;
      -webkit-font-smoothing: antialiased;
    }
    .desktop-container { max-width: 1200px; margin: 0 auto; padding: 28px 24px; }
    .desktop-header {
      display: flex; justify-content: space-between; align-items: center;
      margin-bottom: 24px; padding-bottom: 18px; border-bottom: 1px solid var(--card-border);
    }
    .desktop-brand { display: flex; align-items: center; gap: 14px; }
    .desktop-logo { font-size: 28px; }
    .desktop-title { font-size: 20px; font-weight: 700; letter-spacing: -0.02em; color: var(--text); }
    .desktop-subtitle { font-size: 12px; color: var(--text-sub); margin-top: 2px; }
    .desktop-controls { display: flex; align-items: center; gap: 8px; }
    .month-indicator { font-weight: 700; font-size: 16px; min-width: 120px; text-align: center; color: var(--text); }
    .btn {
      padding: 7px 14px; border-radius: 8px; border: 1px solid var(--card-border);
      cursor: pointer; font-size: 13px; font-weight: 500; transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .btn-ghost { background: #ffffff; color: var(--text); box-shadow: 0 1px 2px rgba(0,0,0,0.04); }
    .btn-ghost:hover { background: #f1f5f9; border-color: rgba(15, 23, 42, 0.12); }
    .btn-primary { background: var(--primary); color: #fff; border-color: var(--primary); box-shadow: 0 2px 6px rgba(37, 99, 235, 0.2); }
    .btn-primary:hover { background: var(--primary-hover); }
    .btn-accent { background: #eff6ff; color: var(--primary); border-color: #bfdbfe; font-weight: 600; }
    .btn-accent:hover { background: #dbeafe; }
    .desktop-main { display: grid; grid-template-columns: 1fr 340px; gap: 20px; }
    .desktop-card {
      background: var(--card-bg); border: 1px solid var(--card-border);
      border-radius: 14px; padding: 20px; box-shadow: var(--card-shadow);
    }
    .weekdays-bar {
      display: grid; grid-template-columns: repeat(7, 1fr); text-align: center;
      font-weight: 600; font-size: 13px; color: var(--text-sub); margin-bottom: 12px; padding-bottom: 10px;
      border-bottom: 1px solid var(--card-border);
    }
    .weekdays-bar .weekend { color: #d97706; }
    .calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); grid-auto-rows: 90px; gap: 8px; }
    .cell {
      background: #ffffff; border: 1px solid var(--card-border);
      border-radius: 9px; padding: 8px 10px; display: flex; flex-direction: column;
      justify-content: space-between; cursor: pointer; transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .cell:hover { background: #f8fafc; border-color: #cbd5e1; transform: translateY(-1px); box-shadow: 0 4px 10px rgba(15, 23, 42, 0.04); }
    .cell.today { border: 1.5px solid #3b82f6; background: #eff6ff; }
    .cell.other { opacity: 0.4; }
    .cell-top { display: flex; justify-content: space-between; align-items: center; }
    .cell-num { font-weight: 600; font-size: 15px; color: var(--text); }
    .cell-badge { font-size: 10px; padding: 1px 4px; border-radius: 4px; font-weight: 600; }
    .cell-badge.rest { background: #dcfce7; color: #15803d; }
    .cell-badge.work { background: #fee2e2; color: #b91c1c; }
    .cell-lunar { font-size: 11px; color: var(--text-sub); }
    .cell-lunar.term { color: #0284c7; font-weight: 600; }
    .desktop-sidebar { display: flex; flex-direction: column; gap: 16px; }
    .desktop-sidebar h3 { font-size: 15px; margin-bottom: 12px; font-weight: 600; color: var(--text); }
    .spec-list { list-style: none; display: flex; flex-direction: column; gap: 10px; font-size: 12.5px; color: var(--text-sub); }
    .spec-list strong { color: var(--text); }
    .tag { font-size: 10px; padding: 2px 6px; border-radius: 4px; font-weight: 600; margin-right: 6px; }
    .tag.green { background: #dcfce7; color: #15803d; }
    .tag.blue { background: #dbeafe; color: #1d4ed8; }
    .tag.purple { background: #f3e8ff; color: #7e22ce; }
    .details-content { font-size: 13px; line-height: 1.8; color: #334155; background: #f8fafc; border: 1px solid var(--card-border); padding: 14px; border-radius: 10px; }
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
        bHtml = c.holiday.isWork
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
            <div style="font-weight: 700; font-size: 16px; color: #0f172a; margin-bottom: 8px; letter-spacing: -0.01em;">${c.dateKey}</div>
            <div style="margin-bottom: 3px;"><strong>农历：</strong>${c.lunar.lunarMonthChinese}${c.lunar.lunarDayChinese}</div>
            <div style="margin-bottom: 3px;"><strong>干支：</strong>${c.lunar.yearGanZhi}年 【${c.lunar.yearShengXiao}】</div>
            <div style="margin-bottom: 3px;"><strong>节气：</strong>${c.lunar.solarTerm || '无'}</div>
            <div style="margin-bottom: 3px;"><strong>休班：</strong>${c.holiday ? `${c.holiday.name} (${c.holiday.isWork ? '需调休补班' : '休假放假'})` : '正常工作日/周末'}</div>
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
