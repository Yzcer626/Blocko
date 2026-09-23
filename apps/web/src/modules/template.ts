export const APP_TEMPLATE_HTML = `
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
