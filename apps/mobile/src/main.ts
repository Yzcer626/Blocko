import { MobileSlidingWindowScheduler } from './adapters/mobile-sliding-scheduler';
import { generateMonthMatrix } from '@blocko/ui';

export const mobileScheduler = new MobileSlidingWindowScheduler();

// Listen to native app state transition (sceneDidEnterBackground / appStateChange)
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      mobileScheduler.rebalance();
    }
  });
}

function initMobileApp() {
  const app = document.getElementById('app');
  if (!app) return;

  const now = new Date();
  let currentYear = now.getFullYear();
  let currentMonth = now.getMonth() + 1;

  app.innerHTML = `
    <div class="mobile-device-wrapper">
      <div class="mobile-status-bar">
        <span>09:41</span>
        <div class="mobile-status-icons">
          <svg class="status-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>
          <svg class="status-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="16" height="10" rx="2" ry="2"/><line x1="22" y1="11" x2="22" y2="13"/></svg>
        </div>
      </div>

      <header class="mobile-header">
        <div class="header-main">
          <img class="mobile-logo-img" src="/logo.jpg" alt="时块" />
          <div>
            <h1 class="mobile-title">时块</h1>
            <p class="mobile-subtitle">轻量级高自由度模块化离线日历引擎 · 移动端</p>
          </div>
        </div>
        <div class="mobile-month-nav">
          <button id="m-btn-prev" class="m-btn">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
          <span id="m-month-label" class="m-month-text"></span>
          <button id="m-btn-next" class="m-btn">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>
          </button>
          <button id="m-btn-today" class="m-btn m-btn-primary">今</button>
        </div>
      </header>

      <main class="mobile-body">
        <div class="m-weekdays">
          <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span class="we">六</span><span class="we">日</span>
        </div>
        <div id="m-calendar-grid" class="m-grid"></div>

        <section class="mobile-card m-detail-card">
          <div class="card-title">
            <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            选中日期历法 & 调休
          </div>
          <div id="m-selected-details" class="card-desc">
            轻触上方日期单元格，查看离线农历算法推演。
          </div>
        </section>

        <section class="mobile-card m-android-spec">
          <div class="card-title">
            <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
            Android 硬件原生唤醒集成
          </div>
          <ul class="m-spec-list">
            <li><strong>RTC_WAKEUP 闹钟：</strong>穿透系统 Doze 低功耗休眠模式</li>
            <li><strong>BOOT_COMPLETED：</strong>开机广播自动恢复已设提醒队列</li>
            <li><strong>滑动窗口：</strong>60 个核心槽位 + 4 个即时动态预留槽</li>
          </ul>
        </section>
      </main>
    </div>
  `;

  const style = document.createElement('style');
  style.textContent = `
    :root {
      --m-bg: #ffffff;
      --m-card: #f8fafc;
      --m-border: rgba(15, 23, 42, 0.08);
      --m-text: #0f172a;
      --m-sub: #64748b;
      --m-accent: #2563eb;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #f1f5f9;
      color: var(--m-text);
      font-family: "Plus Jakarta Sans", "Noto Sans SC", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
      display: flex;
      justify-content: center;
      min-height: 100vh;
      padding: 16px;
      -webkit-font-smoothing: antialiased;
    }
    .mobile-device-wrapper {
      width: 100%;
      max-width: 420px;
      background: var(--m-bg);
      border-radius: 32px;
      border: 1px solid rgba(15, 23, 42, 0.1);
      box-shadow: 0 20px 50px -10px rgba(15, 23, 42, 0.12), 0 0 0 1px rgba(15, 23, 42, 0.05);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .mobile-status-bar {
      display: flex; justify-content: space-between; align-items: center;
      padding: 12px 20px 6px; font-size: 12px; font-weight: 600; color: #475569;
    }
    .mobile-status-icons { display: flex; align-items: center; gap: 6px; }
    .status-svg { width: 14px; height: 14px; }
    .mobile-header {
      padding: 14px 18px; border-bottom: 1px solid var(--m-border);
    }
    .header-main { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
    .mobile-logo-img {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      object-fit: cover;
      border: 1px solid var(--m-border);
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06);
    }
    .mobile-title { font-size: 20px; font-weight: 700; letter-spacing: -0.02em; color: var(--m-text); line-height: 1.15; }
    .mobile-subtitle { font-size: 11px; color: var(--m-sub); margin-top: 2px; }
    .mobile-month-nav {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
    }
    .m-month-text { font-size: 15px; font-weight: 700; color: var(--m-text); }
    .btn-icon { width: 12px; height: 12px; vertical-align: -1px; }
    .card-title { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; margin-bottom: 8px; color: var(--m-text); }
    .section-icon { width: 15px; height: 15px; color: var(--m-accent); }
    .m-btn {
      background: #f8fafc; border: 1px solid var(--m-border); color: var(--m-text);
      padding: 6px 12px; border-radius: 8px; font-size: 12px; cursor: pointer;
      font-weight: 500; transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .m-btn:hover { background: #f1f5f9; }
    .m-btn-primary { background: var(--m-accent); color: #fff; border-color: var(--m-accent); }
    .m-btn-primary:hover { background: #1d4ed8; }
    .mobile-body { padding: 16px; display: flex; flex-direction: column; gap: 14px; }
    .m-weekdays {
      display: grid; grid-template-columns: repeat(7, 1fr); text-align: center;
      font-size: 12px; color: var(--m-sub); font-weight: 600; padding-bottom: 4px;
    }
    .m-weekdays .we { color: #d97706; }
    .m-grid {
      display: grid; grid-template-columns: repeat(7, 1fr); gap: 5px;
    }
    .m-cell {
      aspect-ratio: 1 / 1.15;
      background: #ffffff;
      border: 1px solid var(--m-border);
      border-radius: 8px;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      cursor: pointer; position: relative; font-size: 13px;
      transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .m-cell:hover { background: #f8fafc; border-color: #cbd5e1; }
    .m-cell.today { border: 1.5px solid var(--m-accent); background: #eff6ff; }
    .m-cell.other { opacity: 0.35; }
    .m-badge {
      position: absolute; top: 2px; right: 2px; font-size: 9px;
      padding: 0 2px; border-radius: 2px; transform: scale(0.85); font-weight: 600;
    }
    .m-badge.work { background: #fee2e2; color: #b91c1c; }
    .m-badge.rest { background: #dcfce7; color: #15803d; }
    .m-lunar { font-size: 9px; color: var(--m-sub); transform: scale(0.9); margin-top: 2px; }
    .m-lunar.term { color: #0284c7; font-weight: 600; }
    .mobile-card {
      background: var(--m-card); border: 1px solid var(--m-border);
      border-radius: 12px; padding: 14px;
    }
    .card-title { font-size: 13px; font-weight: 700; margin-bottom: 6px; color: var(--m-text); }
    .card-desc { font-size: 12px; line-height: 1.6; color: #334155; }
    .m-spec-list { list-style: none; font-size: 11.5px; line-height: 1.8; color: var(--m-sub); }
    .m-spec-list strong { color: var(--m-text); }
  `;
  document.head.appendChild(style);

  function renderGrid(y: number, m: number) {
    const label = document.getElementById('m-month-label');
    if (label) label.textContent = `${y}年${m}月`;

    const grid = document.getElementById('m-calendar-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const cells = generateMonthMatrix(y, m, true);
    cells.forEach((c) => {
      const el = document.createElement('div');
      el.className = `m-cell ${!c.isCurrentMonth ? 'other' : ''} ${c.isToday ? 'today' : ''}`;
      
      let badgeHtml = '';
      if (c.holiday) {
        badgeHtml = c.holiday.isWork
          ? `<span class="m-badge work">班</span>`
          : `<span class="m-badge rest">休</span>`;
      }

      el.innerHTML = `
        ${badgeHtml}
        <strong>${c.day}</strong>
        <span class="m-lunar ${c.lunar.solarTerm ? 'term' : ''}">${c.displayLunarText}</span>
      `;

      el.addEventListener('click', () => {
        const det = document.getElementById('m-selected-details');
        if (det) {
          det.innerHTML = `
            <div style="font-weight: 700; color: #0f172a; margin-bottom: 4px;">${c.dateKey} (${c.lunar.yearGanZhi}【${c.lunar.yearShengXiao}】年)</div>
            <div>农历：${c.lunar.lunarMonthChinese}${c.lunar.lunarDayChinese} | 节气：${c.lunar.solarTerm || '无'}</div>
            <div>休班状态：${c.holiday ? `${c.holiday.name} (${c.holiday.isWork ? '调休补班' : '放假'})` : '正常工作日/周末'}</div>
          `;
        }
      });
      grid.appendChild(el);
    });
  }

  document.getElementById('m-btn-prev')?.addEventListener('click', () => {
    currentMonth--;
    if (currentMonth < 1) { currentMonth = 12; currentYear--; }
    renderGrid(currentYear, currentMonth);
  });
  document.getElementById('m-btn-next')?.addEventListener('click', () => {
    currentMonth++;
    if (currentMonth > 12) { currentMonth = 1; currentYear++; }
    renderGrid(currentYear, currentMonth);
  });
  document.getElementById('m-btn-today')?.addEventListener('click', () => {
    const t = new Date();
    currentYear = t.getFullYear();
    currentMonth = t.getMonth() + 1;
    renderGrid(currentYear, currentMonth);
  });

  renderGrid(currentYear, currentMonth);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMobileApp);
} else {
  initMobileApp();
}
