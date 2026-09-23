import { TauriWindowAdapter } from './adapters/tauri-window.adapter';
import { TauriNotificationAdapter } from './adapters/tauri-notify.adapter';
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

// Local Storage Repository
const STORAGE_KEY = 'blocko_desktop_events_v1';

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
      id: 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      title: 'Windows 桌面端技术评审',
      notes: '验证 Mica/Acrylic 磨砂材质与 Rust rusqlite 数据落盘',
      start_timestamp: new Date(y, m, d, 9, 30).getTime(),
      end_timestamp: new Date(y, m, d, 11, 0).getTime(),
      is_all_day: false,
      category_id: 'work',
      status: 'CONFIRMED',
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders: [{ minutes_before: 15 }]
    },
    {
      id: 'e1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      title: '系统托盘与零后台任务联调',
      notes: 'Windows Task Scheduler 0进程唤醒机制测试',
      start_timestamp: new Date(y, m, d, 14, 0).getTime(),
      end_timestamp: new Date(y, m, d, 15, 30).getTime(),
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

function initDesktopApp() {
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
    <div class="desktop-container">
      <header class="desktop-header">
        <div class="desktop-brand">
          <img class="desktop-logo-img" src="/logo.jpg" alt="时块" />
          <div>
            <h1 class="desktop-title">时块</h1>
            <p class="desktop-subtitle">轻量级高自由度模块化离线日历引擎 · Windows 原生</p>
          </div>
        </div>

        <div class="desktop-header-actions">
          <!-- View Switcher -->
          <div class="view-switcher" role="tablist">
            <button class="view-tab-btn" data-view="day" id="d-tab-day">日视图</button>
            <button class="view-tab-btn" data-view="week" id="d-tab-week">周视图</button>
            <button class="view-tab-btn active" data-view="month" id="d-tab-month">月视图</button>
            <button class="view-tab-btn" data-view="year" id="d-tab-year">年视图</button>
          </div>

          <!-- Controls -->
          <div class="desktop-controls">
            <button id="btn-prev" class="btn btn-ghost" title="上一周期">
              <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
            </button>
            <span id="current-period-label" class="period-indicator"></span>
            <button id="btn-next" class="btn btn-ghost" title="下一周期">
              <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>
            </button>
            <button id="btn-today" class="btn btn-ghost">今天</button>
            <button id="btn-create-event" class="btn btn-primary">
              <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              新建日程
            </button>
            <button id="btn-mode-widget" class="btn btn-accent" title="切换为320x480悬浮小窗">
              <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><rect x="7" y="7" width="10" height="10" rx="1"/></svg>
              小窗
            </button>
            <button id="btn-mode-standard" class="btn btn-ghost" title="切换为标准大窗">
              <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/></svg>
              大窗
            </button>
          </div>
        </div>
      </header>

      <main class="desktop-main">
        <section class="desktop-card calendar-workspace">
          <!-- Month View -->
          <div id="view-container-month" class="view-container active">
            <div class="weekdays-bar">
              <span>周一</span><span>周二</span><span>周三</span><span>周四</span><span>周五</span><span class="weekend">周六</span><span class="weekend">周日</span>
            </div>
            <div id="calendar-month-grid" class="calendar-grid"></div>
          </div>

          <!-- Week View -->
          <div id="view-container-week" class="view-container">
            <div id="week-header-bar" class="week-header-bar"></div>
            <div id="week-timeline-scroll" class="timeline-scroll-container">
              <div class="timeline-hours-col" id="week-hours-col"></div>
              <div class="week-columns-grid" id="week-columns-grid"></div>
            </div>
          </div>

          <!-- Day View -->
          <div id="view-container-day" class="view-container">
            <div id="day-header-bar" class="day-header-bar"></div>
            <div id="day-timeline-scroll" class="timeline-scroll-container">
              <div class="timeline-hours-col" id="day-hours-col"></div>
              <div class="day-column-area" id="day-column-area"></div>
            </div>
          </div>

          <!-- Year View -->
          <div id="view-container-year" class="view-container">
            <div id="year-months-grid" class="year-months-grid"></div>
          </div>
        </section>

        <aside class="desktop-sidebar">
          <div class="desktop-card info-card">
            <div class="card-header">
              <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
              <h3>Windows 原生能力就绪</h3>
            </div>
            <ul class="spec-list">
              <li><span class="tag green">原生托盘</span> 托盘常驻与右键菜单已就绪</li>
              <li><span class="tag green">零后台调度</span> 接入 Windows Task Scheduler 计划任务唤醒</li>
              <li><span class="tag blue">双窗体形态</span> 支持标准主窗与桌面悬浮微窗 (Win+Alt+C)</li>
              <li><span class="tag purple">数据存储</span> 本地原生 SQLite (rusqlite) 离线存储</li>
            </ul>
          </div>

          <div class="desktop-card details-card">
            <div class="card-header">
              <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              <h3>选中日期历法详情</h3>
            </div>
            <div id="selected-day-details" class="details-content">
              点击左侧日期查看农历、节气与国务院节假日调休状态。
            </div>
          </div>

          <div class="desktop-card agenda-card">
            <div class="card-header">
              <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
              <h3 id="agenda-card-title">日程列表</h3>
            </div>
            <div id="selected-day-events" class="day-events-list">
              暂无日程
            </div>
          </div>
        </aside>
      </main>

      <!-- Event Modal -->
      <div id="event-modal" class="blocko-modal-backdrop" style="display: none;">
        <div class="blocko-modal">
          <div class="modal-header">
            <h3 id="modal-title-text">新建日程</h3>
            <button id="btn-modal-close" class="modal-close-btn" title="关闭">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <form id="event-form" class="modal-form">
            <div class="form-group">
              <label for="event-input-title">日程标题 <span class="required">*</span></label>
              <input type="text" id="event-input-title" class="form-input" placeholder="请输入日程标题" maxlength="100" required />
              <div class="field-hint" id="title-hint">0 / 100</div>
            </div>

            <div class="form-row">
              <div class="form-group flex-1">
                <label for="event-input-start-date">开始日期</label>
                <input type="date" id="event-input-start-date" class="form-input" required />
              </div>
              <div class="form-group flex-1" id="group-start-time">
                <label for="event-input-start-time">开始时间</label>
                <input type="time" id="event-input-start-time" class="form-input" value="09:00" required />
              </div>
            </div>

            <div class="form-row">
              <div class="form-group flex-1">
                <label for="event-input-end-date">结束日期</label>
                <input type="date" id="event-input-end-date" class="form-input" required />
              </div>
              <div class="form-group flex-1" id="group-end-time">
                <label for="event-input-end-time">结束时间</label>
                <input type="time" id="event-input-end-time" class="form-input" value="10:00" required />
              </div>
            </div>

            <div class="form-row form-checkbox-row">
              <label class="checkbox-label">
                <input type="checkbox" id="event-input-all-day" />
                全天日程
              </label>

              <div class="form-group flex-1" style="margin-bottom: 0;">
                <label for="event-input-category" style="display:inline-block; margin-right: 8px;">分类:</label>
                <select id="event-input-category" class="form-select">
                  <option value="work">工作项目</option>
                  <option value="life">生活日常</option>
                  <option value="dev">研发开发</option>
                  <option value="health">健身健康</option>
                </select>
              </div>
            </div>

            <div class="form-row">
              <div class="form-group flex-1">
                <label for="event-input-rrule">重复规则</label>
                <select id="event-input-rrule" class="form-select">
                  <option value="">不重复</option>
                  <option value="RRULE:FREQ=DAILY;INTERVAL=1">每天重复</option>
                  <option value="RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR">工作日 (周一至周五)</option>
                  <option value="RRULE:FREQ=WEEKLY;INTERVAL=1">每周重复</option>
                  <option value="RRULE:FREQ=MONTHLY;INTERVAL=1">每月重复</option>
                </select>
              </div>

              <div class="form-group flex-1">
                <label for="event-input-reminder">提醒提前量</label>
                <select id="event-input-reminder" class="form-select">
                  <option value="0">正点提醒</option>
                  <option value="5">提前 5 分钟</option>
                  <option value="15" selected>提前 15 分钟</option>
                  <option value="30">提前 30 分钟</option>
                  <option value="60">提前 1 小时</option>
                  <option value="-1">不提醒</option>
                </select>
              </div>
            </div>

            <div class="form-group">
              <label for="event-input-notes">详细备注</label>
              <textarea id="event-input-notes" class="form-textarea" rows="3" placeholder="添加备注或说明" maxlength="2000"></textarea>
              <div class="field-hint" id="notes-hint">0 / 2000</div>
            </div>

            <div class="modal-actions">
              <button type="button" id="btn-modal-delete" class="btn btn-danger" style="display: none; margin-right: auto;">删除日程</button>
              <button type="button" id="btn-modal-cancel" class="btn btn-ghost">取消</button>
              <button type="submit" id="btn-modal-save" class="btn btn-primary">保存日程</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;

  // Desktop Styles
  const style = document.createElement('style');
  style.textContent = `
    :root {
      --bg: #f8fafc;
      --card-bg: #ffffff;
      --card-border: rgba(15, 23, 42, 0.08);
      --card-shadow: 0 4px 20px -2px rgba(15, 23, 42, 0.05);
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
      --timeline-border: #e2e8f0;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--bg);
      color: var(--text-main);
      font-family: "Segoe UI Variable Text", "Segoe UI", -apple-system, BlinkMacSystemFont, "Noto Sans SC", sans-serif;
      min-height: 100vh;
      -webkit-font-smoothing: antialiased;
      user-select: none;
    }
    .desktop-container { max-width: 1340px; margin: 0 auto; padding: 24px 20px; }
    .desktop-header {
      display: flex; justify-content: space-between; align-items: center;
      flex-wrap: wrap; gap: 16px; margin-bottom: 20px; padding-bottom: 18px;
      border-bottom: 1px solid var(--card-border);
    }
    .desktop-brand { display: flex; align-items: center; gap: 14px; }
    .desktop-logo-img { width: 44px; height: 44px; border-radius: 12px; object-fit: cover; border: 1px solid var(--card-border); }
    .desktop-title { font-size: 22px; font-weight: 700; color: var(--text-main); line-height: 1.15; }
    .desktop-subtitle { font-size: 12.5px; color: var(--text-sub); margin-top: 2px; }
    .desktop-header-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 14px; }
    .view-switcher { display: flex; background: #e2e8f0; padding: 3px; border-radius: 10px; gap: 2px; }
    .view-tab-btn {
      padding: 6px 14px; border-radius: 8px; border: none; background: transparent;
      font-size: 13px; font-weight: 600; color: var(--text-sub); cursor: pointer; transition: all 0.15s ease;
    }
    .view-tab-btn:hover { color: var(--text-main); }
    .view-tab-btn.active { background: #ffffff; color: var(--primary); box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08); }
    .desktop-controls { display: flex; align-items: center; gap: 8px; }
    .period-indicator { font-weight: 700; font-size: 16px; min-width: 140px; text-align: center; color: var(--text-main); }
    .btn-icon { width: 14px; height: 14px; vertical-align: -2px; }
    .btn {
      padding: 7px 14px; border-radius: 8px; border: 1px solid var(--card-border);
      font-size: 13px; font-weight: 500; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
      transition: all 0.15s ease;
    }
    .btn-ghost { background: #ffffff; color: var(--text-main); box-shadow: 0 1px 2px rgba(0,0,0,0.04); }
    .btn-ghost:hover { background: #f1f5f9; }
    .btn-primary { background: var(--primary); color: #fff; border-color: var(--primary); }
    .btn-primary:hover { background: var(--primary-hover); }
    .btn-accent { background: #f8fafc; color: var(--text-main); border-color: #cbd5e1; }
    .btn-danger { background: #fee2e2; color: #b91c1c; border-color: #fca5a5; }

    .desktop-main { display: grid; grid-template-columns: 1fr 340px; gap: 20px; }
    @media (max-width: 980px) { .desktop-main { grid-template-columns: 1fr; } }
    .desktop-card {
      background: var(--card-bg); border: 1px solid var(--card-border);
      border-radius: 14px; padding: 20px; box-shadow: var(--card-shadow);
    }
    .calendar-workspace { overflow: hidden; min-height: 600px; }
    .view-container { display: none; }
    .view-container.active { display: block; }

    /* Month View */
    .weekdays-bar {
      display: grid; grid-template-columns: repeat(7, 1fr); text-align: center;
      font-weight: 600; font-size: 13px; color: var(--text-sub); padding-bottom: 12px;
      margin-bottom: 10px; border-bottom: 1px solid var(--card-border);
    }
    .weekdays-bar .weekend { color: #d97706; }
    .calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); grid-auto-rows: 92px; gap: 8px; }
    .calendar-cell {
      background: var(--cell-bg); border: 1px solid var(--card-border); border-radius: 9px;
      padding: 6px 7px; cursor: pointer; display: flex; flex-direction: column;
      position: relative; transition: all 0.15s ease; overflow: hidden; min-height: 92px;
    }
    .calendar-cell:hover { background: var(--cell-hover); border-color: #cbd5e1; transform: translateY(-1px); }
    .calendar-cell.other-month { opacity: 0.38; }
    .calendar-cell.today { background: var(--today-bg); border: 1.5px solid var(--today-border); }
    .calendar-cell.selected { border: 1.5px solid var(--primary); box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.15); }
    .cell-header { display: flex; justify-content: space-between; align-items: center; line-height: 1; margin-bottom: 2px; }
    .cell-day { font-size: 13.5px; font-weight: 600; color: var(--text-main); }
    .cell-badge { font-size: 9.5px; padding: 1px 3.5px; border-radius: 3px; font-weight: 600; }
    .cell-badge.rest { background: #dcfce7; color: #15803d; }
    .cell-badge.work { background: #fee2e2; color: #b91c1c; }
    .cell-events-indicator { display: flex; flex-direction: column; gap: 2px; margin: 2px 0 auto 0; overflow: hidden; }
    .month-event-pill {
      font-size: 10px; padding: 1px 4px; border-radius: 3px; background: #e0f2fe; color: #0369a1;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border-left: 2px solid var(--primary); line-height: 1.35;
    }
    .month-event-more { font-size: 9.5px; color: var(--text-muted); line-height: 1.2; padding-left: 2px; }
    .cell-lunar {
      font-size: 10px; color: var(--text-sub); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      margin-top: auto; line-height: 1.2; padding-top: 2px;
    }
    .cell-lunar.solar-term { color: #0284c7; font-weight: 600; }

    /* Week & Day Views */
    .week-header-bar {
      display: flex; border-bottom: 1px solid var(--card-border); padding-bottom: 10px; margin-bottom: 10px; text-align: center;
      min-width: 756px;
    }
    .week-header-item {
      display: flex; flex-direction: column; align-items: center; font-size: 12px;
      color: var(--text-sub); cursor: pointer; padding: 4px 0; border-radius: 6px;
    }
    .week-header-item:hover { background: #f1f5f9; }
    .week-header-item.selected { background: #eff6ff; font-weight: 700; color: var(--primary); }
    .week-header-day { font-size: 15px; font-weight: 600; color: var(--text-main); margin-top: 2px; }
    .week-header-item.today .week-header-day {
      background: var(--primary); color: #fff; width: 24px; height: 24px; border-radius: 50%; line-height: 24px;
    }

    .day-header-bar {
      display: flex; align-items: center; justify-content: space-between;
      padding-bottom: 12px; border-bottom: 1px solid var(--card-border); margin-bottom: 12px;
    }
    .day-header-info { display: flex; align-items: center; gap: 10px; }
    .day-header-title { font-size: 17px; font-weight: 700; color: var(--text-main); }
    .day-header-sub { font-size: 13px; color: var(--text-sub); }

    .timeline-scroll-container {
      display: flex; height: 540px; overflow-y: auto; position: relative;
      border: 1px solid var(--card-border); border-radius: 10px; background: #fafafa;
    }
    .timeline-hours-col { width: 56px; flex-shrink: 0; border-right: 1px solid var(--timeline-border); background: #fff; }
    .timeline-hour-label {
      height: 60px; font-size: 11px; color: var(--text-muted); text-align: right;
      padding-right: 8px; transform: translateY(-8px); box-sizing: border-box;
    }
    .week-columns-grid { display: flex; flex: 1; position: relative; background: #fff; min-width: 700px; }
    .week-col {
      border-right: 1px solid var(--timeline-border); position: relative; height: 1440px;
      flex: 1; transition: flex-basis 0.25s cubic-bezier(0.16, 1, 0.3, 1), min-width 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .week-col:last-child { border-right: none; }
    .day-column-area { flex: 1; position: relative; height: 1440px; background: #fff; }
    .timeline-hour-slot { height: 60px; border-bottom: 1px dashed rgba(226, 232, 240, 0.8); box-sizing: border-box; pointer-events: none; }
    .timeline-now-line { position: absolute; left: 0; right: 0; height: 2px; background: #ef4444; z-index: 20; pointer-events: none; }
    .timeline-event-block {
      position: absolute; border-radius: 6px; padding: 4px 6px; font-size: 11px;
      overflow: hidden; cursor: pointer; box-shadow: 0 1px 3px rgba(0,0,0,0.08);
      border-left: 3px solid; background: #f1f5f9; color: var(--text-main);
      transition: transform 0.1s ease, width 0.2s ease, left 0.2s ease; z-index: 10;
    }
    .timeline-event-block:hover { transform: translateY(-1px); z-index: 25; box-shadow: 0 4px 8px rgba(0,0,0,0.12); }
    .timeline-event-block.compressed { padding: 0; border-left-width: 0; border-radius: 4px; opacity: 0.9; }
    .timeline-event-block.compressed .evt-title,
    .timeline-event-block.compressed .evt-time { display: none; }
    .timeline-event-block .evt-title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.25; }
    .timeline-event-block .evt-time { font-size: 9.5px; opacity: 0.8; margin-top: 2px; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    /* Year View */
    .year-months-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
    @media (max-width: 1100px) { .year-months-grid { grid-template-columns: repeat(3, 1fr); } }
    @media (max-width: 768px) { .year-months-grid { grid-template-columns: repeat(2, 1fr); } }
    .year-month-card {
      background: #fff; border: 1px solid var(--card-border); border-radius: 10px;
      padding: 12px; cursor: pointer; transition: all 0.15s ease;
    }
    .year-month-card:hover { border-color: var(--primary); box-shadow: 0 3px 10px rgba(0,0,0,0.05); }
    .year-month-header { font-size: 14px; font-weight: 700; color: var(--text-main); margin-bottom: 8px; display: flex; justify-content: space-between; }
    .year-month-mini-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; }
    .year-mini-day { aspect-ratio: 1; display: flex; align-items: center; justify-content: center; font-size: 9.5px; border-radius: 3px; color: var(--text-sub); }
    .year-mini-day.has-events { background: #dbeafe; color: #1d4ed8; font-weight: 700; }
    .year-mini-day.today { background: var(--primary); color: #fff; font-weight: 700; }
    .year-mini-day.other-month { opacity: 0.2; }

    /* Sidebar */
    .desktop-sidebar { display: flex; flex-direction: column; gap: 16px; }
    .card-header { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
    .section-icon { width: 18px; height: 18px; color: var(--primary); }
    .spec-list { list-style: none; display: flex; flex-direction: column; gap: 8px; font-size: 12.5px; color: var(--text-sub); }
    .tag { font-size: 10px; font-weight: 600; padding: 2px 6px; border-radius: 4px; margin-right: 6px; }
    .tag.green { background: #dcfce7; color: #15803d; }
    .tag.blue { background: #e0f2fe; color: #0369a1; }
    .tag.purple { background: #f3e8ff; color: #7e22ce; }
    .details-content { font-size: 13px; line-height: 1.6; color: #334155; background: #f8fafc; border: 1px solid var(--card-border); padding: 14px; border-radius: 10px; }
    .day-events-list { display: flex; flex-direction: column; gap: 8px; max-height: 240px; overflow-y: auto; }
    .event-agenda-item {
      background: #f8fafc; border: 1px solid var(--card-border); border-radius: 8px;
      padding: 10px; cursor: pointer; transition: all 0.15s ease; display: flex; justify-content: space-between; align-items: center;
    }
    .event-agenda-item:hover { background: #ffffff; border-color: #cbd5e1; box-shadow: 0 2px 6px rgba(0,0,0,0.05); }
    .event-agenda-meta { display: flex; flex-direction: column; gap: 3px; }
    .event-agenda-title { font-size: 13.5px; font-weight: 600; color: var(--text-main); }
    .event-agenda-time { font-size: 11.5px; color: var(--text-sub); }
    .event-cat-tag { font-size: 11px; padding: 2px 6px; border-radius: 4px; font-weight: 500; }
    .cat-work { background: #dbeafe; color: #1e40af; }
    .cat-life { background: #dcfce7; color: #166534; }
    .cat-dev { background: #ede9fe; color: #5b21b6; }
    .cat-health { background: #fef3c7; color: #92400e; }

    /* Modal Backdrop & Form */
    .blocko-modal-backdrop {
      position: fixed; top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(15, 23, 42, 0.45); backdrop-filter: blur(4px);
      display: flex; align-items: center; justify-content: center; z-index: 10000; padding: 16px;
    }
    .blocko-modal {
      background: #ffffff; width: 100%; max-width: 520px; border-radius: 14px;
      box-shadow: 0 20px 40px rgba(15, 23, 42, 0.15); border: 1px solid var(--card-border); overflow: hidden;
    }
    .modal-header { display: flex; justify-content: space-between; align-items: center; padding: 16px 20px; border-bottom: 1px solid var(--card-border); }
    .modal-header h3 { font-size: 16px; font-weight: 700; color: var(--text-main); }
    .modal-close-btn { background: none; border: none; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; cursor: pointer; color: var(--text-sub); border-radius: 6px; }
    .modal-close-btn:hover { background: #f1f5f9; color: var(--text-main); }
    .modal-close-btn svg { width: 16px; height: 16px; }
    .modal-form { padding: 20px; display: flex; flex-direction: column; gap: 14px; }
    .form-group { display: flex; flex-direction: column; gap: 5px; }
    .form-group label { font-size: 12.5px; font-weight: 600; color: var(--text-main); }
    .form-group label .required { color: #ef4444; }
    .form-row { display: flex; gap: 12px; align-items: flex-end; }
    .form-checkbox-row { align-items: center; justify-content: space-between; }
    .checkbox-label { font-size: 13px; color: var(--text-main); display: flex; align-items: center; gap: 6px; cursor: pointer; user-select: none; }
    .flex-1 { flex: 1; }
    .form-input, .form-select, .form-textarea {
      width: 100%; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 7px;
      font-size: 13px; color: var(--text-main); background: #ffffff; outline: none; font-family: inherit;
    }
    .form-input:focus, .form-select:focus, .form-textarea:focus { border-color: var(--primary); box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12); }
    .field-hint { font-size: 11px; color: var(--text-muted); text-align: right; }
    .modal-actions { display: flex; justify-content: flex-end; align-items: center; gap: 10px; padding-top: 10px; border-top: 1px solid var(--card-border); }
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
    const label = document.getElementById('current-period-label');
    if (!label) return;

    if (currentView === 'year') {
      label.textContent = `${currentYear}年`;
    } else if (currentView === 'month') {
      label.textContent = `${currentYear}年 ${String(currentMonth).padStart(2, '0')}月`;
    } else if (currentView === 'week') {
      const [startD, endD] = getWeekRange(currentYear, currentMonth, currentDay);
      label.textContent = `${currentYear}年 ${startD.getMonth() + 1}/${startD.getDate()} - ${endD.getMonth() + 1}/${endD.getDate()}`;
    } else if (currentView === 'day') {
      label.textContent = `${currentYear}年${currentMonth}月${currentDay}日`;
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

    document.querySelectorAll('.view-container').forEach((el) => el.classList.remove('active'));
    document.querySelectorAll('.view-tab-btn').forEach((btn) => btn.classList.remove('active'));

    document.getElementById(`d-tab-${currentView}`)?.classList.add('active');
    document.getElementById(`view-container-${currentView}`)?.classList.add('active');

    if (currentView === 'month') renderMonthView();
    else if (currentView === 'week') renderWeekView();
    else if (currentView === 'day') renderDayView();
    else if (currentView === 'year') renderYearView();

    renderSidebarDetails();
  }

  function renderMonthView() {
    const grid = document.getElementById('calendar-month-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const cells = generateMonthMatrix(currentYear, currentMonth, true);

    cells.forEach((cell) => {
      const cellEl = document.createElement('div');
      const isSelected = cell.dateKey === selectedDateKey;
      cellEl.className = `calendar-cell ${!cell.isCurrentMonth ? 'other-month' : ''} ${cell.isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;

      let badgeHtml = '';
      if (cell.holiday) {
        badgeHtml = cell.holiday.isWork
          ? `<span class="cell-badge work">班</span>`
          : `<span class="cell-badge rest">休</span>`;
      }

      const dayEvts = getEventsForDay(cell.dateKey);
      let eventsHtml = '';
      if (dayEvts.length > 0) {
        eventsHtml = `<div class="cell-events-indicator">`;
        const firstEvt = dayEvts[0]!;
        eventsHtml += `<div class="month-event-pill" title="${firstEvt.title}">${firstEvt.title}</div>`;
        if (dayEvts.length > 1) {
          eventsHtml += `<div class="month-event-more">+${dayEvts.length - 1}项</div>`;
        }
        eventsHtml += `</div>`;
      }

      cellEl.innerHTML = `
        <div class="cell-header">
          <span class="cell-day">${cell.day}</span>
          ${badgeHtml}
        </div>
        ${eventsHtml}
        <div class="cell-lunar ${cell.lunar.solarTerm ? 'solar-term' : ''}">${cell.displayLunarText}</div>
      `;

      cellEl.addEventListener('click', () => {
        document.querySelectorAll('.calendar-cell').forEach((c) => c.classList.remove('selected'));
        cellEl.classList.add('selected');
        selectedDateKey = cell.dateKey;
        currentYear = cell.year;
        currentMonth = cell.month;
        currentDay = cell.day;
        renderSidebarDetails();
      });

      cellEl.addEventListener('dblclick', () => {
        openEventModalForDate(cell.dateKey);
      });

      grid.appendChild(cellEl);
    });
  }

  function renderWeekView() {
    const headerBar = document.getElementById('week-header-bar');
    const hoursCol = document.getElementById('week-hours-col');
    const columnsGrid = document.getElementById('week-columns-grid');
    if (!headerBar || !hoursCol || !columnsGrid) return;

    headerBar.innerHTML = '<div style="width: 56px;"></div>';
    hoursCol.innerHTML = '';
    columnsGrid.innerHTML = '';

    for (let h = 0; h < 24; h++) {
      const hLabel = document.createElement('div');
      hLabel.className = 'timeline-hour-label';
      hLabel.textContent = `${String(h).padStart(2, '0')}:00`;
      hoursCol.appendChild(hLabel);
    }

    const [monday] = getWeekRange(currentYear, currentMonth, currentDay);
    const weekDays: Date[] = [];
    for (let i = 0; i < 7; i++) {
      weekDays.push(new Date(monday.getTime() + i * 86400000));
    }

    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const weekDayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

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
      hItem.className = `week-header-item ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
      if (isExpanded) {
        hItem.style.flex = `${Math.max(1, maxCols)}`;
        hItem.style.minWidth = `${Math.max(100, maxCols * 100)}px`;
      } else {
        hItem.style.flex = '1';
        hItem.style.minWidth = '100px';
      }
      hItem.innerHTML = `
        <span>${weekDayNames[idx]}</span>
        <span class="week-header-day">${dateObj.getDate()}</span>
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
      colEl.className = 'week-col';

      if (isExpanded) {
        colEl.style.flex = `${Math.max(1, maxCols)}`;
        colEl.style.minWidth = `${Math.max(100, maxCols * 100)}px`;
      } else {
        colEl.style.flex = '1';
        colEl.style.minWidth = '100px';
      }

      for (let h = 0; h < 24; h++) {
        const slot = document.createElement('div');
        slot.className = 'timeline-hour-slot';
        colEl.appendChild(slot);
      }

      if (isToday) {
        const minutes = now.getHours() * 60 + now.getMinutes();
        const nowLine = document.createElement('div');
        nowLine.className = 'timeline-now-line';
        nowLine.style.top = `${minutes}px`;
        colEl.appendChild(nowLine);
      }

      allocated.forEach((item) => {
        const evtRaw = dayEvts.find((x) => x.id === item.id);
        const top = item.startMinute;
        const height = Math.max(22, item.endMinute - item.startMinute);

        const isClusterCrowded = item.totalColumns >= 3;
        const isCompressed = !isExpanded && isClusterCrowded;

        const widthPercent = 100 / item.totalColumns;
        const leftPercent = item.columnIndex * widthPercent;

        const evtBlock = document.createElement('div');
        evtBlock.className = `timeline-event-block ${isCompressed ? 'compressed' : ''}`;
        evtBlock.style.top = `${top}px`;
        evtBlock.style.height = `${height}px`;
        evtBlock.style.left = `${leftPercent}%`;
        evtBlock.style.width = `calc(${widthPercent}% - 2px)`;

        const catColor = getCategoryColor(evtRaw?.category_id || 'work');
        evtBlock.style.borderLeftColor = catColor.border;
        evtBlock.style.background = isCompressed ? catColor.border : catColor.bg;
        evtBlock.title = `${item.title} (${formatMinutesToTime(item.startMinute)} - ${formatMinutesToTime(item.endMinute)})`;

        if (!isCompressed) {
          evtBlock.innerHTML = `
            <div class="evt-title">${item.title}</div>
            <div class="evt-time">${formatMinutesToTime(item.startMinute)} - ${formatMinutesToTime(item.endMinute)}</div>
          `;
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
        if (e.target === colEl || (e.target as HTMLElement).classList.contains('timeline-hour-slot')) {
          if (expandedWeekDayKey === dKey) {
            expandedWeekDayKey = null;
            renderActiveView();
          }
        }
      });

      colEl.addEventListener('dblclick', (e) => {
        const rect = colEl.getBoundingClientRect();
        openEventModalForDateAndTime(dKey, Math.floor(e.clientY - rect.top));
      });

      columnsGrid.appendChild(colEl);
    });

    const scrollContainer = document.getElementById('week-timeline-scroll');
    if (scrollContainer) scrollContainer.scrollTop = 480;
  }

  function renderDayView() {
    const headerBar = document.getElementById('day-header-bar');
    const hoursCol = document.getElementById('day-hours-col');
    const colArea = document.getElementById('day-column-area');
    if (!headerBar || !hoursCol || !colArea) return;

    hoursCol.innerHTML = '';
    colArea.innerHTML = '';

    const [y, m, d] = selectedDateKey.split('-').map(Number);
    const targetDate = new Date(y!, m! - 1, d!);
    const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const lunarInfo = getLunarDateInfo(y!, m!, d!);

    headerBar.innerHTML = `
      <div class="day-header-info">
        <span class="day-header-title">${selectedDateKey} · ${dayNames[targetDate.getDay()]}</span>
        <span class="day-header-sub">农历 ${lunarInfo.lunarMonthChinese}${lunarInfo.lunarDayChinese} · ${lunarInfo.solarTerm || ''}</span>
      </div>
      <button class="btn btn-primary" id="btn-day-add-quick">
        <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        添加日程
      </button>
    `;
    document.getElementById('btn-day-add-quick')?.addEventListener('click', () => {
      openEventModalForDate(selectedDateKey);
    });

    for (let h = 0; h < 24; h++) {
      const hLabel = document.createElement('div');
      hLabel.className = 'timeline-hour-label';
      hLabel.textContent = `${String(h).padStart(2, '0')}:00`;
      hoursCol.appendChild(hLabel);

      const slot = document.createElement('div');
      slot.className = 'timeline-hour-slot';
      colArea.appendChild(slot);
    }

    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (selectedDateKey === todayStr) {
      const minutes = now.getHours() * 60 + now.getMinutes();
      const nowLine = document.createElement('div');
      nowLine.className = 'timeline-now-line';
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
      const top = item.startMinute;
      const height = Math.max(26, item.endMinute - item.startMinute);
      const widthPercent = 100 / item.totalColumns;
      const leftPercent = item.columnIndex * widthPercent;

      const evtBlock = document.createElement('div');
      evtBlock.className = 'timeline-event-block';
      evtBlock.style.top = `${top}px`;
      evtBlock.style.height = `${height}px`;
      evtBlock.style.left = `${leftPercent}%`;
      evtBlock.style.width = `calc(${widthPercent}% - 6px)`;

      const catColor = getCategoryColor(evtRaw?.category_id || 'work');
      evtBlock.style.borderLeftColor = catColor.border;
      evtBlock.style.background = catColor.bg;

      evtBlock.innerHTML = `
        <div class="evt-title">${item.title}</div>
        <div class="evt-time">${formatMinutesToTime(item.startMinute)} - ${formatMinutesToTime(item.endMinute)} ${evtRaw?.notes ? ' · ' + evtRaw.notes : ''}</div>
      `;

      evtBlock.addEventListener('click', (e) => {
        e.stopPropagation();
        if (evtRaw) openEventModalForEdit(evtRaw);
      });

      colArea.appendChild(evtBlock);
    });

    colArea.addEventListener('dblclick', (e) => {
      const rect = colArea.getBoundingClientRect();
      openEventModalForDateAndTime(selectedDateKey, Math.floor(e.clientY - rect.top));
    });

    const scrollContainer = document.getElementById('day-timeline-scroll');
    if (scrollContainer) scrollContainer.scrollTop = 480;
  }

  function renderYearView() {
    const container = document.getElementById('year-months-grid');
    if (!container) return;
    container.innerHTML = '';

    const yearData = generateYearData(currentYear);
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    yearData.months.forEach((monthData) => {
      const card = document.createElement('div');
      card.className = 'year-month-card';

      let monthEventCount = 0;
      monthData.cells.forEach((cell) => {
        if (cell.isCurrentMonth && getEventsForDay(cell.dateKey).length > 0) {
          monthEventCount++;
        }
      });

      card.innerHTML = `
        <div class="year-month-header">
          <span>${monthData.month}月</span>
          <span style="font-size: 11px; font-weight: normal; color: var(--text-sub);">${monthEventCount > 0 ? monthEventCount + ' 天有安排' : ''}</span>
        </div>
        <div class="year-month-mini-grid" id="mini-grid-${monthData.month}"></div>
      `;

      card.addEventListener('click', () => {
        currentMonth = monthData.month;
        currentView = 'month';
        renderActiveView();
      });

      const miniGrid = card.querySelector(`#mini-grid-${monthData.month}`);
      if (miniGrid) {
        monthData.cells.forEach((cell) => {
          const miniDay = document.createElement('div');
          const hasEvents = cell.isCurrentMonth && getEventsForDay(cell.dateKey).length > 0;
          const isToday = cell.dateKey === todayStr;

          miniDay.className = `year-mini-day ${!cell.isCurrentMonth ? 'other-month' : ''} ${hasEvents ? 'has-events' : ''} ${isToday ? 'today' : ''}`;
          miniDay.textContent = String(cell.day);
          miniDay.title = `${cell.dateKey} ${cell.lunar.lunarDayChinese}`;
          miniGrid.appendChild(miniDay);
        });
      }

      container.appendChild(card);
    });
  }

  function renderSidebarDetails() {
    const detailsContainer = document.getElementById('selected-day-details');
    const eventsContainer = document.getElementById('selected-day-events');
    const agendaTitle = document.getElementById('agenda-card-title');

    const [y, m, d] = selectedDateKey.split('-').map(Number);
    if (!y || !m || !d) return;

    const lunar = getLunarDateInfo(y, m, d);
    const holiday = getHolidayStatus(y, m, d);

    if (detailsContainer) {
      const holidayDesc = holiday
        ? `${holiday.name} (${holiday.isWork ? '需调休补班' : '法定公休放假'})`
        : '正常工作日/周末';

      detailsContainer.innerHTML = `
        <div style="font-size: 16px; font-weight: 700; margin-bottom: 8px; color: #1e293b;">
          ${selectedDateKey}
        </div>
        <div style="margin-bottom: 4px;"><strong>农历：</strong>${lunar.lunarMonthChinese}${lunar.lunarDayChinese}</div>
        <div style="margin-bottom: 4px;"><strong>干支生肖：</strong>${lunar.yearGanZhi}年 【${lunar.yearShengXiao}】</div>
        <div style="margin-bottom: 4px;"><strong>廿四节气：</strong>${lunar.solarTerm || '无节气'}</div>
        <div style="margin-bottom: 4px;"><strong>休假状态：</strong>${holidayDesc}</div>
      `;
    }

    if (agendaTitle) {
      agendaTitle.textContent = `${selectedDateKey} 日程安排`;
    }

    if (eventsContainer) {
      const dayEvts = getEventsForDay(selectedDateKey);
      if (dayEvts.length === 0) {
        eventsContainer.innerHTML = `<div style="font-size: 13px; color: var(--text-muted); text-align: center; padding: 20px 0;">当日暂无日程</div>`;
      } else {
        eventsContainer.innerHTML = '';
        dayEvts.forEach((evt) => {
          const itemEl = document.createElement('div');
          itemEl.className = 'event-agenda-item';

          const sDate = new Date(evt.start_timestamp);
          const eDate = new Date(evt.end_timestamp);
          const timeStr = evt.is_all_day
            ? '全天'
            : `${String(sDate.getHours()).padStart(2, '0')}:${String(sDate.getMinutes()).padStart(2, '0')} - ${String(eDate.getHours()).padStart(2, '0')}:${String(eDate.getMinutes()).padStart(2, '0')}`;

          const catNameMap: Record<string, string> = {
            work: '工作',
            life: '生活',
            dev: '开发',
            health: '健康'
          };

          itemEl.innerHTML = `
            <div class="event-agenda-meta">
              <span class="event-agenda-title">${evt.title}</span>
              <span class="event-agenda-time">${timeStr} ${evt.rrule ? '· 重复' : ''}</span>
            </div>
            <span class="event-cat-tag cat-${evt.category_id}">${catNameMap[evt.category_id] || '日常'}</span>
          `;

          itemEl.addEventListener('click', () => {
            openEventModalForEdit(evt);
          });

          eventsContainer.appendChild(itemEl);
        });
      }
    }
  }

  function formatMinutesToTime(min: number): string {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function getCategoryColor(cat: string): { bg: string; border: string } {
    switch (cat) {
      case 'work': return { bg: '#eff6ff', border: '#2563eb' };
      case 'life': return { bg: '#f0fdf4', border: '#10b981' };
      case 'dev': return { bg: '#faf5ff', border: '#8b5cf6' };
      case 'health': return { bg: '#fffbeb', border: '#f59e0b' };
      default: return { bg: '#f1f5f9', border: '#64748b' };
    }
  }

  // Modal logic
  const modal = document.getElementById('event-modal') as HTMLElement;
  const modalTitle = document.getElementById('modal-title-text') as HTMLElement;
  const form = document.getElementById('event-form') as HTMLFormElement;
  const titleInput = document.getElementById('event-input-title') as HTMLInputElement;
  const notesInput = document.getElementById('event-input-notes') as HTMLTextAreaElement;
  const titleHint = document.getElementById('title-hint') as HTMLElement;
  const notesHint = document.getElementById('notes-hint') as HTMLElement;
  const startDateInput = document.getElementById('event-input-start-date') as HTMLInputElement;
  const startTimeInput = document.getElementById('event-input-start-time') as HTMLInputElement;
  const endDateInput = document.getElementById('event-input-end-date') as HTMLInputElement;
  const endTimeInput = document.getElementById('event-input-end-time') as HTMLInputElement;
  const allDayCheckbox = document.getElementById('event-input-all-day') as HTMLInputElement;
  const categorySelect = document.getElementById('event-input-category') as HTMLSelectElement;
  const rruleSelect = document.getElementById('event-input-rrule') as HTMLSelectElement;
  const reminderSelect = document.getElementById('event-input-reminder') as HTMLSelectElement;
  const deleteBtn = document.getElementById('btn-modal-delete') as HTMLButtonElement;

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
    updateCharCounts();

    modal.style.display = 'flex';
    titleInput.focus();
  }

  function openEventModalForDateAndTime(dateKey: string, minute: number) {
    editingEventId = null;
    modalTitle.textContent = '新建日程';
    deleteBtn.style.display = 'none';
    form.reset();

    const h = Math.min(23, Math.floor(minute / 60));
    const m = Math.floor((minute % 60) / 15) * 15;
    const startStr = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    const endH = Math.min(23, h + 1);
    const endStr = `${String(endH).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

    startDateInput.value = dateKey;
    endDateInput.value = dateKey;
    startTimeInput.value = startStr;
    endTimeInput.value = endStr;
    allDayCheckbox.checked = false;
    updateAllDayState();
    updateCharCounts();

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
    updateCharCounts();
    modal.style.display = 'flex';
    titleInput.focus();
  }

  function updateAllDayState() {
    const isAllDay = allDayCheckbox.checked;
    const sGroup = document.getElementById('group-start-time');
    const eGroup = document.getElementById('group-end-time');
    if (sGroup && eGroup) {
      sGroup.style.display = isAllDay ? 'none' : 'flex';
      eGroup.style.display = isAllDay ? 'none' : 'flex';
    }
  }

  function updateCharCounts() {
    titleHint.textContent = `${titleInput.value.length} / 100`;
    notesHint.textContent = `${notesInput.value.length} / 2000`;
  }

  titleInput.addEventListener('input', updateCharCounts);
  notesInput.addEventListener('input', updateCharCounts);
  allDayCheckbox.addEventListener('change', updateAllDayState);

  document.getElementById('btn-modal-close')?.addEventListener('click', closeModal);
  document.getElementById('btn-modal-cancel')?.addEventListener('click', closeModal);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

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
      alert(`表单数据验证失败: ${parseResult.error.errors[0]?.message}`);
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
        notificationAdapter.schedule({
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

  // Top Nav Listeners
  document.querySelectorAll('.view-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const view = btn.getAttribute('data-view') as CalendarViewType;
      if (view) {
        currentView = view;
        renderActiveView();
      }
    });
  });

  document.getElementById('btn-prev')?.addEventListener('click', () => {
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

  document.getElementById('btn-next')?.addEventListener('click', () => {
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

  document.getElementById('btn-today')?.addEventListener('click', () => {
    const today = new Date();
    currentYear = today.getFullYear();
    currentMonth = today.getMonth() + 1;
    currentDay = today.getDate();
    selectedDateKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    renderActiveView();
  });

  document.getElementById('btn-create-event')?.addEventListener('click', () => {
    openEventModalForDate(selectedDateKey);
  });

  document.getElementById('btn-mode-widget')?.addEventListener('click', () => {
    windowAdapter.setMode('mini-widget');
  });

  document.getElementById('btn-mode-standard')?.addEventListener('click', () => {
    windowAdapter.setMode('standard');
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.style.display === 'flex') {
      closeModal();
    }
  });

  renderActiveView();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initDesktopApp);
} else {
  initDesktopApp();
}
