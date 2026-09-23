export const DESKTOP_TEMPLATE_HTML = `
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
