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
          <div class="blocko-logo">B</div>
          <div>
            <h1 class="blocko-title">时块 · Blocko</h1>
            <p class="blocko-subtitle">轻量级高自由度模块化离线日历引擎</p>
          </div>
        </div>
        <div class="blocko-controls">
          <button id="btn-prev" class="btn btn-ghost">◀ 上个月</button>
          <span id="current-month-label" class="month-indicator"></span>
          <button id="btn-next" class="btn btn-ghost">下个月 ▶</button>
          <button id="btn-today" class="btn btn-primary">回到今天</button>
          <button id="btn-test-notif" class="btn btn-accent">🔔 测试通知</button>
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
            <h3>📅 当日详情与中国历法</h3>
            <div id="selected-day-details" class="day-details-content">
              点击左侧任意日期以查看公历、农历、廿四节气与法定节假日调休状态。
            </div>
          </div>

          <div class="blocko-card feature-card">
            <h3>⚡ 内核与模块状态</h3>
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
      --bg: #0f172a;
      --card-bg: rgba(30, 41, 59, 0.7);
      --card-border: rgba(255, 255, 255, 0.08);
      --text-main: #f8fafc;
      --text-sub: #94a3b8;
      --primary: #3b82f6;
      --primary-hover: #2563eb;
      --accent: #8b5cf6;
      --today-bg: rgba(59, 130, 246, 0.2);
      --today-border: #3b82f6;
      --other-month: rgba(148, 163, 184, 0.3);
      --holiday-work: #ef4444;
      --holiday-rest: #10b981;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: radial-gradient(circle at 50% 0%, #1e1e38 0%, var(--bg) 100%);
      color: var(--text-main);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      min-height: 100vh;
    }
    .blocko-container {
      max-width: 1240px;
      margin: 0 auto;
      padding: 24px;
    }
    .blocko-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      margin-bottom: 24px;
      padding-bottom: 20px;
      border-bottom: 1px solid var(--card-border);
    }
    .blocko-brand {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .blocko-logo {
      width: 44px;
      height: 44px;
      background: linear-gradient(135deg, #3b82f6, #8b5cf6);
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 900;
      font-size: 24px;
      color: #fff;
      box-shadow: 0 8px 20px rgba(59, 130, 246, 0.3);
    }
    .blocko-title { font-size: 24px; font-weight: 700; }
    .blocko-subtitle { font-size: 13px; color: var(--text-sub); }
    .blocko-controls { display: flex; align-items: center; gap: 8px; }
    .month-indicator { font-weight: 700; font-size: 18px; min-width: 130px; text-align: center; }
    .btn {
      padding: 8px 14px;
      border-radius: 8px;
      border: 1px solid transparent;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.2s ease;
    }
    .btn-ghost { background: rgba(255,255,255,0.06); color: var(--text-main); }
    .btn-ghost:hover { background: rgba(255,255,255,0.12); }
    .btn-primary { background: var(--primary); color: #fff; }
    .btn-primary:hover { background: var(--primary-hover); }
    .btn-accent { background: var(--accent); color: #fff; }
    .btn-accent:hover { filter: brightness(1.1); }
    .blocko-main { display: grid; grid-template-columns: 1fr 340px; gap: 24px; }
    @media (max-width: 860px) {
      .blocko-main { grid-template-columns: 1fr; }
    }
    .blocko-card {
      background: var(--card-bg);
      backdrop-filter: blur(12px);
      border: 1px solid var(--card-border);
      border-radius: 16px;
      padding: 20px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.25);
    }
    .weekdays-bar {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      text-align: center;
      font-weight: 600;
      font-size: 14px;
      color: var(--text-sub);
      padding-bottom: 12px;
      margin-bottom: 12px;
      border-bottom: 1px solid var(--card-border);
    }
    .weekdays-bar .weekend { color: #f59e0b; }
    .calendar-grid {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      grid-auto-rows: 94px;
      gap: 8px;
    }
    .calendar-cell {
      background: rgba(255,255,255,0.02);
      border: 1px solid rgba(255,255,255,0.05);
      border-radius: 10px;
      padding: 8px;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      position: relative;
      transition: all 0.15s ease;
    }
    .calendar-cell:hover {
      background: rgba(255,255,255,0.08);
      transform: translateY(-2px);
      border-color: rgba(255,255,255,0.2);
    }
    .calendar-cell.other-month { opacity: 0.35; }
    .calendar-cell.today {
      background: var(--today-bg);
      border: 1.5px solid var(--today-border);
    }
    .calendar-cell.selected {
      border: 1.5px solid #8b5cf6;
      box-shadow: 0 0 12px rgba(139, 92, 246, 0.4);
    }
    .cell-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .cell-day {
      font-size: 16px;
      font-weight: 700;
    }
    .cell-badge {
      font-size: 10px;
      padding: 1px 4px;
      border-radius: 4px;
      font-weight: 700;
    }
    .cell-badge.rest { background: rgba(16, 185, 129, 0.2); color: #34d399; }
    .cell-badge.work { background: rgba(239, 68, 68, 0.2); color: #f87171; }
    .cell-lunar {
      font-size: 11px;
      color: var(--text-sub);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .cell-lunar.solar-term {
      color: #38bdf8;
      font-weight: 600;
    }
    .blocko-sidebar { display: flex; flex-direction: column; gap: 20px; }
    .blocko-sidebar h3 { font-size: 16px; margin-bottom: 12px; font-weight: 600; }
    .day-details-content {
      font-size: 14px;
      line-height: 1.7;
      color: #cbd5e1;
      background: rgba(0,0,0,0.2);
      padding: 14px;
      border-radius: 10px;
    }
    .feature-list { list-style: none; display: flex; flex-direction: column; gap: 10px; font-size: 13px; }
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
      top: 20px;
      right: 20px;
      background: #1e293b;
      border: 1px solid #3b82f6;
      color: #fff;
      padding: 14px 20px;
      border-radius: 10px;
      box-shadow: 0 10px 25px rgba(0,0,0,0.5);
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
      <div style="font-size: 18px; font-weight: bold; margin-bottom: 8px; color: #60a5fa;">
        ${cell.dateKey}
      </div>
      <div><strong>农历：</strong>${cell.lunar.lunarMonthChinese}${cell.lunar.lunarDayChinese}</div>
      <div><strong>干支生肖：</strong>${cell.lunar.yearGanZhi}年 【${cell.lunar.yearShengXiao}】</div>
      <div><strong>廿四节气：</strong>${cell.lunar.solarTerm || '无节气'}</div>
      <div><strong>休假状态：</strong>${holidayDesc}</div>
      <div style="margin-top: 10px; font-size: 12px; color: #94a3b8;">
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
