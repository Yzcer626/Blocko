import { WebNotificationAdapter } from './adapters/web-notification.adapter';
import { WebWindowAdapter } from './adapters/web-window.adapter';
import {
  generateMonthMatrix,
  generateYearData,
  layoutOverlappingTimeline,
  TimelineEventItem,
  ColumnAllocatedItem,
  DlcStoreManager,
  DesignTokensInjector,
  renderSliceDOM
} from '@blocko/ui';
import {
  CalendarEvent,
  CalendarEventSchema,
  expandOccurrences,
  getLunarDateInfo,
  getHolidayStatus,
  generateUUID,
  buildSlotSlices,
  TemporalEntity,
  CalendarExporter,
  DataPrivacyManager
} from '@blocko/core';
import { BUILTIN_SKINS } from './adapters/builtin-skins';

// 1. Service Worker registration
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('[PWA] Service Worker registration failed:', err);
      });
    });
  } else {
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
    banner.innerHTML = `
      <div class="banner-content">
        <strong>${notif.title}</strong>
        <p>${notif.body}</p>
      </div>
      <button class="banner-close-btn" title="关闭提醒">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    `;

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      banner.classList.add('fade-out');
      setTimeout(() => banner.remove(), 300);
    };

    // Close on clicking close button or banner
    const closeBtn = banner.querySelector('.banner-close-btn');
    closeBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      dismiss();
    });

    banner.addEventListener('click', () => {
      dismiss();
    });

    document.body.appendChild(banner);

    // Default hover 8 seconds (8000ms) before auto-dismissing
    setTimeout(dismiss, 8000);
  }
});

export const windowService = new WebWindowAdapter();

// 3. Local Storage Repository for Events
const STORAGE_KEY = 'blocko_events_v1';

function loadStoredEvents(): CalendarEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSeedEvents();
    const list = JSON.parse(raw);
    if (Array.isArray(list) && list.length > 0) {
      // Ensure all loaded events have valid UUIDs to comply with CalendarEventSchema
      const validEvents: CalendarEvent[] = [];
      for (const item of list) {
        if (!item.id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id)) {
          item.id = generateUUID();
        }
        const parseRes = CalendarEventSchema.safeParse(item);
        if (parseRes.success) {
          validEvents.push(parseRes.data);
        }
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
      id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      title: '团队周会 · 架构对齐',
      notes: '对齐各模块接口协议与发布计划',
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
      id: 'b1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      title: '产品设计评审',
      notes: '双模画布与视图切换交互细节走查',
      start_timestamp: new Date(y, m, d, 11, 0).getTime(),
      end_timestamp: new Date(y, m, d, 12, 0).getTime(),
      is_all_day: false,
      category_id: 'work',
      status: 'CONFIRMED',
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders: [{ minutes_before: 10 }]
    },
    {
      id: 'c2eebc99-9c0b-4ef8-bb6d-6bb9bd380a33',
      title: '代码重构与质量测试',
      notes: '运行自动化质量检查点与单元测试套件',
      start_timestamp: new Date(y, m, d, 14, 30).getTime(),
      end_timestamp: new Date(y, m, d, 16, 0).getTime(),
      is_all_day: false,
      category_id: 'dev',
      status: 'CONFIRMED',
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders: []
    }
  ];
  saveStoredEvents(seed);
  return seed;
}

// 4. View Types
export type CalendarViewType = 'day' | 'week' | 'month' | 'year';

// 5. Mount Visual Calendar Experience UI into #app
function initAppUI() {
  const app = document.getElementById('app');
  if (!app) return;

  const now = new Date();
  let currentYear = now.getFullYear();
  let currentMonth = now.getMonth() + 1; // 1-12
  let currentDay = now.getDate();
  let currentView: CalendarViewType = 'month';
  let selectedDateKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`;
  let expandedWeekDayKey: string | null = null;
  let events: CalendarEvent[] = loadStoredEvents();
  let editingEventId: string | null = null;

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

        <div class="blocko-header-actions">
          <!-- View Switcher Tabs -->
          <div class="view-switcher" role="tablist">
            <button class="view-tab-btn" data-view="day" id="tab-day">日视图</button>
            <button class="view-tab-btn" data-view="week" id="tab-week">周视图</button>
            <button class="view-tab-btn active" data-view="month" id="tab-month">月视图</button>
            <button class="view-tab-btn" data-view="year" id="tab-year">年视图</button>
          </div>

          <!-- Controls & Date Nav -->
          <div class="blocko-controls">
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
            <button id="btn-skin-store" class="btn btn-accent" title="DLC 皮肤商店与拓扑装配">
              <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
              皮肤商店
            </button>
            <button id="btn-settings" class="btn btn-ghost" title="数据管理与备份合规">
              <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            </button>
            <button id="btn-test-notif" class="btn btn-ghost" title="测试提醒通知">
              <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
            </button>
          </div>
        </div>
      </header>

      <main class="blocko-main">
        <section class="blocko-card calendar-workspace">
          <!-- Month View Container -->
          <div id="view-container-month" class="view-container active">
            <div class="weekdays-bar">
              <span>周一</span><span>周二</span><span>周三</span><span>周四</span><span>周五</span><span class="weekend">周六</span><span class="weekend">周日</span>
            </div>
            <div id="calendar-month-grid" class="calendar-grid"></div>
          </div>

          <!-- Week View Container -->
          <div id="view-container-week" class="view-container">
            <div id="week-header-bar" class="week-header-bar"></div>
            <div id="week-timeline-scroll" class="timeline-scroll-container">
              <div class="timeline-hours-col" id="week-hours-col"></div>
              <div class="week-columns-grid" id="week-columns-grid"></div>
            </div>
          </div>

          <!-- Day View Container -->
          <div id="view-container-day" class="view-container">
            <div id="day-header-bar" class="day-header-bar"></div>
            <div id="day-timeline-scroll" class="timeline-scroll-container">
              <div class="timeline-hours-col" id="day-hours-col"></div>
              <div class="day-column-area" id="day-column-area"></div>
            </div>
          </div>

          <!-- Year View Container -->
          <div id="view-container-year" class="view-container">
            <div id="year-months-grid" class="year-months-grid"></div>
          </div>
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

          <div class="blocko-card events-agenda-card">
            <div class="card-header">
              <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
              <h3 id="agenda-card-title">选中日期日程列表</h3>
            </div>
            <div id="selected-day-events" class="day-events-list">
              暂无日程
            </div>
          </div>

          <div class="blocko-card feature-card">
            <div class="card-header">
              <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
              <h3>内核引擎状态</h3>
            </div>
            <ul class="feature-list">
              <li><span class="badge ok">✓</span> <strong>@blocko/core</strong>: 农历/节气/调休/RRULE计算</li>
              <li><span class="badge ok">✓</span> <strong>@blocko/ui</strong>: 42格月矩阵与重叠日程染色算法</li>
              <li><span class="badge ok">✓</span> <strong>@blocko/pal</strong>: Web Notification & PWA 适配</li>
              <li><span class="badge ok">✓</span> <strong>多视图矩阵</strong>: 日 / 周 / 月 / 年全周期交互</li>
            </ul>
          </div>
        </aside>
      </main>

      <!-- Event Modal (Create / Edit) -->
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
              <input type="text" id="event-input-title" class="form-input" placeholder="请输入日程标题（最多100字）" maxlength="100" required />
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
                  <option value="RRULE:FREQ=YEARLY;INTERVAL=1">每年重复</option>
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
              <textarea id="event-input-notes" class="form-textarea" rows="3" placeholder="添加备注或说明（最多2000字）" maxlength="2000"></textarea>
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

      <!-- DLC Skin Store Modal adhering to SKIN_PROTOCOL_SPEC.md v4.6 -->
      <div id="skin-store-modal" class="blocko-modal-backdrop" style="display: none;">
        <div class="blocko-modal skin-store-dialog">
          <div class="modal-header">
            <div style="display: flex; align-items: center; gap: 8px;">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
              <h3>DLC 精品皮肤生态与拓扑装配中心</h3>
            </div>
            <button id="btn-skin-modal-close" class="modal-close-btn" title="关闭">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div class="skin-store-body">
            <div class="skin-store-banner">
              <strong>Layered Temporal Topology & Slot-Driven Skin Protocol (v4.6)</strong>
              <p>官方静态沙盒签名（0 动态 JS 执行）。支持原子语义零件（part-*）重排、多态原位展开与自定义拓扑视口。</p>
            </div>
            <div id="skin-store-grid" class="skin-store-grid">
              <!-- Dynamically populated from BUILTIN_SKINS -->
            </div>
          </div>
        </div>
      </div>

      <!-- Settings & GDPR Data Privacy Modal -->
      <div id="settings-modal" class="blocko-modal-backdrop" style="display: none;">
        <div class="blocko-modal">
          <div class="modal-header">
            <div style="display: flex; align-items: center; gap: 8px;">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
              <h3>系统设置与数据主权</h3>
            </div>
            <button id="btn-settings-modal-close" class="modal-close-btn" title="关闭">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div class="modal-form">
            <div class="form-group">
              <label>数据导出与便携性 (GDPR Article 20)</label>
              <div style="display: flex; gap: 10px; margin-top: 4px;">
                <button type="button" id="btn-export-ics" class="btn btn-ghost" style="flex: 1;">
                  导出标准 .ics (Apple/Google 日历)
                </button>
                <button type="button" id="btn-export-json" class="btn btn-ghost" style="flex: 1;">
                  导出全量 JSON 数据
                </button>
              </div>
            </div>

            <div class="form-group" style="margin-top: 14px;">
              <label style="color: #b91c1c;">数据遗忘与粉碎重置 (GDPR Article 17)</label>
              <p style="font-size: 12px; color: var(--text-sub); line-height: 1.4; margin-top: 2px;">
                执行后将对本地 SQLite 数据库及缓存进行物理擦除，恢复至出厂全新未激活状态。此操作不可逆。
              </p>
              <button type="button" id="btn-wipe-data" class="btn btn-danger" style="margin-top: 8px;">
                物理粉碎本地所有数据
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  // Inject Styles
  const style = document.createElement('style');
  style.textContent = `
    :root {
      --bg: #f8fafc;
      --card-bg: #ffffff;
      --card-border: rgba(15, 23, 42, 0.08);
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
      --timeline-border: #e2e8f0;
      --cat-work: #2563eb;
      --cat-life: #10b981;
      --cat-dev: #8b5cf6;
      --cat-health: #f59e0b;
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
      max-width: 1340px;
      margin: 0 auto;
      padding: 24px 20px;
    }
    .blocko-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      margin-bottom: 20px;
      padding-bottom: 18px;
      border-bottom: 1px solid var(--card-border);
    }
    .blocko-brand {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .blocko-logo-img {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      object-fit: cover;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.08);
      border: 1px solid var(--card-border);
    }
    .blocko-title {
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text-main);
      line-height: 1.15;
    }
    .blocko-subtitle { font-size: 12.5px; color: var(--text-sub); margin-top: 2px; }
    .blocko-header-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 14px;
    }
    .view-switcher {
      display: flex;
      background: #e2e8f0;
      padding: 3px;
      border-radius: 10px;
      gap: 2px;
    }
    .view-tab-btn {
      padding: 6px 14px;
      border-radius: 8px;
      border: none;
      background: transparent;
      font-size: 13px;
      font-weight: 600;
      color: var(--text-sub);
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .view-tab-btn:hover {
      color: var(--text-main);
    }
    .view-tab-btn.active {
      background: #ffffff;
      color: var(--primary);
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
    }
    .blocko-controls {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .period-indicator {
      font-weight: 700;
      font-size: 16px;
      min-width: 140px;
      text-align: center;
      color: var(--text-main);
    }
    .btn-icon { width: 14px; height: 14px; vertical-align: -2px; }
    .card-header { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
    .section-icon { width: 18px; height: 18px; color: var(--primary); }
    .btn {
      padding: 7px 14px;
      border-radius: 8px;
      border: 1px solid var(--card-border);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .btn-ghost { background: #ffffff; color: var(--text-main); box-shadow: 0 1px 2px rgba(0,0,0,0.04); }
    .btn-ghost:hover { background: #f1f5f9; border-color: rgba(15, 23, 42, 0.12); }
    .btn-primary { background: var(--primary); color: #fff; border-color: var(--primary); box-shadow: 0 2px 6px rgba(37, 99, 235, 0.2); }
    .btn-primary:hover { background: var(--primary-hover); }
    .btn-accent { background: #f8fafc; color: var(--text-main); border-color: #cbd5e1; }
    .btn-accent:hover { background: #f1f5f9; }
    .btn-danger { background: #fee2e2; color: #b91c1c; border-color: #fca5a5; }
    .btn-danger:hover { background: #fecaca; }

    .blocko-main { display: grid; grid-template-columns: 1fr 340px; gap: 20px; }
    @media (max-width: 980px) {
      .blocko-main { grid-template-columns: 1fr; }
    }
    .blocko-card {
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 14px;
      padding: 20px;
      box-shadow: var(--card-shadow);
    }
    .calendar-workspace {
      overflow: hidden;
      min-height: 600px;
    }
    .view-container {
      display: none;
    }
    .view-container.active {
      display: block;
    }

    /* Month View */
    .weekdays-bar {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      text-align: center;
      font-weight: 600;
      font-size: 13px;
      color: var(--text-sub);
      padding-bottom: 12px;
      margin-bottom: 10px;
      border-bottom: 1px solid var(--card-border);
    }
    .weekdays-bar .weekend { color: #d97706; }
    .calendar-grid {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      grid-auto-rows: 92px;
      gap: 8px;
    }
    .calendar-cell {
      background: var(--cell-bg);
      border: 1px solid var(--card-border);
      border-radius: 9px;
      padding: 6px 7px;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      position: relative;
      transition: all 0.15s ease;
      overflow: hidden;
      min-height: 92px;
    }
    .calendar-cell:hover {
      background: var(--cell-hover);
      border-color: #cbd5e1;
      transform: translateY(-1px);
      box-shadow: 0 4px 10px rgba(15, 23, 42, 0.04);
    }
    .calendar-cell.other-month { opacity: 0.38; }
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
      line-height: 1;
      margin-bottom: 2px;
    }
    .cell-day {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text-main);
    }
    .cell-badge {
      font-size: 9.5px;
      padding: 1px 3.5px;
      border-radius: 3px;
      font-weight: 600;
    }
    .cell-badge.rest { background: #dcfce7; color: #15803d; }
    .cell-badge.work { background: #fee2e2; color: #b91c1c; }
    .cell-events-indicator {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin: 2px 0 auto 0;
      overflow: hidden;
    }
    .month-event-pill {
      font-size: 10px;
      padding: 1px 4px;
      border-radius: 3px;
      background: #e0f2fe;
      color: #0369a1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      border-left: 2px solid var(--primary);
      line-height: 1.35;
    }
    .month-event-more {
      font-size: 9.5px;
      color: var(--text-muted);
      line-height: 1.2;
      padding-left: 2px;
    }
    .cell-lunar {
      font-size: 10px;
      color: var(--text-sub);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-top: auto;
      line-height: 1.2;
      padding-top: 2px;
    }
    .cell-lunar.solar-term {
      color: #0284c7;
      font-weight: 600;
    }

    /* Week & Day Views */
    .week-header-bar {
      display: flex;
      border-bottom: 1px solid var(--card-border);
      border-left: 1px solid transparent;
      border-right: 1px solid transparent;
      padding-bottom: 10px;
      margin-bottom: 10px;
      text-align: center;
      box-sizing: border-box;
      overflow-x: hidden;
      white-space: nowrap;
    }
    .week-header-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      color: var(--text-sub);
      cursor: pointer;
      padding: 4px 0;
      border-radius: 6px;
      box-sizing: border-box;
      border-right: 1px solid transparent;
      flex-shrink: 0;
    }
    .week-header-item:last-child {
      border-right: none;
    }
    .week-header-item:hover { background: #f1f5f9; }
    .week-header-item.selected { background: #eff6ff; font-weight: 700; color: var(--primary); }
    .week-header-day { font-size: 15px; font-weight: 600; color: var(--text-main); margin-top: 2px; }
    .week-header-item.today .week-header-day {
      background: var(--primary);
      color: #fff;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      line-height: 24px;
    }

    .day-header-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--card-border);
      margin-bottom: 12px;
    }
    .day-header-info { display: flex; align-items: center; gap: 10px; }
    .day-header-title { font-size: 17px; font-weight: 700; color: var(--text-main); }
    .day-header-sub { font-size: 13px; color: var(--text-sub); }

    .timeline-scroll-container {
      display: flex;
      height: 540px;
      overflow-y: auto;
      overflow-x: auto;
      position: relative;
      border: 1px solid var(--card-border);
      border-radius: 10px;
      background: #fafafa;
    }
    .timeline-hours-col {
      width: 56px;
      flex-shrink: 0;
      border-right: 1px solid var(--timeline-border);
      background: #fff;
    }
    .timeline-hour-label {
      height: 60px;
      font-size: 11px;
      color: var(--text-muted);
      text-align: right;
      padding-right: 8px;
      transform: translateY(-8px);
      box-sizing: border-box;
    }
    .week-columns-grid {
      display: flex;
      flex: 1;
      position: relative;
      background: #fff;
      min-width: 0;
    }
    .week-col {
      border-right: 1px solid var(--timeline-border);
      position: relative;
      height: 1440px; /* 24 hours * 60px */
      box-sizing: border-box;
      transition: flex-basis 0.25s cubic-bezier(0.16, 1, 0.3, 1), min-width 0.25s cubic-bezier(0.16, 1, 0.3, 1), width 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .week-col:last-child { border-right: none; }
    .day-column-area {
      flex: 1;
      position: relative;
      height: 1440px; /* 24 hours * 60px */
      background: #fff;
    }
    .timeline-hour-slot {
      height: 60px;
      border-bottom: 1px dashed rgba(226, 232, 240, 0.8);
      box-sizing: border-box;
      pointer-events: none;
    }
    .timeline-now-line {
      position: absolute;
      left: 0;
      right: 0;
      height: 2px;
      background: #ef4444;
      z-index: 20;
      pointer-events: none;
    }
    .timeline-now-line::before {
      content: '';
      position: absolute;
      left: -4px;
      top: -4px;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #ef4444;
    }
    .timeline-event-block {
      position: absolute;
      border-radius: 6px;
      padding: 4px 6px;
      font-size: 11px;
      overflow: hidden;
      cursor: pointer;
      box-shadow: 0 1px 3px rgba(0,0,0,0.08);
      border-left: 3px solid;
      background: #f1f5f9;
      color: var(--text-main);
      transition: transform 0.1s ease, width 0.2s ease, left 0.2s ease;
      z-index: 10;
    }
    .timeline-event-block:hover {
      transform: translateY(-1px);
      box-shadow: 0 4px 8px rgba(0,0,0,0.12);
      z-index: 25;
    }
    .timeline-event-block.compressed {
      padding: 0;
      border-left-width: 2px;
      border-radius: 4px;
      opacity: 0.95;
    }
    .timeline-event-block.compressed:hover {
      opacity: 1;
      filter: brightness(0.97);
    }
    .timeline-event-block.compressed .evt-title,
    .timeline-event-block.compressed .evt-time {
      display: none;
    }
    .timeline-event-block .evt-title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.25; }
    .timeline-event-block .evt-time { font-size: 9.5px; opacity: 0.8; margin-top: 2px; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    /* Year View */
    .year-months-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 14px;
    }
    @media (max-width: 1100px) {
      .year-months-grid { grid-template-columns: repeat(3, 1fr); }
    }
    @media (max-width: 768px) {
      .year-months-grid { grid-template-columns: repeat(2, 1fr); }
    }
    .year-month-card {
      background: #fff;
      border: 1px solid var(--card-border);
      border-radius: 10px;
      padding: 12px;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .year-month-card:hover {
      border-color: var(--primary);
      box-shadow: 0 3px 10px rgba(0,0,0,0.05);
    }
    .year-month-header {
      font-size: 14px;
      font-weight: 700;
      color: var(--text-main);
      margin-bottom: 8px;
      display: flex;
      justify-content: space-between;
    }
    .year-month-mini-grid {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 3px;
    }
    .year-mini-day {
      aspect-ratio: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 9.5px;
      border-radius: 3px;
      color: var(--text-sub);
    }
    .year-mini-day.has-events {
      background: #dbeafe;
      color: #1d4ed8;
      font-weight: 700;
    }
    .year-mini-day.today {
      background: var(--primary);
      color: #fff;
      font-weight: 700;
    }
    .year-mini-day.other-month { opacity: 0.2; }

    /* Sidebar & Details */
    .blocko-sidebar { display: flex; flex-direction: column; gap: 16px; }
    .blocko-sidebar h3 { font-size: 14.5px; font-weight: 600; color: var(--text-main); }
    .day-details-content {
      font-size: 13px;
      line-height: 1.6;
      color: #334155;
      background: #f8fafc;
      border: 1px solid var(--card-border);
      padding: 14px;
      border-radius: 10px;
    }
    .day-events-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 240px;
      overflow-y: auto;
    }
    .event-agenda-item {
      background: #f8fafc;
      border: 1px solid var(--card-border);
      border-radius: 8px;
      padding: 10px;
      cursor: pointer;
      transition: all 0.15s ease;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .event-agenda-item:hover {
      background: #ffffff;
      border-color: #cbd5e1;
      box-shadow: 0 2px 6px rgba(0,0,0,0.05);
    }
    .event-agenda-meta { display: flex; flex-direction: column; gap: 3px; }
    .event-agenda-title { font-size: 13.5px; font-weight: 600; color: var(--text-main); }
    .event-agenda-time { font-size: 11.5px; color: var(--text-sub); }
    .event-cat-tag {
      font-size: 11px;
      padding: 2px 6px;
      border-radius: 4px;
      font-weight: 500;
    }
    .cat-work { background: #dbeafe; color: #1e40af; }
    .cat-life { background: #dcfce7; color: #166534; }
    .cat-dev { background: #ede9fe; color: #5b21b6; }
    .cat-health { background: #fef3c7; color: #92400e; }

    .feature-list { list-style: none; display: flex; flex-direction: column; gap: 8px; font-size: 12.5px; color: var(--text-sub); }
    .feature-list strong { color: var(--text-main); }
    .badge.ok {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
      background: #10b981;
      color: #fff;
      border-radius: 50%;
      font-size: 9px;
      margin-right: 6px;
    }

    /* In-App Banner */
    .blocko-inapp-banner {
      position: fixed;
      top: 24px;
      right: 24px;
      background: #ffffff;
      border: 1.5px solid var(--primary);
      color: var(--text-main);
      padding: 14px 18px;
      border-radius: 12px;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.12), 0 2px 6px rgba(15, 23, 42, 0.04);
      z-index: 9999;
      animation: slideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1);
      display: flex;
      align-items: flex-start;
      gap: 14px;
      max-width: 360px;
      cursor: pointer;
    }
    .blocko-inapp-banner:hover {
      box-shadow: 0 16px 36px rgba(15, 23, 42, 0.16);
    }
    .banner-content {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .banner-content strong {
      font-size: 14px;
      color: var(--text-main);
      font-weight: 700;
    }
    .banner-content p {
      font-size: 12.5px;
      color: var(--text-sub);
      line-height: 1.4;
    }
    .banner-close-btn {
      background: none;
      border: none;
      width: 24px;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      color: var(--text-muted);
      border-radius: 6px;
      padding: 0;
      flex-shrink: 0;
      transition: all 0.15s ease;
    }
    .banner-close-btn:hover {
      background: #f1f5f9;
      color: var(--text-main);
    }
    .banner-close-btn svg {
      width: 14px;
      height: 14px;
    }
    .blocko-inapp-banner.fade-out {
      opacity: 0;
      transform: translateY(-8px);
      transition: all 0.3s ease;
    }
    @keyframes slideIn {
      from { transform: translateX(110%); opacity: 0; }
      to { transform: translateX(0); opacity: 1; }
    }

    /* Modal Backdrop & Form */
    .blocko-modal-backdrop {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(15, 23, 42, 0.45);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10000;
      padding: 16px;
    }
    .blocko-modal {
      background: #ffffff;
      width: 100%;
      max-width: 520px;
      border-radius: 14px;
      box-shadow: 0 20px 40px rgba(15, 23, 42, 0.15);
      border: 1px solid var(--card-border);
      overflow: hidden;
      animation: modalFadeIn 0.2s ease;
    }
    @keyframes modalFadeIn {
      from { opacity: 0; transform: scale(0.96); }
      to { opacity: 1; transform: scale(1); }
    }
    .modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 16px 20px;
      border-bottom: 1px solid var(--card-border);
    }
    .modal-header h3 { font-size: 16px; font-weight: 700; color: var(--text-main); }
    .modal-close-btn {
      background: none;
      border: none;
      width: 28px;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      color: var(--text-sub);
      border-radius: 6px;
    }
    .modal-close-btn:hover { background: #f1f5f9; color: var(--text-main); }
    .modal-close-btn svg { width: 16px; height: 16px; }

    .modal-form {
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .form-group { display: flex; flex-direction: column; gap: 5px; }
    .form-group label { font-size: 12.5px; font-weight: 600; color: var(--text-main); }
    .form-group label .required { color: #ef4444; }
    .form-row { display: flex; gap: 12px; align-items: flex-end; }
    .form-checkbox-row { align-items: center; justify-content: space-between; }
    .checkbox-label {
      font-size: 13px;
      color: var(--text-main);
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      user-select: none;
    }
    .flex-1 { flex: 1; }
    .form-input, .form-select, .form-textarea {
      width: 100%;
      padding: 8px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 7px;
      font-size: 13px;
      color: var(--text-main);
      background: #ffffff;
      outline: none;
      transition: border-color 0.15s ease;
      font-family: inherit;
    }
    .form-input:focus, .form-select:focus, .form-textarea:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
    }
    .field-hint {
      font-size: 11px;
      color: var(--text-muted);
      text-align: right;
    }
    .modal-actions {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--card-border);
      margin-top: 4px;
    }

    /* DLC Skin Store Modal Styles adhering to SKIN_PROTOCOL_SPEC.md v4.6 */
    .skin-store-dialog {
      max-width: 820px;
      max-height: 85vh;
      display: flex;
      flex-direction: column;
    }
    .skin-store-body {
      padding: 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .skin-store-banner {
      background: linear-gradient(135deg, #1e293b, #0f172a);
      color: #f8fafc;
      padding: 16px 20px;
      border-radius: 12px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    }
    .skin-store-banner strong { font-size: 14px; color: #38bdf8; display: block; margin-bottom: 4px; }
    .skin-store-banner p { font-size: 12.5px; color: #94a3b8; line-height: 1.4; margin: 0; }
    .skin-store-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: 16px;
    }
    .skin-card {
      background: var(--card-bg);
      border: 1.5px solid var(--card-border);
      border-radius: 12px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .skin-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
      border-color: var(--primary);
    }
    .skin-card.active-skin {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px var(--primary);
    }
    .skin-preview-wrap {
      width: 100%;
      height: 110px;
      background: #e2e8f0;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .skin-preview-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .skin-card-info {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      flex: 1;
    }
    .skin-card-title {
      font-size: 14px;
      font-weight: 700;
      color: var(--text-main);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .skin-badge-applied {
      font-size: 10px;
      padding: 2px 6px;
      border-radius: 4px;
      background: #dcfce7;
      color: #15803d;
      font-weight: 600;
    }
    .skin-card-desc {
      font-size: 12px;
      color: var(--text-sub);
      line-height: 1.4;
      flex: 1;
    }
    .skin-card-author {
      font-size: 11px;
      color: var(--text-muted);
      margin-top: 4px;
    }
    .skin-card-actions {
      padding: 0 14px 14px 14px;
      display: flex;
      gap: 8px;
    }

    /* Semantic Primitives (.blocko-slot, .blocko-slice, .part-*) adhering to SKIN_PROTOCOL_SPEC.md v4.6 */
    .blocko-slot {
      contain: layout style paint;
      position: relative;
    }
    .blocko-slice {
      position: relative;
      background: #eff6ff;
      border-left: 3px solid var(--entity-color, #2563eb);
      border-radius: 4px;
      padding: 2px 6px;
      font-size: 11px;
      display: flex;
      align-items: center;
      gap: 4px;
      cursor: pointer;
      user-select: none;
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .blocko-slice:hover {
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.1);
      transform: translateY(-1px);
      z-index: 30;
    }
    .part-progress {
      display: none;
      font-size: 9px;
      opacity: 0.7;
    }
    .part-time {
      display: none;
      font-size: 10px;
      color: var(--text-muted);
    }
    .part-title {
      font-weight: 600;
      color: var(--text-main);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex: 1;
    }
    .part-excerpt { display: none; }
    .part-priority {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: transparent;
    }
    .part-priority[data-level="3"] { background: #ef4444; }
    .part-tags { display: flex; gap: 2px; }
    .part-action-toggle {
      width: 14px;
      height: 14px;
      border: 1px solid #94a3b8;
      border-radius: 3px;
      background: #ffffff;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      flex-shrink: 0;
    }
    .blocko-slice[data-status="completed"] .part-action-toggle {
      background: #10b981;
      border-color: #10b981;
    }
    .blocko-slice[data-status="completed"] .part-action-toggle::after {
      content: '✓';
      color: #ffffff;
      font-size: 9px;
      font-weight: bold;
    }
    .blocko-slice[data-status="completed"] .part-title {
      text-decoration: line-through;
      opacity: 0.6;
    }

    /* Multi-state In-situ and Popover Preview Card (part-preview-card) */
    .part-preview-card {
      display: none;
      position: absolute;
      top: 100%;
      left: 0;
      width: 240px;
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 10px;
      box-shadow: 0 12px 28px rgba(15, 23, 42, 0.15);
      padding: 12px;
      z-index: 100;
      cursor: default;
    }
    .blocko-slice:is(:hover, :focus-within, [data-preview-active="true"]) .part-preview-card {
      display: block;
      animation: popoverFadeIn 0.15s ease-out;
    }
    @keyframes popoverFadeIn {
      from { opacity: 0; transform: translateY(-4px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .preview-inner { display: flex; flex-direction: column; gap: 6px; }
    .preview-header { display: flex; justify-content: space-between; align-items: center; }
    .preview-tag-badge { font-size: 10px; background: #e0f2fe; color: #0284c7; padding: 2px 6px; border-radius: 4px; font-weight: 600; }
    .preview-status-badge { font-size: 10px; padding: 2px 6px; border-radius: 4px; }
    .preview-status-badge.completed { background: #dcfce7; color: #15803d; }
    .preview-status-badge.pending { background: #fef3c7; color: #b45309; }
    .preview-title { font-size: 13.5px; font-weight: 700; color: var(--text-main); margin: 0; }
    .preview-time-bar { display: flex; align-items: center; gap: 4px; font-size: 11px; color: var(--text-sub); }
    .preview-excerpt { font-size: 12px; color: var(--text-sub); margin: 0; line-height: 1.35; }
    .preview-actions { display: flex; gap: 6px; margin-top: 4px; }
    .preview-btn {
      flex: 1;
      padding: 5px 8px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      border: 1px solid var(--card-border);
      background: var(--bg);
      color: var(--text-main);
      cursor: pointer;
    }
    .preview-btn:hover { background: #f1f5f9; }
    .preview-btn.danger { color: #dc2626; border-color: #fecaca; }
    .preview-btn.danger:hover { background: #fee2e2; }
  `;
  document.head.appendChild(style);

  // Helper: Get events for a specific day key (YYYY-MM-DD)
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
        if (occurrences.length > 0) {
          dayMatches.push(evt);
        }
      }
    }
    return dayMatches;
  }

  // Update Period Label based on View
  function updatePeriodLabel() {
    const label = document.getElementById('current-period-label');
    if (!label) return;

    if (currentView === 'year') {
      label.textContent = `${currentYear}年`;
    } else if (currentView === 'month') {
      label.textContent = `${currentYear}年 ${String(currentMonth).padStart(2, '0')}月`;
    } else if (currentView === 'week') {
      const [startD, endD] = getWeekRange(currentYear, currentMonth, currentDay);
      const sStr = `${startD.getMonth() + 1}/${startD.getDate()}`;
      const eStr = `${endD.getMonth() + 1}/${endD.getDate()}`;
      label.textContent = `${currentYear}年 ${sStr} - ${eStr}`;
    } else if (currentView === 'day') {
      label.textContent = `${currentYear}年${currentMonth}月${currentDay}日`;
    }
  }

  // Get Monday-Sunday range for given date
  function getWeekRange(year: number, month: number, day: number): [Date, Date] {
    const d = new Date(year, month - 1, day);
    const dayOfWeek = d.getDay(); // 0 is Sun
    const diffToMonday = (dayOfWeek + 6) % 7;
    const monday = new Date(year, month - 1, day - diffToMonday);
    const sunday = new Date(monday.getTime() + 6 * 86400000);
    return [monday, sunday];
  }

  // Render Functions for Views
  function renderActiveView() {
    updatePeriodLabel();

    // Toggle container classes
    document.querySelectorAll('.view-container').forEach((el) => el.classList.remove('active'));
    document.querySelectorAll('.view-tab-btn').forEach((btn) => btn.classList.remove('active'));

    const activeTab = document.getElementById(`tab-${currentView}`);
    activeTab?.classList.add('active');

    const activeContainer = document.getElementById(`view-container-${currentView}`);
    activeContainer?.classList.add('active');

    if (currentView === 'month') {
      renderMonthView();
    } else if (currentView === 'week') {
      renderWeekView();
    } else if (currentView === 'day') {
      renderDayView();
    } else if (currentView === 'year') {
      renderYearView();
    }

    renderSidebarDetails();
  }

  // Render Month View
  function renderMonthView() {
    const grid = document.getElementById('calendar-month-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const cells = generateMonthMatrix(currentYear, currentMonth, true);

    cells.forEach((cell) => {
      const cellEl = document.createElement('div');
      const isSelected = cell.dateKey === selectedDateKey;
      const dayEvts = getEventsForDay(cell.dateKey);
      const [cy, cm, cd] = cell.dateKey.split('-').map(Number);
      const slotStart = new Date(cy!, cm! - 1, cd!, 0, 0, 0).getTime();
      const slotEnd = new Date(cy!, cm! - 1, cd!, 23, 59, 59, 999).getTime();

      const temporalEntities: TemporalEntity[] = dayEvts.map((e) => ({
        id: e.id,
        title: e.title,
        excerpt: e.notes,
        start_at: e.start_timestamp,
        end_at: e.end_timestamp,
        is_all_day: e.is_all_day,
        status: e.status === 'COMPLETED' ? 'completed' : e.status === 'CANCELLED' ? 'cancelled' : 'pending',
        priority: 0,
        tags: [e.category_id || 'work']
      }));

      const slotCtx = buildSlotSlices(cell.dateKey, slotStart, slotEnd, temporalEntities);

      cellEl.className = `calendar-cell blocko-slot ${!cell.isCurrentMonth ? 'other-month' : ''} ${cell.isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
      cellEl.setAttribute('data-slot-id', cell.dateKey);
      cellEl.setAttribute('data-is-today', String(cell.isToday));
      cellEl.setAttribute('data-has-urgent', String(slotCtx.summary.has_urgent));
      cellEl.style.setProperty('--slot-count-load', String(slotCtx.summary.count_load));
      cellEl.style.setProperty('--slot-time-load', String(slotCtx.summary.time_load));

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
        <div class="blocko-slice-container cell-events-indicator"></div>
        <div class="cell-lunar ${isSolarTerm ? 'solar-term' : ''}">${cell.displayLunarText}</div>
      `;

      // Mount EventSlice primitives into slice-container
      const sliceContainer = cellEl.querySelector('.blocko-slice-container');
      if (sliceContainer && slotCtx.events.length > 0) {
        slotCtx.events.slice(0, 2).forEach((slice) => {
          const sliceEl = renderSliceDOM(slice);
          sliceContainer.appendChild(sliceEl);
        });
        if (slotCtx.events.length > 2) {
          const moreEl = document.createElement('div');
          moreEl.className = 'month-event-more';
          moreEl.textContent = `+${slotCtx.events.length - 2}项`;
          sliceContainer.appendChild(moreEl);
        }
      }

      cellEl.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        if (target.closest('[data-action="toggle"]')) {
          const sliceEl = target.closest('.blocko-slice');
          const entityId = sliceEl?.getAttribute('data-entity-id');
          if (entityId) {
            e.stopPropagation();
            const evt = events.find(x => x.id === entityId);
            if (evt) {
              evt.status = evt.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
              saveStoredEvents(events);
              renderActiveView();
            }
          }
          return;
        }

        if (target.closest('[data-action="delete"]')) {
          const sliceEl = target.closest('.blocko-slice');
          const entityId = sliceEl?.getAttribute('data-entity-id');
          if (entityId) {
            e.stopPropagation();
            events = events.filter(x => x.id !== entityId);
            saveStoredEvents(events);
            renderActiveView();
          }
          return;
        }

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

  // Render Week View (0:00 - 24:00 timeline + layoutOverlappingTimeline)
  function renderWeekView() {
    const headerBar = document.getElementById('week-header-bar');
    const hoursCol = document.getElementById('week-hours-col');
    const columnsGrid = document.getElementById('week-columns-grid');
    if (!headerBar || !hoursCol || !columnsGrid) return;

    headerBar.innerHTML = '<div style="width: 56px; min-width: 56px; max-width: 56px; flex: 0 0 56px; box-sizing: border-box;"></div>';
    hoursCol.innerHTML = '';
    columnsGrid.innerHTML = '';

    // Render Hours Col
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

      // Collect timeline events for this day first to determine expansion necessity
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

      // Apply greedy coloring column allocation algorithm
      const allocated: ColumnAllocatedItem[] = layoutOverlappingTimeline(timelineItems);
      const maxCols = allocated.reduce((m, item) => Math.max(m, item.totalColumns), 0);

      // Header Item & Column Width Calculation
      // User requirement: Do not affect left/right columns, only proportionally expand the clicked column and date header
      // Keep other columns at a strict fixed base width without shrinking or expanding (flex: 0 0 baseWidth)
      const BASE_COL_WIDTH = 120;
      const targetWidth = isExpanded ? Math.max(1, maxCols) * BASE_COL_WIDTH : BASE_COL_WIDTH;
      const targetFlex = `0 0 ${targetWidth}px`;

      // Header Item
      const hItem = document.createElement('div');
      hItem.className = `week-header-item ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
      hItem.style.flex = targetFlex;
      hItem.style.width = `${targetWidth}px`;
      hItem.style.minWidth = `${targetWidth}px`;
      hItem.style.maxWidth = `${targetWidth}px`;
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

      // Column in timeline
      const colEl = document.createElement('div');
      colEl.className = 'week-col';
      colEl.style.flex = targetFlex;
      colEl.style.width = `${targetWidth}px`;
      colEl.style.minWidth = `${targetWidth}px`;
      colEl.style.maxWidth = `${targetWidth}px`;

      // Draw horizontal slots
      for (let h = 0; h < 24; h++) {
        const slot = document.createElement('div');
        slot.className = 'timeline-hour-slot';
        colEl.appendChild(slot);
      }

      // Draw now-line if today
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

        // When not expanded and cluster has >= 3 concurrent events, enter compressed mode (color only, no text)
        const isClusterCrowded = item.totalColumns >= 3;
        const isCompressed = !isExpanded && isClusterCrowded;

        const widthPercent = 100 / item.totalColumns;
        const leftPercent = item.columnIndex * widthPercent;

        const catColor = getCategoryColor(evtRaw?.category_id || 'work');
        const sStr = formatMinutesToTime(item.startMinute);
        const eStr = formatMinutesToTime(item.endMinute);

        // Adhering to SKIN_PROTOCOL_SPEC v4.6 and CANVAS_ENGINE_SPEC v2.0
        const evtBlock = document.createElement('div');
        evtBlock.className = `timeline-event-block blocko-slice ${isCompressed ? 'compressed' : ''}`;
        evtBlock.setAttribute('data-slice-id', item.id);
        evtBlock.setAttribute('data-entity-id', item.id);
        evtBlock.setAttribute('data-type', 'event');
        evtBlock.setAttribute('data-status', evtRaw?.status === 'COMPLETED' ? 'completed' : 'pending');
        evtBlock.style.top = `${top}px`;
        evtBlock.style.height = `${height}px`;
        evtBlock.style.left = `${leftPercent}%`;
        evtBlock.style.width = `calc(${widthPercent}% - 2px)`;
        evtBlock.style.borderLeftColor = catColor.border;
        evtBlock.style.background = catColor.bg;
        evtBlock.style.setProperty('--entity-color', catColor.border);
        evtBlock.style.setProperty('--lane-index', String(item.columnIndex));
        evtBlock.style.setProperty('--lane-total', String(item.totalColumns));
        evtBlock.title = `${item.title} (${sStr} - ${eStr})`;

        if (!isCompressed) {
          evtBlock.innerHTML = `
            <div class="part-priority" data-level="${evtRaw?.priority ?? 0}"></div>
            <div class="part-title">${item.title}</div>
            <div class="part-time" style="display:block;">${sStr} - ${eStr}</div>
            <div class="part-preview-card">
              <div class="preview-inner">
                <div class="preview-header">
                  <span class="preview-tag-badge">${evtRaw?.category_id || '默认'}</span>
                  <span class="preview-status-badge ${evtRaw?.status === 'COMPLETED' ? 'completed' : 'pending'}">${evtRaw?.status === 'COMPLETED' ? '已完成' : '待办'}</span>
                </div>
                <h4 class="preview-title">${item.title}</h4>
                <div class="preview-time-bar">🕒 ${sStr} - ${eStr}</div>
                ${evtRaw?.notes ? `<p class="preview-excerpt">${evtRaw.notes}</p>` : ''}
                <div class="preview-actions">
                  <button class="preview-btn" data-action="toggle">${evtRaw?.status === 'COMPLETED' ? '设为未完成' : '标记完成'}</button>
                  <button class="preview-btn danger" data-action="delete">删除</button>
                </div>
              </div>
            </div>
          `;
        }

        evtBlock.addEventListener('click', (e) => {
          e.stopPropagation();
          const target = e.target as HTMLElement;
          if (target.closest('[data-action="toggle"]')) {
            if (evtRaw) {
              evtRaw.status = evtRaw.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
              saveStoredEvents(events);
              renderActiveView();
            }
            return;
          }
          if (target.closest('[data-action="delete"]')) {
            if (evtRaw) {
              events = events.filter((x) => x.id !== evtRaw.id);
              saveStoredEvents(events);
              renderActiveView();
            }
            return;
          }

          if (isCompressed) {
            // Click to expand day column so each event column takes full normal day width
            expandedWeekDayKey = dKey;
            selectedDateKey = dKey;
            renderActiveView();
          } else if (isExpanded) {
            // In expanded state, clicking an event opens edit modal
            if (evtRaw) openEventModalForEdit(evtRaw);
          } else {
            // Normal uncompressed single event click
            if (evtRaw) openEventModalForEdit(evtRaw);
          }
        });

        colEl.appendChild(evtBlock);
      });

      // Clicking column background collapses expanded state if already expanded
      colEl.addEventListener('click', (e) => {
        if (e.target === colEl || (e.target as HTMLElement).classList.contains('timeline-hour-slot')) {
          if (expandedWeekDayKey === dKey) {
            expandedWeekDayKey = null;
            renderActiveView();
          }
        }
      });

      // Double-click col to create event at clicked time
      colEl.addEventListener('dblclick', (e) => {
        const rect = colEl.getBoundingClientRect();
        const offsetY = e.clientY - rect.top;
        const minute = Math.floor(offsetY);
        openEventModalForDateAndTime(dKey, minute);
      });

      columnsGrid.appendChild(colEl);
    });

    // Auto-scroll timeline to 8:00 AM & Sync scrollbar padding and scrollLeft to header for perfect alignment
    const scrollContainer = document.getElementById('week-timeline-scroll');
    if (scrollContainer) {
      scrollContainer.scrollTop = 480;
      const scrollbarWidth = scrollContainer.offsetWidth - scrollContainer.clientWidth;
      headerBar.style.paddingRight = `${scrollbarWidth}px`;
      headerBar.scrollLeft = scrollContainer.scrollLeft;

      // Ensure horizontal scroll events keep header aligned with timeline columns
      if (!(scrollContainer as any)._hasWeekScrollHandler) {
        scrollContainer.addEventListener('scroll', () => {
          const hb = document.getElementById('week-header-bar');
          if (hb) {
            hb.scrollLeft = scrollContainer.scrollLeft;
          }
        });
        (scrollContainer as any)._hasWeekScrollHandler = true;
      }
    }
  }

  // Render Day View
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

    // Allocate timeline events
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

      const catColor = getCategoryColor(evtRaw?.category_id || 'work');
      const sStr = formatMinutesToTime(item.startMinute);
      const eStr = formatMinutesToTime(item.endMinute);

      // Adhering to SKIN_PROTOCOL_SPEC v4.6 and CANVAS_ENGINE_SPEC v2.0
      const evtBlock = document.createElement('div');
      evtBlock.className = 'timeline-event-block blocko-slice';
      evtBlock.setAttribute('data-slice-id', item.id);
      evtBlock.setAttribute('data-entity-id', item.id);
      evtBlock.setAttribute('data-type', 'event');
      evtBlock.setAttribute('data-status', evtRaw?.status === 'COMPLETED' ? 'completed' : 'pending');
      evtBlock.style.top = `${top}px`;
      evtBlock.style.height = `${height}px`;
      evtBlock.style.left = `${leftPercent}%`;
      evtBlock.style.width = `calc(${widthPercent}% - 6px)`;
      evtBlock.style.borderLeftColor = catColor.border;
      evtBlock.style.background = catColor.bg;
      evtBlock.style.setProperty('--entity-color', catColor.border);
      evtBlock.style.setProperty('--lane-index', String(item.columnIndex));
      evtBlock.style.setProperty('--lane-total', String(item.totalColumns));

      evtBlock.innerHTML = `
        <div class="part-priority" data-level="${evtRaw?.priority ?? 0}"></div>
        <div class="part-title">${item.title}</div>
        <div class="part-time" style="display:block;">${sStr} - ${eStr} ${evtRaw?.notes ? ' · ' + evtRaw.notes : ''}</div>
        <div class="part-preview-card">
          <div class="preview-inner">
            <div class="preview-header">
              <span class="preview-tag-badge">${evtRaw?.category_id || '默认'}</span>
              <span class="preview-status-badge ${evtRaw?.status === 'COMPLETED' ? 'completed' : 'pending'}">${evtRaw?.status === 'COMPLETED' ? '已完成' : '待办'}</span>
            </div>
            <h4 class="preview-title">${item.title}</h4>
            <div class="preview-time-bar">🕒 ${sStr} - ${eStr}</div>
            ${evtRaw?.notes ? `<p class="preview-excerpt">${evtRaw.notes}</p>` : ''}
            <div class="preview-actions">
              <button class="preview-btn" data-action="toggle">${evtRaw?.status === 'COMPLETED' ? '设为未完成' : '标记完成'}</button>
              <button class="preview-btn danger" data-action="delete">删除</button>
            </div>
          </div>
        </div>
      `;

      evtBlock.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = e.target as HTMLElement;
        if (target.closest('[data-action="toggle"]')) {
          if (evtRaw) {
            evtRaw.status = evtRaw.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
            saveStoredEvents(events);
            renderActiveView();
          }
          return;
        }
        if (target.closest('[data-action="delete"]')) {
          if (evtRaw) {
            events = events.filter((x) => x.id !== evtRaw.id);
            saveStoredEvents(events);
            renderActiveView();
          }
          return;
        }
        if (evtRaw) openEventModalForEdit(evtRaw);
      });

      colArea.appendChild(evtBlock);
    });

    colArea.addEventListener('dblclick', (e) => {
      const rect = colArea.getBoundingClientRect();
      const offsetY = e.clientY - rect.top;
      openEventModalForDateAndTime(selectedDateKey, Math.floor(offsetY));
    });

    const scrollContainer = document.getElementById('day-timeline-scroll');
    if (scrollContainer) {
      scrollContainer.scrollTop = 480;
    }
  }

  // Render Year View (12 mini month matrices)
  function renderYearView() {
    const container = document.getElementById('year-months-grid');
    if (!container) return;
    container.innerHTML = '';

    const yearData = generateYearData(currentYear);
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    yearData.months.forEach((monthData) => {
      const card = document.createElement('div');
      card.className = 'year-month-card';

      // Count events in this month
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

  // Render Sidebar Details (Lunar & Events Agenda)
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
        : '无特殊法定节假日';

      detailsContainer.innerHTML = `
        <div style="font-size: 16px; font-weight: 700; margin-bottom: 8px; color: #1e293b;">
          ${selectedDateKey}
        </div>
        <div style="margin-bottom: 4px;"><strong>农历：</strong>${lunar.lunarMonthChinese}${lunar.lunarDayChinese}</div>
        <div style="margin-bottom: 4px;"><strong>干支生肖：</strong>${lunar.yearGanZhi}年 【${lunar.yearShengXiao}】</div>
        <div style="margin-bottom: 4px;"><strong>廿四节气：</strong>${lunar.solarTerm || '无节气'}</div>
        <div style="margin-bottom: 4px;"><strong>休假状态：</strong>${holidayDesc}</div>
        <div style="margin-top: 10px; font-size: 11.5px; color: #64748b; border-top: 1px dashed rgba(15, 23, 42, 0.08); padding-top: 6px;">
          ✓ 状态由 <code>@blocko/core</code> 本地离线算法推算。
        </div>
      `;
    }

    if (agendaTitle) {
      agendaTitle.textContent = `${selectedDateKey} 日程列表`;
    }

    if (eventsContainer) {
      const dayEvts = getEventsForDay(selectedDateKey);
      if (dayEvts.length === 0) {
        eventsContainer.innerHTML = `<div style="font-size: 13px; color: var(--text-muted); text-align: center; padding: 20px 0;">当日暂无日程安排</div>`;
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

  // Helper: Format minutes into HH:MM
  function formatMinutesToTime(min: number): string {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function getCategoryColor(cat: string): { bg: string; border: string } {
    switch (cat) {
      case 'work':
        return { bg: '#eff6ff', border: '#2563eb' };
      case 'life':
        return { bg: '#f0fdf4', border: '#10b981' };
      case 'dev':
        return { bg: '#faf5ff', border: '#8b5cf6' };
      case 'health':
        return { bg: '#fffbeb', border: '#f59e0b' };
      default:
        return { bg: '#f1f5f9', border: '#64748b' };
    }
  }

  // Event Modal Logic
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
    const m = Math.floor((minute % 60) / 15) * 15; // snap to 15 min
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
    if (firstReminder) {
      reminderSelect.value = String(firstReminder.minutes_before);
    } else {
      reminderSelect.value = '-1';
    }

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

  // Close modal on backdrop click
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  // Delete event handler
  deleteBtn.addEventListener('click', () => {
    if (!editingEventId) return;
    events = events.filter((e) => e.id !== editingEventId);
    saveStoredEvents(events);
    closeModal();
    renderActiveView();
  });

  // Save / Submit event form
  form.addEventListener('submit', (e) => {
    e.preventDefault();

    const title = titleInput.value.trim();
    if (!title) {
      alert('请输入日程标题');
      return;
    }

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

    // Boundary check: end must be >= start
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

    // Validate using Zod schema
    const parseResult = CalendarEventSchema.safeParse(eventPayload);
    if (!parseResult.success) {
      alert(`表单数据验证失败: ${parseResult.error.errors[0]?.message}`);
      return;
    }

    if (editingEventId) {
      const idx = events.findIndex((x) => x.id === editingEventId);
      if (idx !== -1) {
        events[idx] = parseResult.data;
      }
    } else {
      events.push(parseResult.data);
    }

    saveStoredEvents(events);

    // Schedule notification if reminder set
    if (reminders.length > 0) {
      const triggerTime = startTimestamp - reminders[0]!.minutes_before * 60 * 1000;
      if (triggerTime > Date.now()) {
        notificationScheduler.schedule({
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

  // Top Nav Buttons & View Switcher Listeners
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
    if (currentView === 'year') {
      currentYear--;
    } else if (currentView === 'month') {
      currentMonth--;
      if (currentMonth < 1) {
        currentMonth = 12;
        currentYear--;
      }
    } else if (currentView === 'week') {
      const d = new Date(currentYear, currentMonth - 1, currentDay - 7);
      currentYear = d.getFullYear();
      currentMonth = d.getMonth() + 1;
      currentDay = d.getDate();
      selectedDateKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`;
    } else if (currentView === 'day') {
      const d = new Date(currentYear, currentMonth - 1, currentDay - 1);
      currentYear = d.getFullYear();
      currentMonth = d.getMonth() + 1;
      currentDay = d.getDate();
      selectedDateKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`;
    }
    renderActiveView();
  });

  document.getElementById('btn-next')?.addEventListener('click', () => {
    if (currentView === 'year') {
      currentYear++;
    } else if (currentView === 'month') {
      currentMonth++;
      if (currentMonth > 12) {
        currentMonth = 1;
        currentYear++;
      }
    } else if (currentView === 'week') {
      const d = new Date(currentYear, currentMonth - 1, currentDay + 7);
      currentYear = d.getFullYear();
      currentMonth = d.getMonth() + 1;
      currentDay = d.getDate();
      selectedDateKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`;
    } else if (currentView === 'day') {
      const d = new Date(currentYear, currentMonth - 1, currentDay + 1);
      currentYear = d.getFullYear();
      currentMonth = d.getMonth() + 1;
      currentDay = d.getDate();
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

  document.getElementById('btn-test-notif')?.addEventListener('click', () => {
    notificationScheduler.schedule({
      id: `test-${Date.now()}`,
      title: '时块 · Blocko 通知提醒',
      body: '离线引擎通知测试成功！支持零后台免心跳本地唤醒。',
      triggerTimestamp: Date.now() + 500
    });
  });

  // Skin Store & Settings Initialization
  const dlcManager = new DlcStoreManager(BUILTIN_SKINS, navigator.onLine);
  const tokensInjector = new DesignTokensInjector();

  // Apply default skin tokens
  const initialSkin = BUILTIN_SKINS.find(s => s.id === 'default-light') || BUILTIN_SKINS[0]!;
  tokensInjector.applyTokens(initialSkin.tokens);

  const skinStoreModal = document.getElementById('skin-store-modal') as HTMLElement;
  const skinStoreGrid = document.getElementById('skin-store-grid') as HTMLElement;
  const settingsModal = document.getElementById('settings-modal') as HTMLElement;

  function renderSkinStoreGrid() {
    if (!skinStoreGrid) return;
    skinStoreGrid.innerHTML = '';
    const { available, notice } = dlcManager.getDisplaySkins();

    if (notice) {
      const noticeBanner = document.createElement('div');
      noticeBanner.className = 'skin-store-banner';
      noticeBanner.style.background = '#fef3c7';
      noticeBanner.style.color = '#92400e';
      noticeBanner.innerHTML = `<strong>离线提示</strong><p>${notice}</p>`;
      skinStoreGrid.appendChild(noticeBanner);
    }

    const currentState = dlcManager.getState();

    available.forEach((skin) => {
      const isApplied = currentState.activeSkinId === skin.id;
      const card = document.createElement('div');
      card.className = `skin-card ${isApplied ? 'active-skin' : ''}`;

      card.innerHTML = `
        <div class="skin-preview-wrap">
          <img class="skin-preview-img" src="${skin.thumbnail}" alt="${skin.name}" />
        </div>
        <div class="skin-card-info">
          <div class="skin-card-title">
            <span>${skin.name}</span>
            ${isApplied ? '<span class="skin-badge-applied">当前装配</span>' : ''}
          </div>
          <div class="skin-card-desc">${skin.description}</div>
          <div class="skin-card-author">作者: ${skin.author} · v${skin.version}</div>
        </div>
        <div class="skin-card-actions">
          <button class="btn btn-primary btn-apply-skin" style="flex: 1;" ${isApplied ? 'disabled' : ''}>
            ${isApplied ? '已生效' : '装配皮肤'}
          </button>
        </div>
      `;

      const applyBtn = card.querySelector('.btn-apply-skin') as HTMLButtonElement;
      applyBtn?.addEventListener('click', () => {
        tokensInjector.clearTokens();
        tokensInjector.applyTokens(skin.tokens);
        dlcManager.setActiveSkin(skin.id);
        renderSkinStoreGrid();
        renderActiveView();
      });

      skinStoreGrid.appendChild(card);
    });
  }

  // Open & Close Skin Store Modal
  document.getElementById('btn-skin-store')?.addEventListener('click', () => {
    dlcManager.setOnline(navigator.onLine);
    renderSkinStoreGrid();
    skinStoreModal.style.display = 'flex';
  });

  document.getElementById('btn-skin-modal-close')?.addEventListener('click', () => {
    skinStoreModal.style.display = 'none';
  });

  skinStoreModal?.addEventListener('click', (e) => {
    if (e.target === skinStoreModal) {
      skinStoreModal.style.display = 'none';
    }
  });

  // Open & Close Settings Modal
  document.getElementById('btn-settings')?.addEventListener('click', () => {
    settingsModal.style.display = 'flex';
  });

  document.getElementById('btn-settings-modal-close')?.addEventListener('click', () => {
    settingsModal.style.display = 'none';
  });

  settingsModal?.addEventListener('click', (e) => {
    if (e.target === settingsModal) {
      settingsModal.style.display = 'none';
    }
  });

  // Export .ics (RFC 5545)
  document.getElementById('btn-export-ics')?.addEventListener('click', () => {
    const icsContent = CalendarExporter.exportToIcs(events);
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blocko-calendar-${new Date().toISOString().split('T')[0]}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // Export JSON
  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    const jsonContent = CalendarExporter.exportToJson(events);
    const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blocko-events-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // Wipe Data (GDPR Article 17)
  document.getElementById('btn-wipe-data')?.addEventListener('click', () => {
    const confirmed = confirm('确定要物理擦除所有本地日程与配置数据吗？此操作无法撤销！');
    if (!confirmed) return;
    localStorage.removeItem(STORAGE_KEY);
    events = [];
    settingsModal.style.display = 'none';
    renderActiveView();
    alert('本地数据已物理粉碎擦除，应用已恢复初始状态。');
  });

  // Global Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (modal.style.display === 'flex') closeModal();
      if (skinStoreModal.style.display === 'flex') skinStoreModal.style.display = 'none';
      if (settingsModal.style.display === 'flex') settingsModal.style.display = 'none';
    }
  });

  // Initial render
  renderActiveView();
}

// Initialize on DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAppUI);
} else {
  initAppUI();
}
