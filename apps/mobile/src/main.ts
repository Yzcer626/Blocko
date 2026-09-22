import { MobileSlidingWindowScheduler } from './adapters/mobile-sliding-scheduler';
import { generateMonthMatrix } from '@blocko/ui';
import { getHolidayStatus, getLunarDateInfo } from '@blocko/core';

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
        <span>9:41</span>
        <div class="mobile-status-icons">📶 5G 🔋 100%</div>
      </div>

      <header class="mobile-header">
        <div class="header-main">
          <div class="mobile-logo">📱</div>
          <div>
            <h1 class="mobile-title">时块 · Mobile</h1>
            <p class="mobile-subtitle">Android (Capacitor 6 + Kotlin AlarmManager)</p>
          </div>
        </div>
        <div class="mobile-month-nav">
          <button id="m-btn-prev" class="m-btn">◀</button>
          <span id="m-month-label" class="m-month-text"></span>
          <button id="m-btn-next" class="m-btn">▶</button>
          <button id="m-btn-today" class="m-btn m-btn-primary">今</button>
        </div>
      </header>

      <main class="mobile-body">
        <div class="m-weekdays">
          <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span class="we">六</span><span class="we">日</span>
        </div>
        <div id="m-calendar-grid" class="m-grid"></div>

        <section class="mobile-card m-detail-card">
          <div class="card-title">📌 选中日期历法 & 调休</div>
          <div id="m-selected-details" class="card-desc">
            轻触上方日期单元格，查看离线农历算法推演。
          </div>
        </section>

        <section class="mobile-card m-android-spec">
          <div class="card-title">⚡ Android 硬件原生唤醒集成</div>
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
      --m-bg: #0b0f19;
      --m-card: #151d2f;
      --m-border: rgba(255, 255, 255, 0.08);
      --m-text: #f9fafb;
      --m-sub: #9ca3af;
      --m-accent: #3b82f6;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #030712;
      color: var(--m-text);
      font-family: -apple-system, Roboto, "PingFang SC", "Helvetica Neue", sans-serif;
      display: flex;
      justify-content: center;
      min-height: 100vh;
      padding: 16px;
    }
    .mobile-device-wrapper {
      width: 100%;
      max-width: 420px;
      background: var(--m-bg);
      border-radius: 28px;
      border: 3px solid rgba(255, 255, 255, 0.15);
      box-shadow: 0 25px 60px rgba(0, 0, 0, 0.8);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .mobile-status-bar {
      display: flex; justify-content: space-between; align-items: center;
      padding: 10px 18px 6px; font-size: 12px; font-weight: 600; color: #d1d5db;
    }
    .mobile-status-icons { font-size: 11px; letter-spacing: 2px; }
    .mobile-header {
      padding: 14px 16px; border-bottom: 1px solid var(--m-border);
    }
    .header-main { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
    .mobile-logo { font-size: 26px; }
    .mobile-title { font-size: 18px; font-weight: 700; }
    .mobile-subtitle { font-size: 11px; color: var(--m-sub); }
    .mobile-month-nav {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
    }
    .m-month-text { font-size: 15px; font-weight: bold; }
    .m-btn {
      background: rgba(255,255,255,0.08); border: none; color: #fff;
      padding: 6px 12px; border-radius: 6px; font-size: 12px; cursor: pointer;
    }
    .m-btn-primary { background: var(--m-accent); }
    .mobile-body { padding: 14px; display: flex; flex-direction: column; gap: 14px; }
    .m-weekdays {
      display: grid; grid-template-columns: repeat(7, 1fr); text-align: center;
      font-size: 12px; color: var(--m-sub); font-weight: bold;
    }
    .m-weekdays .we { color: #f59e0b; }
    .m-grid {
      display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px;
    }
    .m-cell {
      aspect-ratio: 1 / 1.15;
      background: rgba(255,255,255,0.03);
      border: 1px solid rgba(255,255,255,0.05);
      border-radius: 8px;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      cursor: pointer; position: relative; font-size: 13px;
    }
    .m-cell.today { border: 1.5px solid var(--m-accent); background: rgba(59, 130, 246, 0.2); }
    .m-cell.other { opacity: 0.3; }
    .m-badge {
      position: absolute; top: 2px; right: 2px; font-size: 9px;
      padding: 0 2px; border-radius: 2px; transform: scale(0.85);
    }
    .m-badge.work { background: #ef4444; color: #fff; }
    .m-badge.rest { background: #10b981; color: #fff; }
    .m-lunar { font-size: 9px; color: var(--m-sub); transform: scale(0.9); margin-top: 2px; }
    .m-lunar.term { color: #38bdf8; font-weight: bold; }
    .mobile-card {
      background: var(--m-card); border: 1px solid var(--m-border);
      border-radius: 12px; padding: 12px;
    }
    .card-title { font-size: 13px; font-weight: 700; margin-bottom: 6px; color: #93c5fd; }
    .card-desc { font-size: 12px; line-height: 1.6; color: #d1d5db; }
    .m-spec-list { list-style: none; font-size: 11px; line-height: 1.7; color: #9ca3af; }
    .m-spec-list strong { color: #e5e7eb; }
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
        badgeHtml = c.holiday.isWorkday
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
            <strong>${c.dateKey}</strong> (${c.lunar.ganzhiYear}【${c.lunar.zodiac}】年)<br/>
            农历：${c.lunar.lunarMonthChinese}${c.lunar.lunarDayChinese} | 节气：${c.lunar.solarTerm || '无'}<br/>
            休班状态：${c.holiday ? `${c.holiday.name} (${c.holiday.isWorkday ? '调休补班' : '放假'})` : '正常工作日/周末'}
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
