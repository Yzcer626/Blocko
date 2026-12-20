export const APP_TEMPLATE_HTML = `
  <div class="blocko-container">
    <header class="blocko-header">
      <div class="blocko-brand">
        <img class="blocko-logo-img" src="/logo.png" alt="时块" />
        <div>
          <h1 class="blocko-title">时块</h1>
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
          <button type="button" id="btn-course" class="btn btn-ghost">课程排课</button>
          <button id="btn-skin-store" class="btn btn-accent" title="个性化主题与外观中心">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
            皮肤商店
          </button>
          <button id="btn-test-notif" class="btn btn-ghost" title="测试提醒通知">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
          </button>
          <div id="user-header-container" class="user-header-container"></div>
        </div>
      </div>
    </header>

    <main class="blocko-main" id="blocko-main" data-preview-active="false" data-preview-state="closed">
      <section class="blocko-card calendar-workspace blocko-canvas-viewport" id="blocko-canvas-viewport" data-skin-id="default-light" data-view-id="month" data-topology-type="linear_grid">
        <!-- Month View Container -->
        <div id="view-container-month" class="view-container active" data-topology-type="linear_grid">
          <div id="month-weekdays-bar" class="weekdays-bar" data-topology-hidden="false">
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

      <!-- Skin-Driven Global Preview Host conforming to SKIN_PROTOCOL_SPEC v4.7 -->
      <div id="blocko-global-preview-host" class="blocko-global-preview-host" aria-live="polite" data-preview-active="false" data-preview-state="closed"></div>
    </main>

    <div id="event-undo-notice" class="event-undo-notice" role="status" hidden></div>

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
          <div class="form-group" id="event-scope-group" hidden>
            <label for="event-scope">修改或删除范围</label>
            <select id="event-scope" class="form-select"><option value="occurrence">仅本次</option><option value="series">整个系列</option></select>
          </div>
          <div class="form-group">
            <label for="event-input-title">日程标题 <span class="required">*</span></label>
            <input type="text" id="event-input-title" class="form-input" placeholder="请输入日程标题（最多100字）" maxlength="100" required />
            <div class="field-hint" id="title-hint">0 / 100</div>
            <div class="event-field-error" id="event-title-error" role="alert"></div>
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

          <div class="event-field-error" id="event-range-error" role="alert"></div>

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
                <option value="study">学习课程</option>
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

          <div id="event-rule-options" hidden>
            <div class="form-row">
              <div class="form-group flex-1">
                <label for="event-rule-interval" id="event-rule-interval-label">重复间隔</label>
                <input id="event-rule-interval" class="form-input" type="number" min="1" max="9007199254740991" step="1" value="1" required disabled>
              </div>
              <div class="form-group flex-1">
                <label for="event-rule-end">重复结束方式</label>
                <select id="event-rule-end" class="form-select" disabled>
                  <option value="never">无截止</option>
                  <option value="count">按次数</option>
                  <option value="until">按截止日期</option>
                </select>
              </div>
            </div>
            <div id="event-rule-count-group" hidden>
              <div class="form-group">
                <label for="event-rule-count">总次数（含首次）</label>
                <input id="event-rule-count" class="form-input" type="number" min="1" max="9007199254740991" step="1" required disabled>
              </div>
            </div>
            <div id="event-rule-until-group" hidden>
              <div class="form-group">
                <label for="event-rule-until">截止日期</label>
                <input id="event-rule-until" class="form-input" type="date" required disabled>
              </div>
            </div>
          </div>

          <div class="form-group">
            <label for="event-input-notes">详细备注</label>
            <textarea id="event-input-notes" class="form-textarea" rows="3" placeholder="添加备注或说明（最多2000字）" maxlength="2000"></textarea>
            <div class="field-hint" id="notes-hint">0 / 2000</div>
          </div>

          <div id="event-modal-conflict-banner" class="event-modal-conflict-banner" role="alert" style="display: none;"></div>
        </form>
        <div class="modal-actions">
          <button type="button" id="btn-modal-delete" class="btn btn-danger" style="display: none; margin-right: auto;">删除日程</button>
          <button type="button" id="btn-modal-cancel" class="btn btn-ghost">取消</button>
          <button type="submit" form="event-form" id="btn-modal-save" class="btn btn-primary">保存日程</button>
        </div>
      </div>
    </div>

    <!-- DLC Skin Store Modal adhering to SKIN_PROTOCOL_SPEC.md v4.6 -->
    <div id="skin-store-modal" class="blocko-modal-backdrop" style="display: none;">
      <div class="blocko-modal skin-store-dialog" role="dialog" aria-modal="true" aria-labelledby="skin-store-title">
        <div class="modal-header">
          <div style="display: flex; align-items: center; gap: 8px;">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
            <h3 id="skin-store-title">个性化主题与外观装配中心</h3>
          </div>
          <button id="btn-skin-modal-close" class="modal-close-btn" title="关闭">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <div class="skin-store-body">
          <div id="skin-store-error" class="skin-store-error" role="alert" style="display: none;"></div>
          <div id="skin-store-grid" class="skin-store-grid">
            <!-- Dynamically populated from BUILTIN_SKINS -->
          </div>
          <div class="skin-import-section">
            <div class="skin-import-header">
              <strong>导入自定义皮肤清单 (Zero-Code Sandbox)</strong>
              <label class="btn btn-ghost skin-import-file-label">
                选择 JSON 文件
                <input type="file" id="skin-import-file" accept=".json,application/json" style="display: none;" />
              </label>
            </div>
            <textarea id="skin-import-json" class="form-textarea skin-import-textarea" rows="3" placeholder="粘贴经签名的 manifest.json 或皮肤包 JSON（经 SkinSecurityScanner 沙箱校验后安全加载）"></textarea>
            <div style="display: flex; justify-content: flex-end; gap: 8px;">
              <button type="button" id="btn-import-skin-json" class="btn btn-primary">校验并导入皮肤</button>
            </div>
          </div>
        </div>
      </div>
      <div class="skin-trial-controls" role="dialog" aria-modal="true" aria-labelledby="skin-trial-name">
        <strong id="skin-trial-name"></strong>
        <button type="button" id="btn-end-skin-trial" class="btn btn-ghost">取消预览</button>
        <button type="button" id="btn-keep-skin-trial" class="btn btn-primary">应用皮肤</button>
      </div>
    </div>

    <!-- Settings & GDPR Data Privacy Modal -->
    <div id="settings-modal" class="blocko-modal-backdrop" style="display: none;">
      <div class="blocko-modal">
        <div class="modal-header">
          <div style="display: flex; align-items: center; gap: 8px;">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            <h3>数据备份与隐私安全</h3>
          </div>
          <button id="btn-settings-modal-close" class="modal-close-btn" title="关闭">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <div class="modal-form">
          <div class="form-group">
            <label>日程备份与导出</label>
            <small>JSON 可在时块恢复日程，包括起止时间、提醒及重复例外。ICS 供其他日历导入日程和提醒。应用偏好留在本机。</small>
            <div style="display: flex; gap: 10px; margin-top: 4px;">
              <button type="button" id="btn-export-ics" class="btn btn-ghost" style="flex: 1;">
                导出 ICS（其他日历）
              </button>
              <button type="button" id="btn-export-json" class="btn btn-ghost" style="flex: 1;">
                导出 JSON 日程备份
              </button>
            </div>
            <label for="restore-backup-file">恢复 JSON 日程备份（按日程编号合并）</label>
            <input id="restore-backup-file" type="file" accept=".json,application/json" />
            <p id="restore-backup-status" role="status"></p>
            <button type="button" id="btn-confirm-restore" class="btn btn-primary" hidden>确认合并日程</button>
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
