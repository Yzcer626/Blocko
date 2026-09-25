export const MOBILE_TEMPLATE_HTML = `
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
          <div style="display: flex; align-items: center; gap: 8px;">
            <img class="mobile-logo-img" src="/logo.jpg" alt="时块" />
            <div>
              <h1 class="mobile-title">时块</h1>
            </div>
          </div>
          <div class="user-header-container" id="user-header-container"></div>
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
          <button id="m-btn-skin" class="m-btn" title="个性化外观">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
          </button>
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
            轻触上方日期单元格，查看农历、节气与放假安排。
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

      <!-- Mobile Skin Sheet Modal -->
      <div id="m-skin-modal" class="m-modal-backdrop" style="display: none;">
        <div class="m-modal m-skin-sheet">
          <div class="m-modal-header">
            <div style="display: flex; align-items: center; gap: 6px;">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
              <h3>个性化外观装配</h3>
            </div>
            <button id="m-btn-skin-close" class="m-modal-close" title="关闭">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div class="m-skin-body" id="m-skin-list"></div>
        </div>
      </div>

      <!-- Settings & GDPR Data Privacy Modal -->
      <div id="settings-modal" class="blocko-modal-backdrop" style="display: none;">
        <div class="blocko-modal">
          <div class="modal-header">
            <div style="display: flex; align-items: center; gap: 8px;">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
              <h3>数据备份与隐私安全</h3>
            </div>
            <button id="btn-settings-modal-close" class="modal-close-btn" title="关闭">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div class="modal-form">
            <div class="form-group">
              <label>数据备份与导出</label>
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
              <label style="color: var(--holiday-work, #ef4444);">重置与清除本地数据</label>
              <p style="font-size: 12px; color: var(--text-sub); line-height: 1.4; margin-top: 2px;">
                执行后将清空本地存储的所有日程与缓存数据，恢复至出厂初始状态。此操作不可逆。
              </p>
              <button type="button" id="btn-wipe-data" class="btn btn-danger" style="margin-top: 8px;">
                清空本地所有数据
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Auth Modal Backdrop -->
      <div id="auth-modal" class="blocko-modal-backdrop" style="display: none;"></div>

      <!-- Account Deregistration Modal Backdrop -->
      <div id="deregister-modal" class="blocko-modal-backdrop" style="display: none;"></div>
    </div>
`;
