import { MobileSlidingWindowScheduler } from './adapters/mobile-sliding-scheduler';
import {
  generateMonthMatrix,
  generateYearData,
  layoutOverlappingTimeline,
  TimelineEventItem,
  ColumnAllocatedItem
} from '@blocko/ui';
import {
  CalendarEvent,
  CalendarEventSchema,
  expandOccurrences,
  getLunarDateInfo,
  getHolidayStatus,
  generateUUID
} from '@blocko/core';

export const mobileScheduler = new MobileSlidingWindowScheduler();

// Listen to native app state transition
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      mobileScheduler.rebalance();
    }
  });
}

// Local Storage Repository
const STORAGE_KEY = 'blocko_mobile_events_v1';

function loadStoredEvents(): CalendarEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSeedEvents();
    const list = JSON.parse(raw);
    if (Array.isArray(list) && list.length > 0) {
      const validEvents: CalendarEvent[] = [];
      for (const item of list) {
        if (!item.id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id)) {
          item.id = generateUUID();
        }
        const parseRes = CalendarEventSchema.safeParse(item);
        if (parseRes.success) validEvents.push(parseRes.data);
      }
      if (validEvents.length > 0) {
        saveStoredEvents(validEvents);
        return validEvents;
      }
    }
    return getDefaultSeedEvents();
  } catch {
    return getDefaultSeedEvents();
  }
}

function saveStoredEvents(events: CalendarEvent[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
}

function getDefaultSeedEvents(): CalendarEvent[] {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();

  const seed: CalendarEvent[] = [
    {
      id: 'f0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      title: '移动端滑动窗口排期联调',
      notes: 'iOS 64 槽位限制与 Android RTC 闹钟精确测试',
      start_timestamp: new Date(y, m, d, 10, 0).getTime(),
      end_timestamp: new Date(y, m, d, 11, 30).getTime(),
      is_all_day: false,
      category_id: 'work',
      status: 'CONFIRMED',
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders: [{ minutes_before: 15 }]
    },
    {
      id: 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      title: '手势滑动与触觉反馈走查',
      notes: '原生振动反馈与 safe-area-inset 避让',
      start_timestamp: new Date(y, m, d, 15, 0).getTime(),
      end_timestamp: new Date(y, m, d, 16, 0).getTime(),
      is_all_day: false,
      category_id: 'dev',
      status: 'CONFIRMED',
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders: [{ minutes_before: 10 }]
    }
  ];
  saveStoredEvents(seed);
  return seed;
}

export type CalendarViewType = 'day' | 'week' | 'month' | 'year';

function initMobileApp() {
  const app = document.getElementById('app');
  if (!app) return;

  const now = new Date();
  let currentYear = now.getFullYear();
  let currentMonth = now.getMonth() + 1;
  let currentDay = now.getDate();
  let currentView: CalendarViewType = 'month';
  let selectedDateKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`;
  let expandedWeekDayKey: string | null = null;
  let events: CalendarEvent[] = loadStoredEvents();
  let editingEventId: string | null = null;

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

        <div class="m-view-switcher" role="tablist">
          <button class="m-view-tab" data-view="day" id="m-tab-day">日</button>
          <button class="m-view-tab" data-view="week" id="m-tab-week">周</button>
          <button class="m-view-tab active" data-view="month" id="m-tab-month">月</button>
          <button class="m-view-tab" data-view="year" id="m-tab-year">年</button>
        </div>

        <div class="mobile-month-nav">
          <button id="m-btn-prev" class="m-btn" title="上个周期">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
          <span id="m-period-label" class="m-month-text"></span>
          <button id="m-btn-next" class="m-btn" title="下个周期">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>
          </button>
          <button id="m-btn-today" class="m-btn m-btn-primary">今</button>
          <button id="m-btn-add" class="m-btn m-btn-accent" title="新建日程">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </button>
        </div>
      </header>

      <main class="mobile-body">
        <!-- Month View -->
        <div id="m-view-container-month" class="m-view-container active">
          <div class="m-weekdays">
            <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span class="we">六</span><span class="we">日</span>
          </div>
          <div id="m-calendar-grid" class="m-grid"></div>
        </div>

        <!-- Week View -->
        <div id="m-view-container-week" class="m-view-container">
          <div id="m-week-header" class="m-week-header"></div>
          <div id="m-week-timeline-scroll" class="m-timeline-scroll">
            <div class="m-hours-col" id="m-week-hours-col"></div>
            <div class="m-week-cols" id="m-week-columns"></div>
          </div>
        </div>

        <!-- Day View -->
        <div id="m-view-container-day" class="m-view-container">
          <div id="m-day-header" class="m-day-header"></div>
          <div id="m-day-timeline-scroll" class="m-timeline-scroll">
            <div class="m-hours-col" id="m-day-hours-col"></div>
            <div class="m-day-col" id="m-day-column"></div>
          </div>
        </div>

        <!-- Year View -->
        <div id="m-view-container-year" class="m-view-container">
          <div id="m-year-grid" class="m-year-grid"></div>
        </div>

        <!-- Details Card -->
        <section class="mobile-card m-detail-card">
          <div class="card-title">
            <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            选中日期历法与调休
          </div>
          <div id="m-selected-details" class="card-desc">
            轻触上方日期单元格，查看离线农历算法推演。
          </div>
        </section>

        <!-- Events Agenda Card -->
        <section class="mobile-card m-agenda-card">
          <div class="card-title" id="m-agenda-title">
            当日日程
          </div>
          <div id="m-selected-events" class="m-events-list">
            当日暂无日程
          </div>
        </section>

        <!-- Specs Card -->
        <section class="mobile-card m-android-spec">
          <div class="card-title">
            <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            移动端原生架构已就绪
          </div>
          <ul class="m-spec-list">
            <li><strong>Android</strong>: RTC_WAKEUP 硬件级定时闹钟调度</li>
            <li><strong>iOS</strong>: 64 槽位滑动窗口本地通知对齐算法</li>
            <li><strong>离线持久化</strong>: 原生 SQLite3 离线数据库引擎</li>
            <li><strong>零后台常驻</strong>: 到点硬件唤醒，不额外耗电</li>
          </ul>
        </section>
      </main>

      <!-- Event Modal -->
      <div id="m-event-modal" class="m-modal-backdrop" style="display: none;">
        <div class="m-modal">
          <div class="m-modal-header">
            <h3 id="m-modal-title">新建日程</h3>
            <button id="m-btn-modal-close" class="m-modal-close" title="关闭">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <form id="m-event-form" class="m-modal-form">
            <div class="m-form-group">
              <label for="m-input-title">标题 <span class="req">*</span></label>
              <input type="text" id="m-input-title" class="m-input" placeholder="输入日程标题" maxlength="100" required />
            </div>

            <div class="m-form-row">
              <div class="m-form-group flex-1">
                <label for="m-input-start-date">开始日期</label>
                <input type="date" id="m-input-start-date" class="m-input" required />
              </div>
              <div class="m-form-group flex-1" id="m-group-start-time">
                <label for="m-input-start-time">开始时间</label>
                <input type="time" id="m-input-start-time" class="m-input" value="09:00" required />
              </div>
            </div>

            <div class="m-form-row">
              <div class="m-form-group flex-1">
                <label for="m-input-end-date">结束日期</label>
                <input type="date" id="m-input-end-date" class="m-input" required />
              </div>
              <div class="m-form-group flex-1" id="m-group-end-time">
                <label for="m-input-end-time">结束时间</label>
                <input type="time" id="m-input-end-time" class="m-input" value="10:00" required />
              </div>
            </div>

            <div class="m-form-row" style="align-items: center; justify-content: space-between;">
              <label class="m-check-label">
                <input type="checkbox" id="m-input-all-day" />
                全天日程
              </label>

              <div class="m-form-group flex-1" style="margin-bottom: 0;">
                <label for="m-input-category" style="display:inline-block; margin-right: 6px;">分类:</label>
                <select id="m-input-category" class="m-select">
                  <option value="work">工作</option>
                  <option value="life">生活</option>
                  <option value="dev">开发</option>
                  <option value="health">健康</option>
                </select>
              </div>
            </div>

            <div class="m-form-row">
              <div class="m-form-group flex-1">
                <label for="m-input-rrule">重复规则</label>
                <select id="m-input-rrule" class="m-select">
                  <option value="">不重复</option>
                  <option value="RRULE:FREQ=DAILY;INTERVAL=1">每天</option>
                  <option value="RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR">工作日</option>
                  <option value="RRULE:FREQ=WEEKLY;INTERVAL=1">每周</option>
                  <option value="RRULE:FREQ=MONTHLY;INTERVAL=1">每月</option>
                </select>
              </div>

              <div class="m-form-group flex-1">
                <label for="m-input-reminder">提醒</label>
                <select id="m-input-reminder" class="m-select">
                  <option value="0">正点</option>
                  <option value="5">提前5分钟</option>
                  <option value="15" selected>提前15分钟</option>
                  <option value="30">提前30分钟</option>
                  <option value="-1">不提醒</option>
                </select>
              </div>
            </div>

            <div class="m-form-group">
              <label for="m-input-notes">备注说明</label>
              <textarea id="m-input-notes" class="m-textarea" rows="2" placeholder="备注（最多2000字）" maxlength="2000"></textarea>
            </div>

            <div class="m-modal-actions">
              <button type="button" id="m-btn-delete" class="m-btn m-btn-danger" style="display: none; margin-right: auto;">删除</button>
              <button type="button" id="m-btn-cancel" class="m-btn">取消</button>
              <button type="submit" id="m-btn-save" class="m-btn m-btn-primary">保存</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;

  // Mobile Styles
  const style = document.createElement('style');
  style.textContent = `
    :root {
      --m-bg: #f8fafc;
      --m-card: #ffffff;
      --m-border: rgba(15, 23, 42, 0.08);
      --m-primary: #2563eb;
      --m-text: #0f172a;
      --m-sub: #64748b;
      --m-today: #eff6ff;
      --m-today-border: #3b82f6;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #0f172a;
      color: var(--m-text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans SC", sans-serif;
      min-height: 100vh;
      display: flex;
      justify-content: center;
      padding: 12px 0;
    }
    .mobile-device-wrapper {
      width: 100%;
      max-width: 430px;
      background: var(--m-bg);
      border-radius: 36px;
      box-shadow: 0 25px 60px rgba(0, 0, 0, 0.4);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      border: 8px solid #1e293b;
      min-height: 840px;
      position: relative;
    }
    .mobile-status-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 24px 6px;
      font-size: 13px;
      font-weight: 600;
      color: var(--m-text);
    }
    .mobile-status-icons { display: flex; align-items: center; gap: 6px; }
    .status-svg { width: 14px; height: 14px; }
    .mobile-header { padding: 12px 18px 10px; border-bottom: 1px solid var(--m-border); background: var(--m-card); }
    .header-main { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
    .mobile-logo-img { width: 34px; height: 34px; border-radius: 8px; object-fit: cover; }
    .mobile-title { font-size: 17px; font-weight: 700; color: var(--m-text); }
    .mobile-subtitle { font-size: 10.5px; color: var(--m-sub); }

    .m-view-switcher {
      display: flex;
      background: #e2e8f0;
      padding: 2px;
      border-radius: 8px;
      margin-bottom: 10px;
    }
    .m-view-tab {
      flex: 1;
      padding: 5px 0;
      border: none;
      background: transparent;
      font-size: 12px;
      font-weight: 600;
      color: var(--m-sub);
      border-radius: 6px;
      cursor: pointer;
      text-align: center;
      transition: all 0.15s ease;
    }
    .m-view-tab.active {
      background: #fff;
      color: var(--m-primary);
      box-shadow: 0 1px 3px rgba(0,0,0,0.06);
    }

    .mobile-month-nav { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .m-month-text { font-size: 14.5px; font-weight: 700; flex: 1; text-align: center; color: var(--m-text); }
    .m-btn {
      background: #f1f5f9; border: 1px solid var(--m-border); border-radius: 6px;
      padding: 5px 10px; font-size: 12px; font-weight: 500; cursor: pointer; color: var(--m-text);
      display: inline-flex; align-items: center; justify-content: center;
    }
    .m-btn-primary { background: var(--m-primary); color: #fff; border-color: var(--m-primary); font-weight: 600; }
    .m-btn-accent { background: #eff6ff; color: var(--m-primary); border-color: #bfdbfe; font-weight: 700; }
    .m-btn-danger { background: #fee2e2; color: #b91c1c; border-color: #fca5a5; }
    .btn-icon { width: 14px; height: 14px; }

    .mobile-body { padding: 12px 14px; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; flex: 1; }
    .m-view-container { display: none; }
    .m-view-container.active { display: block; }

    /* Month View */
    .m-weekdays {
      display: grid; grid-template-columns: repeat(7, 1fr); text-align: center;
      font-size: 11px; font-weight: 600; color: var(--m-sub); margin-bottom: 6px;
    }
    .m-weekdays .we { color: #d97706; }
    .m-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
    .m-cell {
      aspect-ratio: 1; background: var(--m-card); border: 1px solid var(--m-border);
      border-radius: 6px; display: flex; flex-direction: column; align-items: center; justify-content: center;
      cursor: pointer; position: relative; padding: 2px;
    }
    .m-cell.other { opacity: 0.35; }
    .m-cell.today { background: var(--m-today); border: 1.5px solid var(--m-today-border); }
    .m-cell.selected { border: 1.5px solid var(--m-primary); box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.2); }
    .m-cell strong { font-size: 12px; line-height: 1; }
    .m-lunar { font-size: 8px; color: var(--m-sub); margin-top: 1px; transform: scale(0.9); }
    .m-lunar.term { color: #0284c7; font-weight: 600; }
    .m-badge {
      position: absolute; top: 1px; right: 1px; font-size: 8px; line-height: 1;
      padding: 1px 2px; border-radius: 2px; font-weight: 700; transform: scale(0.85);
    }
    .m-badge.work { background: #fee2e2; color: #b91c1c; }
    .m-badge.rest { background: #dcfce7; color: #15803d; }
    .m-cell-dot {
      width: 4px; height: 4px; border-radius: 50%; background: var(--m-primary);
      position: absolute; bottom: 2px;
    }

    /* Week & Day Views */
    .m-week-header {
      display: flex;
      border-bottom: 1px solid var(--m-border); padding-bottom: 6px; margin-bottom: 8px; text-align: center;
      min-width: 100%;
    }
    .m-week-h-item {
      font-size: 10px; color: var(--m-sub); padding: 2px 0; border-radius: 4px; cursor: pointer;
      flex: 1; min-width: 48px;
    }
    .m-week-h-item.today { color: var(--m-primary); font-weight: 700; }
    .m-week-h-item.selected { background: #eff6ff; font-weight: 700; }
    .m-week-h-day { font-size: 12px; font-weight: 600; color: var(--m-text); display: block; }

    .m-day-header { font-size: 13px; font-weight: 700; color: var(--m-text); padding-bottom: 8px; border-bottom: 1px solid var(--m-border); margin-bottom: 8px; }

    .m-timeline-scroll {
      display: flex; height: 380px; overflow-y: auto; overflow-x: auto; position: relative;
      border: 1px solid var(--m-border); border-radius: 8px; background: #fafafa;
    }
    .m-hours-col { width: 40px; flex-shrink: 0; border-right: 1px solid #e2e8f0; background: #fff; }
    .m-hour-label { height: 48px; font-size: 9.5px; color: #94a3b8; text-align: right; padding-right: 4px; transform: translateY(-6px); }
    .m-week-cols { display: flex; flex: 1; position: relative; background: #fff; min-width: 336px; }
    .m-week-c {
      border-right: 1px solid #e2e8f0; position: relative; height: 1152px; /* 24 * 48px */
      flex: 1; min-width: 48px;
      transition: flex-basis 0.2s ease, min-width 0.2s ease;
    }
    .m-week-c:last-child { border-right: none; }
    .m-day-col { flex: 1; position: relative; height: 1152px; background: #fff; }
    .m-hour-slot { height: 48px; border-bottom: 1px dashed #f1f5f9; box-sizing: border-box; }
    .m-now-line { position: absolute; left: 0; right: 0; height: 2px; background: #ef4444; z-index: 20; pointer-events: none; }
    .m-evt-block {
      position: absolute; border-radius: 4px; padding: 2px 4px; font-size: 9.5px;
      overflow: hidden; cursor: pointer; border-left: 2.5px solid; background: #eff6ff; color: var(--m-text); z-index: 10;
    }
    .m-evt-block.compressed {
      padding: 0;
      border-left-width: 0;
      border-radius: 3px;
      opacity: 0.92;
    }
    .m-evt-block.compressed span,
    .m-evt-block.compressed .m-evt-title,
    .m-evt-block.compressed .m-evt-time {
      display: none;
    }

    /* Year View */
    .m-year-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .m-year-card {
      background: #fff; border: 1px solid var(--m-border); border-radius: 8px;
      padding: 6px; cursor: pointer;
    }
    .m-year-h { font-size: 11.5px; font-weight: 700; color: var(--m-text); margin-bottom: 4px; text-align: center; }
    .m-year-mini { display: grid; grid-template-columns: repeat(7, 1fr); gap: 1px; }
    .m-ym-day { aspect-ratio: 1; font-size: 7.5px; display: flex; align-items: center; justify-content: center; color: var(--m-sub); border-radius: 2px; }
    .m-ym-day.has-evt { background: #dbeafe; color: #1d4ed8; font-weight: 700; }
    .m-ym-day.today { background: var(--m-primary); color: #fff; font-weight: 700; }
    .m-ym-day.other { opacity: 0.2; }

    /* Cards */
    .mobile-card {
      background: var(--m-card); border: 1px solid var(--m-border);
      border-radius: 12px; padding: 12px;
    }
    .card-title { font-size: 12.5px; font-weight: 700; margin-bottom: 6px; color: var(--m-text); display: flex; align-items: center; gap: 6px; }
    .section-icon { width: 14px; height: 14px; color: var(--m-primary); }
    .card-desc { font-size: 11.5px; line-height: 1.5; color: #334155; }
    .m-spec-list { list-style: none; font-size: 11px; line-height: 1.7; color: var(--m-sub); }
    .m-spec-list strong { color: var(--m-text); }
    .m-events-list { display: flex; flex-direction: column; gap: 6px; max-height: 160px; overflow-y: auto; font-size: 12px; }
    .m-agenda-item {
      padding: 8px; border-radius: 6px; background: #f8fafc; border: 1px solid var(--m-border);
      display: flex; justify-content: space-between; align-items: center; cursor: pointer;
    }
    .m-agenda-title { font-weight: 600; color: var(--m-text); }
    .m-agenda-time { font-size: 10px; color: var(--m-sub); }
    .m-tag { font-size: 9.5px; padding: 1px 5px; border-radius: 3px; font-weight: 600; }
    .tag-work { background: #dbeafe; color: #1e40af; }
    .tag-life { background: #dcfce7; color: #166534; }
    .tag-dev { background: #ede9fe; color: #5b21b6; }
    .tag-health { background: #fef3c7; color: #92400e; }

    /* Modal */
    .m-modal-backdrop {
      position: absolute; top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(15, 23, 42, 0.5); backdrop-filter: blur(2px);
      display: flex; align-items: center; justify-content: center; z-index: 10000; padding: 12px;
    }
    .m-modal {
      background: #fff; width: 100%; border-radius: 12px; box-shadow: 0 10px 25px rgba(0,0,0,0.2);
      border: 1px solid var(--m-border); overflow: hidden;
    }
    .m-modal-header { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; border-bottom: 1px solid var(--m-border); }
    .m-modal-header h3 { font-size: 14px; font-weight: 700; color: var(--m-text); }
    .m-modal-close { background: none; border: none; cursor: pointer; color: var(--m-sub); display: flex; align-items: center; }
    .m-modal-close svg { width: 16px; height: 16px; }
    .m-modal-form { padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
    .m-form-group { display: flex; flex-direction: column; gap: 4px; }
    .m-form-group label { font-size: 11px; font-weight: 600; color: var(--m-text); }
    .m-form-group label .req { color: #ef4444; }
    .m-form-row { display: flex; gap: 8px; align-items: flex-end; }
    .m-check-label { font-size: 11.5px; color: var(--m-text); display: flex; align-items: center; gap: 4px; }
    .flex-1 { flex: 1; }
    .m-input, .m-select, .m-textarea {
      width: 100%; padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 6px;
      font-size: 12px; color: var(--m-text); background: #fff; outline: none; font-family: inherit;
    }
    .m-modal-actions { display: flex; justify-content: flex-end; align-items: center; gap: 8px; padding-top: 8px; border-top: 1px solid var(--m-border); }
  `;
  document.head.appendChild(style);

  function getEventsForDay(dateKey: string): CalendarEvent[] {
    const [y, m, d] = dateKey.split('-').map(Number);
    if (!y || !m || !d) return [];
    const dayStart = new Date(y, m - 1, d, 0, 0, 0).getTime();
    const dayEnd = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();

    const activeEvents = events.filter((e) => e.is_deleted !== 1);
    const dayMatches: CalendarEvent[] = [];

    for (const evt of activeEvents) {
      if (!evt.rrule) {
        if (evt.start_timestamp <= dayEnd && evt.end_timestamp >= dayStart) {
          dayMatches.push(evt);
        }
      } else {
        const occurrences = expandOccurrences(evt, dayStart, dayEnd);
        if (occurrences.length > 0) dayMatches.push(evt);
      }
    }
    return dayMatches;
  }

  function updatePeriodLabel() {
    const label = document.getElementById('m-period-label');
    if (!label) return;

    if (currentView === 'year') {
      label.textContent = `${currentYear}年`;
    } else if (currentView === 'month') {
      label.textContent = `${currentYear}年${currentMonth}月`;
    } else if (currentView === 'week') {
      const [startD, endD] = getWeekRange(currentYear, currentMonth, currentDay);
      label.textContent = `${startD.getMonth() + 1}/${startD.getDate()} - ${endD.getMonth() + 1}/${endD.getDate()}`;
    } else if (currentView === 'day') {
      label.textContent = `${currentMonth}月${currentDay}日`;
    }
  }

  function getWeekRange(year: number, month: number, day: number): [Date, Date] {
    const d = new Date(year, month - 1, day);
    const diffToMonday = (d.getDay() + 6) % 7;
    const monday = new Date(year, month - 1, day - diffToMonday);
    const sunday = new Date(monday.getTime() + 6 * 86400000);
    return [monday, sunday];
  }

  function renderActiveView() {
    updatePeriodLabel();

    document.querySelectorAll('.m-view-container').forEach((el) => el.classList.remove('active'));
    document.querySelectorAll('.m-view-tab').forEach((btn) => btn.classList.remove('active'));

    document.getElementById(`m-tab-${currentView}`)?.classList.add('active');
    document.getElementById(`m-view-container-${currentView}`)?.classList.add('active');

    if (currentView === 'month') renderMonthView();
    else if (currentView === 'week') renderWeekView();
    else if (currentView === 'day') renderDayView();
    else if (currentView === 'year') renderYearView();

    renderSidebarDetails();
  }

  function renderMonthView() {
    const grid = document.getElementById('m-calendar-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const cells = generateMonthMatrix(currentYear, currentMonth, true);

    cells.forEach((cell) => {
      const cellEl = document.createElement('div');
      const isSelected = cell.dateKey === selectedDateKey;
      cellEl.className = `m-cell ${!cell.isCurrentMonth ? 'other' : ''} ${cell.isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;

      let badgeHtml = '';
      if (cell.holiday) {
        badgeHtml = cell.holiday.isWork
          ? `<span class="m-badge work">班</span>`
          : `<span class="m-badge rest">休</span>`;
      }

      const dayEvts = getEventsForDay(cell.dateKey);
      const dotHtml = dayEvts.length > 0 ? `<span class="m-cell-dot"></span>` : '';

      cellEl.innerHTML = `
        ${badgeHtml}
        <strong>${cell.day}</strong>
        <span class="m-lunar ${cell.lunar.solarTerm ? 'term' : ''}">${cell.displayLunarText}</span>
        ${dotHtml}
      `;

      cellEl.addEventListener('click', () => {
        document.querySelectorAll('.m-cell').forEach((c) => c.classList.remove('selected'));
        cellEl.classList.add('selected');
        selectedDateKey = cell.dateKey;
        currentYear = cell.year;
        currentMonth = cell.month;
        currentDay = cell.day;
        renderSidebarDetails();
      });

      grid.appendChild(cellEl);
    });
  }

  function renderWeekView() {
    const headerBar = document.getElementById('m-week-header');
    const hoursCol = document.getElementById('m-week-hours-col');
    const columnsGrid = document.getElementById('m-week-columns');
    if (!headerBar || !hoursCol || !columnsGrid) return;

    headerBar.innerHTML = '<div style="width: 40px;"></div>';
    hoursCol.innerHTML = '';
    columnsGrid.innerHTML = '';

    for (let h = 0; h < 24; h++) {
      const hLabel = document.createElement('div');
      hLabel.className = 'm-hour-label';
      hLabel.textContent = `${h}:00`;
      hoursCol.appendChild(hLabel);
    }

    const [monday] = getWeekRange(currentYear, currentMonth, currentDay);
    const weekDays: Date[] = [];
    for (let i = 0; i < 7; i++) {
      weekDays.push(new Date(monday.getTime() + i * 86400000));
    }

    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const weekDayNames = ['一', '二', '三', '四', '五', '六', '日'];

    weekDays.forEach((dateObj, idx) => {
      const dKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
      const isToday = dKey === todayStr;
      const isSelected = dKey === selectedDateKey;
      const isExpanded = expandedWeekDayKey === dKey;

      const dayEvts = getEventsForDay(dKey);
      const timelineItems: TimelineEventItem[] = dayEvts.map((e) => {
        const s = new Date(e.start_timestamp);
        const end = new Date(e.end_timestamp);
        const startMin = e.is_all_day ? 0 : s.getHours() * 60 + s.getMinutes();
        let endMin = e.is_all_day ? 1440 : end.getHours() * 60 + end.getMinutes();
        if (endMin <= startMin) endMin = startMin + 30;
        return {
          id: e.id,
          title: e.title,
          startMinute: startMin,
          endMinute: Math.min(1440, endMin)
        };
      });

      const allocated: ColumnAllocatedItem[] = layoutOverlappingTimeline(timelineItems);
      const maxCols = allocated.reduce((m, item) => Math.max(m, item.totalColumns), 0);

      const hItem = document.createElement('div');
      hItem.className = `m-week-h-item ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
      if (isExpanded) {
        hItem.style.flex = `${Math.max(1, maxCols)}`;
        hItem.style.minWidth = `${Math.max(48, maxCols * 48)}px`;
      } else {
        hItem.style.flex = '1';
        hItem.style.minWidth = '48px';
      }
      hItem.innerHTML = `
        <span>${weekDayNames[idx]}</span>
        <span class="m-week-h-day">${dateObj.getDate()}</span>
      `;
      hItem.addEventListener('click', () => {
        selectedDateKey = dKey;
        currentYear = dateObj.getFullYear();
        currentMonth = dateObj.getMonth() + 1;
        currentDay = dateObj.getDate();
        renderActiveView();
      });
      headerBar.appendChild(hItem);

      const colEl = document.createElement('div');
      colEl.className = 'm-week-c';
      if (isExpanded) {
        colEl.style.flex = `${Math.max(1, maxCols)}`;
        colEl.style.minWidth = `${Math.max(48, maxCols * 48)}px`;
      } else {
        colEl.style.flex = '1';
        colEl.style.minWidth = '48px';
      }

      for (let h = 0; h < 24; h++) {
        const slot = document.createElement('div');
        slot.className = 'm-hour-slot';
        colEl.appendChild(slot);
      }

      if (isToday) {
        const minutes = (now.getHours() * 60 + now.getMinutes()) * (48 / 60);
        const nowLine = document.createElement('div');
        nowLine.className = 'm-now-line';
        nowLine.style.top = `${minutes}px`;
        colEl.appendChild(nowLine);
      }

      allocated.forEach((item) => {
        const evtRaw = dayEvts.find((x) => x.id === item.id);
        const top = item.startMinute * (48 / 60);
        const height = Math.max(18, (item.endMinute - item.startMinute) * (48 / 60));

        const isClusterCrowded = item.totalColumns >= 3;
        const isCompressed = !isExpanded && isClusterCrowded;

        const widthPercent = 100 / item.totalColumns;
        const leftPercent = item.columnIndex * widthPercent;

        const evtBlock = document.createElement('div');
        evtBlock.className = `m-evt-block ${isCompressed ? 'compressed' : ''}`;
        evtBlock.style.top = `${top}px`;
        evtBlock.style.height = `${height}px`;
        evtBlock.style.left = `${leftPercent}%`;
        evtBlock.style.width = `calc(${widthPercent}% - 2px)`;

        const catColors: Record<string, { bg: string; border: string }> = {
          work: { bg: '#eff6ff', border: '#2563eb' },
          life: { bg: '#f0fdf4', border: '#16a34a' },
          dev: { bg: '#faf5ff', border: '#9333ea' },
          health: { bg: '#fffbeb', border: '#d97706' }
        };
        const catColor = catColors[evtRaw?.category_id || 'work'] || catColors.work!;
        evtBlock.style.borderLeftColor = catColor.border;
        evtBlock.style.background = isCompressed ? catColor.border : catColor.bg;
        evtBlock.title = item.title;

        if (!isCompressed) {
          evtBlock.textContent = item.title;
        }

        evtBlock.addEventListener('click', (e) => {
          e.stopPropagation();
          if (isCompressed) {
            expandedWeekDayKey = dKey;
            selectedDateKey = dKey;
            renderActiveView();
          } else if (evtRaw) {
            openEventModalForEdit(evtRaw);
          }
        });

        colEl.appendChild(evtBlock);
      });

      colEl.addEventListener('click', (e) => {
        if (e.target === colEl || (e.target as HTMLElement).classList.contains('m-hour-slot')) {
          if (expandedWeekDayKey === dKey) {
            expandedWeekDayKey = null;
            renderActiveView();
          }
        }
      });

      columnsGrid.appendChild(colEl);
    });

    const scrollContainer = document.getElementById('m-week-timeline-scroll');
    if (scrollContainer) scrollContainer.scrollTop = 380;
  }

  function renderDayView() {
    const headerBar = document.getElementById('m-day-header');
    const hoursCol = document.getElementById('m-day-hours-col');
    const colArea = document.getElementById('m-day-column');
    if (!headerBar || !hoursCol || !colArea) return;

    hoursCol.innerHTML = '';
    colArea.innerHTML = '';

    const [y, m, d] = selectedDateKey.split('-').map(Number);
    const targetDate = new Date(y!, m! - 1, d!);
    const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const lunarInfo = getLunarDateInfo(y!, m!, d!);

    headerBar.textContent = `${selectedDateKey} · ${dayNames[targetDate.getDay()]} (农历${lunarInfo.lunarMonthChinese}${lunarInfo.lunarDayChinese})`;

    for (let h = 0; h < 24; h++) {
      const hLabel = document.createElement('div');
      hLabel.className = 'm-hour-label';
      hLabel.textContent = `${h}:00`;
      hoursCol.appendChild(hLabel);

      const slot = document.createElement('div');
      slot.className = 'm-hour-slot';
      colArea.appendChild(slot);
    }

    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (selectedDateKey === todayStr) {
      const minutes = (now.getHours() * 60 + now.getMinutes()) * (48 / 60);
      const nowLine = document.createElement('div');
      nowLine.className = 'm-now-line';
      nowLine.style.top = `${minutes}px`;
      colArea.appendChild(nowLine);
    }

    const dayEvts = getEventsForDay(selectedDateKey);
    const timelineItems: TimelineEventItem[] = dayEvts.map((e) => {
      const s = new Date(e.start_timestamp);
      const end = new Date(e.end_timestamp);
      const startMin = e.is_all_day ? 0 : s.getHours() * 60 + s.getMinutes();
      let endMin = e.is_all_day ? 1440 : end.getHours() * 60 + end.getMinutes();
      if (endMin <= startMin) endMin = startMin + 30;
      return {
        id: e.id,
        title: e.title,
        startMinute: startMin,
        endMinute: Math.min(1440, endMin)
      };
    });

    const allocated: ColumnAllocatedItem[] = layoutOverlappingTimeline(timelineItems);

    allocated.forEach((item) => {
      const evtRaw = dayEvts.find((x) => x.id === item.id);
      const top = item.startMinute * (48 / 60);
      const height = Math.max(22, (item.endMinute - item.startMinute) * (48 / 60));
      const widthPercent = 100 / item.totalColumns;
      const leftPercent = item.columnIndex * widthPercent;

      const evtBlock = document.createElement('div');
      evtBlock.className = 'm-evt-block';
      evtBlock.style.top = `${top}px`;
      evtBlock.style.height = `${height}px`;
      evtBlock.style.left = `${leftPercent}%`;
      evtBlock.style.width = `calc(${widthPercent}% - 4px)`;
      evtBlock.textContent = `${item.title} (${Math.floor(item.startMinute / 60)}:${String(item.startMinute % 60).padStart(2, '0')})`;

      evtBlock.addEventListener('click', (e) => {
        e.stopPropagation();
        if (evtRaw) openEventModalForEdit(evtRaw);
      });

      colArea.appendChild(evtBlock);
    });

    const scrollContainer = document.getElementById('m-day-timeline-scroll');
    if (scrollContainer) scrollContainer.scrollTop = 380;
  }

  function renderYearView() {
    const container = document.getElementById('m-year-grid');
    if (!container) return;
    container.innerHTML = '';

    const yearData = generateYearData(currentYear);
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    yearData.months.forEach((monthData) => {
      const card = document.createElement('div');
      card.className = 'm-year-card';

      card.innerHTML = `
        <div class="m-year-h">${monthData.month}月</div>
        <div class="m-year-mini" id="m-mini-${monthData.month}"></div>
      `;

      card.addEventListener('click', () => {
        currentMonth = monthData.month;
        currentView = 'month';
        renderActiveView();
      });

      const miniGrid = card.querySelector(`#m-mini-${monthData.month}`);
      if (miniGrid) {
        monthData.cells.forEach((cell) => {
          const miniDay = document.createElement('div');
          const hasEvents = cell.isCurrentMonth && getEventsForDay(cell.dateKey).length > 0;
          const isToday = cell.dateKey === todayStr;

          miniDay.className = `m-ym-day ${!cell.isCurrentMonth ? 'other' : ''} ${hasEvents ? 'has-evt' : ''} ${isToday ? 'today' : ''}`;
          miniDay.textContent = String(cell.day);
          miniGrid.appendChild(miniDay);
        });
      }

      container.appendChild(card);
    });
  }

  function renderSidebarDetails() {
    const det = document.getElementById('m-selected-details');
    const eventsList = document.getElementById('m-selected-events');
    const agendaTitle = document.getElementById('m-agenda-title');

    const [y, m, d] = selectedDateKey.split('-').map(Number);
    if (!y || !m || !d) return;

    const lunar = getLunarDateInfo(y, m, d);
    const holiday = getHolidayStatus(y, m, d);

    if (det) {
      det.innerHTML = `
        <div style="font-weight: 700; color: #0f172a; margin-bottom: 3px;">${selectedDateKey} (${lunar.yearGanZhi}【${lunar.yearShengXiao}】年)</div>
        <div>农历：${lunar.lunarMonthChinese}${lunar.lunarDayChinese} | 节气：${lunar.solarTerm || '无'}</div>
        <div>休班状态：${holiday ? `${holiday.name} (${holiday.isWork ? '调休补班' : '放假'})` : '正常工作日/周末'}</div>
      `;
    }

    if (agendaTitle) {
      agendaTitle.textContent = `${selectedDateKey} 日程列表`;
    }

    if (eventsList) {
      const dayEvts = getEventsForDay(selectedDateKey);
      if (dayEvts.length === 0) {
        eventsList.innerHTML = `<div style="color: var(--m-sub); font-size: 11px; padding: 10px 0; text-align: center;">当日暂无日程安排</div>`;
      } else {
        eventsList.innerHTML = '';
        dayEvts.forEach((evt) => {
          const item = document.createElement('div');
          item.className = 'm-agenda-item';
          const sDate = new Date(evt.start_timestamp);
          const timeStr = evt.is_all_day ? '全天' : `${sDate.getHours()}:${String(sDate.getMinutes()).padStart(2, '0')}`;

          const catNameMap: Record<string, string> = { work: '工作', life: '生活', dev: '开发', health: '健康' };

          item.innerHTML = `
            <div>
              <div class="m-agenda-title">${evt.title}</div>
              <div class="m-agenda-time">${timeStr}</div>
            </div>
            <span class="m-tag tag-${evt.category_id}">${catNameMap[evt.category_id] || '日常'}</span>
          `;
          item.addEventListener('click', () => openEventModalForEdit(evt));
          eventsList.appendChild(item);
        });
      }
    }
  }

  // Modal logic
  const modal = document.getElementById('m-event-modal') as HTMLElement;
  const modalTitle = document.getElementById('m-modal-title') as HTMLElement;
  const form = document.getElementById('m-event-form') as HTMLFormElement;
  const titleInput = document.getElementById('m-input-title') as HTMLInputElement;
  const notesInput = document.getElementById('m-input-notes') as HTMLTextAreaElement;
  const startDateInput = document.getElementById('m-input-start-date') as HTMLInputElement;
  const startTimeInput = document.getElementById('m-input-start-time') as HTMLInputElement;
  const endDateInput = document.getElementById('m-input-end-date') as HTMLInputElement;
  const endTimeInput = document.getElementById('m-input-end-time') as HTMLInputElement;
  const allDayCheckbox = document.getElementById('m-input-all-day') as HTMLInputElement;
  const categorySelect = document.getElementById('m-input-category') as HTMLSelectElement;
  const rruleSelect = document.getElementById('m-input-rrule') as HTMLSelectElement;
  const reminderSelect = document.getElementById('m-input-reminder') as HTMLSelectElement;
  const deleteBtn = document.getElementById('m-btn-delete') as HTMLButtonElement;

  function closeModal() {
    modal.style.display = 'none';
    form.reset();
    editingEventId = null;
  }

  function openEventModalForDate(dateKey: string) {
    editingEventId = null;
    modalTitle.textContent = '新建日程';
    deleteBtn.style.display = 'none';
    form.reset();

    startDateInput.value = dateKey;
    endDateInput.value = dateKey;
    startTimeInput.value = '09:00';
    endTimeInput.value = '10:00';
    allDayCheckbox.checked = false;
    updateAllDayState();

    modal.style.display = 'flex';
    titleInput.focus();
  }

  function openEventModalForEdit(evt: CalendarEvent) {
    editingEventId = evt.id;
    modalTitle.textContent = '编辑日程';
    deleteBtn.style.display = 'inline-block';

    titleInput.value = evt.title;
    notesInput.value = evt.notes || '';

    const s = new Date(evt.start_timestamp);
    const e = new Date(evt.end_timestamp);

    startDateInput.value = `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`;
    endDateInput.value = `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, '0')}-${String(e.getDate()).padStart(2, '0')}`;
    startTimeInput.value = `${String(s.getHours()).padStart(2, '0')}:${String(s.getMinutes()).padStart(2, '0')}`;
    endTimeInput.value = `${String(e.getHours()).padStart(2, '0')}:${String(e.getMinutes()).padStart(2, '0')}`;

    allDayCheckbox.checked = !!evt.is_all_day;
    categorySelect.value = evt.category_id || 'work';
    rruleSelect.value = evt.rrule || '';

    const firstReminder = evt.reminders && evt.reminders[0];
    reminderSelect.value = firstReminder ? String(firstReminder.minutes_before) : '-1';

    updateAllDayState();
    modal.style.display = 'flex';
    titleInput.focus();
  }

  function updateAllDayState() {
    const isAllDay = allDayCheckbox.checked;
    const sGroup = document.getElementById('m-group-start-time');
    const eGroup = document.getElementById('m-group-end-time');
    if (sGroup && eGroup) {
      sGroup.style.display = isAllDay ? 'none' : 'flex';
      eGroup.style.display = isAllDay ? 'none' : 'flex';
    }
  }

  allDayCheckbox.addEventListener('change', updateAllDayState);
  document.getElementById('m-btn-modal-close')?.addEventListener('click', closeModal);
  document.getElementById('m-btn-cancel')?.addEventListener('click', closeModal);

  deleteBtn.addEventListener('click', () => {
    if (!editingEventId) return;
    events = events.filter((e) => e.id !== editingEventId);
    saveStoredEvents(events);
    closeModal();
    renderActiveView();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = titleInput.value.trim();
    if (!title) return;

    const isAllDay = allDayCheckbox.checked;
    let startTimestamp: number;
    let endTimestamp: number;

    const [sy, sm, sd] = startDateInput.value.split('-').map(Number);
    const [ey, em, ed] = endDateInput.value.split('-').map(Number);

    if (isAllDay) {
      startTimestamp = new Date(sy!, sm! - 1, sd!, 0, 0, 0).getTime();
      endTimestamp = new Date(ey!, em! - 1, ed!, 23, 59, 59, 999).getTime();
    } else {
      const [sh, smin] = startTimeInput.value.split(':').map(Number);
      const [eh, emin] = endTimeInput.value.split(':').map(Number);
      startTimestamp = new Date(sy!, sm! - 1, sd!, sh, smin).getTime();
      endTimestamp = new Date(ey!, em! - 1, ed!, eh, emin).getTime();
    }

    if (endTimestamp < startTimestamp) {
      endTimestamp = startTimestamp + 30 * 60 * 1000;
    }

    const reminderVal = parseInt(reminderSelect.value, 10);
    const reminders = reminderVal >= 0 ? [{ minutes_before: reminderVal }] : [];

    const eventPayload: CalendarEvent = {
      id: editingEventId || generateUUID(),
      title,
      notes: notesInput.value.trim() || undefined,
      start_timestamp: startTimestamp,
      end_timestamp: endTimestamp,
      is_all_day: isAllDay,
      category_id: categorySelect.value || 'work',
      rrule: rruleSelect.value || undefined,
      status: 'CONFIRMED',
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders
    };

    const parseResult = CalendarEventSchema.safeParse(eventPayload);
    if (!parseResult.success) {
      alert(`表单验证失败: ${parseResult.error.errors[0]?.message}`);
      return;
    }

    if (editingEventId) {
      const idx = events.findIndex((x) => x.id === editingEventId);
      if (idx !== -1) events[idx] = parseResult.data;
    } else {
      events.push(parseResult.data);
    }

    saveStoredEvents(events);

    if (reminders.length > 0) {
      const triggerTime = startTimestamp - reminders[0]!.minutes_before * 60 * 1000;
      if (triggerTime > Date.now()) {
        mobileScheduler.schedule({
          id: `remind-${eventPayload.id}`,
          title: `日程提醒: ${eventPayload.title}`,
          body: `即将于 ${new Date(startTimestamp).toLocaleTimeString()} 开始`,
          triggerTimestamp: triggerTime
        });
      }
    }

    closeModal();
    renderActiveView();
  });

  // Navigation listeners
  document.querySelectorAll('.m-view-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.getAttribute('data-view') as CalendarViewType;
      if (v) {
        currentView = v;
        renderActiveView();
      }
    });
  });

  document.getElementById('m-btn-prev')?.addEventListener('click', () => {
    if (currentView === 'year') currentYear--;
    else if (currentView === 'month') {
      currentMonth--;
      if (currentMonth < 1) { currentMonth = 12; currentYear--; }
    } else if (currentView === 'week') {
      const d = new Date(currentYear, currentMonth - 1, currentDay - 7);
      currentYear = d.getFullYear(); currentMonth = d.getMonth() + 1; currentDay = d.getDate();
      selectedDateKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`;
    } else if (currentView === 'day') {
      const d = new Date(currentYear, currentMonth - 1, currentDay - 1);
      currentYear = d.getFullYear(); currentMonth = d.getMonth() + 1; currentDay = d.getDate();
      selectedDateKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`;
    }
    renderActiveView();
  });

  document.getElementById('m-btn-next')?.addEventListener('click', () => {
    if (currentView === 'year') currentYear++;
    else if (currentView === 'month') {
      currentMonth++;
      if (currentMonth > 12) { currentMonth = 1; currentYear++; }
    } else if (currentView === 'week') {
      const d = new Date(currentYear, currentMonth - 1, currentDay + 7);
      currentYear = d.getFullYear(); currentMonth = d.getMonth() + 1; currentDay = d.getDate();
      selectedDateKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`;
    } else if (currentView === 'day') {
      const d = new Date(currentYear, currentMonth - 1, currentDay + 1);
      currentYear = d.getFullYear(); currentMonth = d.getMonth() + 1; currentDay = d.getDate();
      selectedDateKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`;
    }
    renderActiveView();
  });

  document.getElementById('m-btn-today')?.addEventListener('click', () => {
    const today = new Date();
    currentYear = today.getFullYear();
    currentMonth = today.getMonth() + 1;
    currentDay = today.getDate();
    selectedDateKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    renderActiveView();
  });

  document.getElementById('m-btn-add')?.addEventListener('click', () => {
    openEventModalForDate(selectedDateKey);
  });

  renderActiveView();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMobileApp);
} else {
  initMobileApp();
}
