import { WebNotificationAdapter } from './adapters/web-notification.adapter';
import { WebWindowAdapter } from './adapters/web-window.adapter';
import { generateMonthMatrix, MonthMatrixCell } from '@blocko/ui';

// 1. Service Worker: Register only in production to prevent caching Vite HMR development modules
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('[PWA] Service Worker registration failed:', err);
      });
    });
  } else {
    // In dev mode, unregister any active service worker so it doesn't intercept or cache Vite files
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const reg of registrations) {
        reg.unregister();
      }
    });
  }
}

// 2. Initialize Platform Adapters
export const notificationScheduler = new WebNotificationAdapter({
  enableAudio: true,
  onInAppBanner: (notif) => {
    const banner = document.createElement('div');
    banner.className = 'blocko-inapp-banner';
    banner.innerHTML = `<strong>${notif.title}</strong><p>${notif.body}</p>`;
    document.body.appendChild(banner);
    setTimeout(() => {
      banner.classList.add('fade-out');
      setTimeout(() => banner.remove(), 300);
    }, 4000);
  }
});

export const windowService = new WebWindowAdapter();

// 3. PWA install prompt handler
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e as BeforeInstallPromptEvent;
  const installBtn = document.getElementById('btn-pwa-install');
  if (installBtn) {
    installBtn.style.display = 'inline-block';
    installBtn.addEventListener('click', async () => {
      if (deferredPrompt) {
        await deferredPrompt.prompt();
        deferredPrompt = null;
        installBtn.style.display = 'none';
      }
    });
  }
});

// 4. Mount Visual Calendar Experience UI into #app
function initAppUI() {
  const app = document.getElementById('app');
  if (!app) return;

  const now = new Date();
  let currentYear = now.getFullYear();
  let currentMonth = now.getMonth() + 1;

  app.innerHTML = `
    <div class="blocko-container">
      <header class="blocko-header">
        <div class="blocko-brand">
          <img class="blocko-logo-img" src="/logo.jpg" alt="时块" />
          <div>
            <h1 class="blocko-title">时块</h1>
            <p class="blocko-subtitle">轻量级高自由度模块化离线日历引擎</p>
          </div>
        </div>
        <div class="blocko-controls">
          <button id="btn-prev" class="btn btn-ghost">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
            上个月
          </button>
          <span id="current-month-label" class="month-indicator"></span>
          <button id="btn-next" class="btn btn-ghost">
            下个月
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>
          </button>
          <button id="btn-today" class="btn btn-primary">今天</button>
          <button id="btn-test-notif" class="btn btn-accent">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
            测试通知
          </button>
        </div>
      </header>

      <main class="blocko-main">
        <section class="blocko-card calendar-section">
          <div class="weekdays-bar">
            <span>周一</span><span>周二</span><span>周三</span><span>周四</span><span>周五</span><span class="weekend">周六</span><span class="weekend">周日</span>
          </div>
          <div id="calendar-grid" class="calendar-grid"></div>
        </section>

        <aside class="blocko-sidebar">
          <div class="blocko-card status-card">
            <div class="card-header">
              <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              <h3>当日详情与中国历法</h3>
            </div>
            <div id="selected-day-details" class="day-details-content">
              点击左侧任意日期以查看公历、农历、廿四节气与法定节假日调休状态。
            </div>
          </div>

          <div class="blocko-card feature-card">
            <div class="card-header">
              <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
              <h3>内核与模块状态</h3>
            </div>
            <ul class="feature-list">
              <li><span class="badge ok">✓</span> <strong>@blocko/core</strong>: 农历/节气/调休/几何排版计算</li>
              <li><span class="badge ok">✓</span> <strong>@blocko/ui</strong>: 42格月矩阵与重叠日程染色算法</li>
              <li><span class="badge ok">✓</span> <strong>@blocko/pal</strong>: Web Notification & PWA 适配层</li>
              <li><span class="badge ok">✓</span> <strong>Offline PWA</strong>: Service Worker 离线全缓存</li>
            </ul>
          </div>
        </aside>
      </main>
    </div>
  `;

  // Inject Styles
  const style = document.createElement('style');
  style.textContent = `
    :root {
      --bg: #f8fafc;
      --card-bg: #ffffff;
      --card-border: rgba(15, 23, 42, 0.07);
      --card-shadow: 0 4px 20px -2px rgba(15, 23, 42, 0.05), 0 2px 6px -1px rgba(15, 23, 42, 0.02);
      --text-main: #0f172a;
      --text-sub: #64748b;
      --text-muted: #94a3b8;
      --primary: #2563eb;
      --primary-hover: #1d4ed8;
      --accent: #4f46e5;
      --today-bg: #eff6ff;
      --today-border: #3b82f6;
      --other-month: rgba(148, 163, 184, 0.45);
      --cell-bg: #ffffff;
      --cell-hover: #f8fafc;
      --holiday-work: #dc2626;
      --holiday-rest: #16a34a;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--bg);
      color: var(--text-main);
      font-family: "Plus Jakarta Sans", "Noto Sans SC", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      min-height: 100vh;
      -webkit-font-smoothing: antialiased;
    }
    .blocko-container {
      max-width: 1240px;
      margin: 0 auto;
      padding: 32px 24px;
    }
    .blocko-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      margin-bottom: 28px;
      padding-bottom: 22px;
      border-bottom: 1px solid var(--card-border);
    }
    .blocko-brand {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .blocko-logo-img {
      width: 46px;
      height: 46px;
      border-radius: 12px;
      object-fit: cover;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.08);
      border: 1px solid var(--card-border);
    }
    .blocko-title {
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text-main);
      line-height: 1.15;
    }
    .blocko-subtitle { font-size: 13px; color: var(--text-sub); margin-top: 3px; }
    .blocko-controls { display: flex; align-items: center; gap: 8px; }
    .month-indicator { font-weight: 700; font-size: 17px; min-width: 130px; text-align: center; color: var(--text-main); }
    .btn-icon { width: 14px; height: 14px; vertical-align: -2px; }
    .card-header { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
    .section-icon { width: 18px; height: 18px; color: var(--primary); }
    .btn {
      padding: 8px 16px;
      border-radius: 9px;
      border: 1px solid var(--card-border);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .btn-ghost { background: #ffffff; color: var(--text-main); box-shadow: 0 1px 2px rgba(0,0,0,0.04); }
    .btn-ghost:hover { background: #f1f5f9; border-color: rgba(15, 23, 42, 0.12); }
    .btn-primary { background: var(--primary); color: #fff; border-color: var(--primary); box-shadow: 0 2px 6px rgba(37, 99, 235, 0.2); }
    .btn-primary:hover { background: var(--primary-hover); }
    .btn-accent { background: #f8fafc; color: var(--text-main); border-color: #cbd5e1; }
    .btn-accent:hover { background: #f1f5f9; }
    .blocko-main { display: grid; grid-template-columns: 1fr 340px; gap: 24px; }
    @media (max-width: 860px) {
      .blocko-main { grid-template-columns: 1fr; }
    }
    .blocko-card {
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 16px;
      padding: 22px;
      box-shadow: var(--card-shadow);
    }
    .weekdays-bar {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      text-align: center;
      font-weight: 600;
      font-size: 13px;
      color: var(--text-sub);
      padding-bottom: 14px;
      margin-bottom: 12px;
      border-bottom: 1px solid var(--card-border);
    }
    .weekdays-bar .weekend { color: #d97706; }
    .calendar-grid {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      grid-auto-rows: 94px;
      gap: 8px;
    }
    .calendar-cell {
      background: var(--cell-bg);
      border: 1px solid var(--card-border);
      border-radius: 10px;
      padding: 9px 10px;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      position: relative;
      transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .calendar-cell:hover {
      background: var(--cell-hover);
      border-color: #cbd5e1;
      transform: translateY(-1px);
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.05);
    }
    .calendar-cell.other-month { opacity: 0.4; }
    .calendar-cell.today {
      background: var(--today-bg);
      border: 1.5px solid var(--today-border);
    }
    .calendar-cell.selected {
      border: 1.5px solid var(--primary);
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.15);
    }
    .cell-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .cell-day {
      font-size: 15px;
      font-weight: 600;
      color: var(--text-main);
    }
    .cell-badge {
      font-size: 10px;
      padding: 1px 4px;
      border-radius: 4px;
      font-weight: 600;
    }
    .cell-badge.rest { background: #dcfce7; color: #15803d; }
    .cell-badge.work { background: #fee2e2; color: #b91c1c; }
    .cell-lunar {
      font-size: 11px;
      color: var(--text-sub);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .cell-lunar.solar-term {
      color: #0284c7;
      font-weight: 600;
    }
    .blocko-sidebar { display: flex; flex-direction: column; gap: 20px; }
    .blocko-sidebar h3 { font-size: 15px; margin-bottom: 12px; font-weight: 600; color: var(--text-main); }
    .day-details-content {
      font-size: 13.5px;
      line-height: 1.7;
      color: #334155;
      background: #f8fafc;
      border: 1px solid var(--card-border);
      padding: 16px;
      border-radius: 12px;
    }
    .feature-list { list-style: none; display: flex; flex-direction: column; gap: 10px; font-size: 13px; color: var(--text-sub); }
    .feature-list strong { color: var(--text-main); }
    .badge.ok {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 18px;
      height: 18px;
      background: #10b981;
      color: #fff;
      border-radius: 50%;
      font-size: 10px;
      margin-right: 6px;
    }
    .blocko-inapp-banner {
      position: fixed;
      top: 24px;
      right: 24px;
      background: #ffffff;
      border: 1px solid var(--card-border);
      color: var(--text-main);
      padding: 14px 20px;
      border-radius: 12px;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.1);
      z-index: 9999;
      animation: slideIn 0.3s ease;
    }
    .blocko-inapp-banner.fade-out {
      opacity: 0;
      transition: opacity 0.3s ease;
    }
    @keyframes slideIn {
      from { transform: translateX(100%); }
      to { transform: translateX(0); }
    }
  `;
  document.head.appendChild(style);

  // Render Calendar Grid
  function renderCalendar(year: number, month: number) {
    const monthLabel = document.getElementById('current-month-label');
    if (monthLabel) {
      monthLabel.textContent = `${year}年 ${String(month).padStart(2, '0')}月`;
    }

    const grid = document.getElementById('calendar-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const cells = generateMonthMatrix(year, month, true);

    cells.forEach((cell) => {
      const cellEl = document.createElement('div');
      cellEl.className = `calendar-cell ${!cell.isCurrentMonth ? 'other-month' : ''} ${cell.isToday ? 'today' : ''}`;
      
      let badgeHtml = '';
      if (cell.holiday) {
        badgeHtml = cell.holiday.isWork
          ? `<span class="cell-badge work">班</span>`
          : `<span class="cell-badge rest">休</span>`;
      }

      const isSolarTerm = !!cell.lunar.solarTerm;
      cellEl.innerHTML = `
        <div class="cell-header">
          <span class="cell-day">${cell.day}</span>
          ${badgeHtml}
        </div>
        <div class="cell-lunar ${isSolarTerm ? 'solar-term' : ''}">${cell.displayLunarText}</div>
      `;

      cellEl.addEventListener('click', () => {
        document.querySelectorAll('.calendar-cell').forEach((c) => c.classList.remove('selected'));
        cellEl.classList.add('selected');
        showDayDetails(cell);
      });

      grid.appendChild(cellEl);
    });
  }

  function showDayDetails(cell: MonthMatrixCell) {
    const detailsContainer = document.getElementById('selected-day-details');
    if (!detailsContainer) return;

    const holidayDesc = cell.holiday
      ? `${cell.holiday.name} (${cell.holiday.isWork ? '需调休补班' : '法定公休放假'})`
      : '无特殊法定节假日';

    detailsContainer.innerHTML = `
      <div style="font-size: 17px; font-weight: 700; margin-bottom: 10px; color: #1e293b; letter-spacing: -0.01em;">
        ${cell.dateKey}
      </div>
      <div style="margin-bottom: 4px;"><strong>农历：</strong>${cell.lunar.lunarMonthChinese}${cell.lunar.lunarDayChinese}</div>
      <div style="margin-bottom: 4px;"><strong>干支生肖：</strong>${cell.lunar.yearGanZhi}年 【${cell.lunar.yearShengXiao}】</div>
      <div style="margin-bottom: 4px;"><strong>廿四节气：</strong>${cell.lunar.solarTerm || '无节气'}</div>
      <div style="margin-bottom: 4px;"><strong>休假状态：</strong>${holidayDesc}</div>
      <div style="margin-top: 14px; font-size: 12px; color: #64748b; border-top: 1px dashed rgba(15, 23, 42, 0.08); padding-top: 8px;">
        ✓ 状态由 <code>@blocko/core</code> 本地免网络离线算法计算生成。
      </div>
    `;
  }

  // Event Listeners
  document.getElementById('btn-prev')?.addEventListener('click', () => {
    currentMonth--;
    if (currentMonth < 1) {
      currentMonth = 12;
      currentYear--;
    }
    renderCalendar(currentYear, currentMonth);
  });

  document.getElementById('btn-next')?.addEventListener('click', () => {
    currentMonth++;
    if (currentMonth > 12) {
      currentMonth = 1;
      currentYear++;
    }
    renderCalendar(currentYear, currentMonth);
  });

  document.getElementById('btn-today')?.addEventListener('click', () => {
    const today = new Date();
    currentYear = today.getFullYear();
    currentMonth = today.getMonth() + 1;
    renderCalendar(currentYear, currentMonth);
  });

  document.getElementById('btn-test-notif')?.addEventListener('click', () => {
    notificationScheduler.schedule({
      id: `test-${Date.now()}`,
      title: '时块 · Blocko 通知提醒',
      body: '离线引擎通知测试成功！支持零后台免心跳本地唤醒。',
      triggerTimestamp: Date.now() + 500
    });
  });

  // Initial render
  renderCalendar(currentYear, currentMonth);
}

// Initialize on DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAppUI);
} else {
  initAppUI();
}
