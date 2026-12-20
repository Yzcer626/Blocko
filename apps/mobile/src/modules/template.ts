export const MOBILE_TEMPLATE_HTML = `
    <div class="mobile-device-wrapper">
      <header class="mobile-header">
        <div class="mobile-top-bar">
          <div class="m-bar-left">
            <span id="m-period-label" class="m-month-text"></span>
          </div>
          <div class="m-bar-right">
            <button type="button" id="m-btn-course" class="m-btn" aria-label="课程排课">课程</button>
            <button id="m-btn-skin" class="m-btn m-btn-circle" title="皮肤商店与外观">
              <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
            </button>
            <div class="user-header-container" id="user-header-container"></div>
          </div>
        </div>
      </header>

      <main class="mobile-body blocko-canvas-viewport" id="blocko-canvas-viewport" data-skin-id="default-light" data-view-id="month" data-topology-type="linear_grid">
        <!-- Month View -->
        <div id="m-view-container-month" class="m-view-container active">
          <div class="m-month-matrix-wrapper" id="m-month-matrix-wrapper">
            <div class="m-weekdays">
              <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span class="we">六</span><span class="we">日</span>
            </div>
            <div class="m-month-swiper-viewport" id="m-month-swiper-viewport">
              <div class="m-month-fold-wrapper" id="m-month-fold-wrapper">
                <div class="m-month-swiper-track" id="m-month-swiper-track">
                  <div class="m-grid m-grid-prev" id="m-calendar-grid-prev"></div>
                  <div class="m-grid m-grid-curr" id="m-calendar-grid"></div>
                  <div class="m-grid m-grid-next" id="m-calendar-grid-next"></div>
                </div>
              </div>
            </div>
          </div>

          <div class="m-month-bottom-sheet-viewport" id="m-month-bottom-sheet-viewport">
            <div class="m-month-bottom-sheet" id="m-month-bottom-sheet">
              <!-- Details Card -->
              <section class="mobile-card m-detail-card">
                <div class="card-title" id="m-detail-card-title">
                  <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                  <span id="m-selected-date-heading">当日历法</span>
                </div>
                <div id="m-selected-details" class="card-desc">
                  轻触上方日期单元格查看详情。
                </div>
              </section>

              <!-- Festival & Solar Term Card (Conditionally shown, minimalist) -->
              <section class="mobile-card m-festival-card" id="m-festival-card" style="display: none;">
                <div id="m-festival-details" class="m-festival-details"></div>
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
            </div>
          </div>
        </div>

        <!-- Week View -->
        <div id="m-view-container-week" class="m-view-container">
          <div id="m-week-header" class="m-week-header"></div>
          <div class="m-week-timeline-viewport" id="m-week-timeline-viewport">
            <div id="m-week-timeline-scroll" class="m-timeline-scroll">
              <div class="m-hours-col" id="m-week-hours-col"></div>
              <div class="m-week-cols" id="m-week-columns"></div>
            </div>
          </div>
        </div>

        <!-- Day View -->
        <div id="m-view-container-day" class="m-view-container">
          <div id="m-day-header" class="m-day-header"></div>
          <div class="m-day-timeline-viewport" id="m-day-timeline-viewport">
            <div id="m-day-timeline-scroll" class="m-timeline-scroll">
              <div class="m-hours-col" id="m-day-hours-col"></div>
              <div class="m-day-col" id="m-day-column"></div>
            </div>
          </div>
        </div>

        <!-- Year View -->
        <div id="m-view-container-year" class="m-view-container">
          <div id="m-year-grid" class="m-year-grid"></div>
        </div>
      </main>

      <!-- Skin-Driven Global Preview Host conforming to SKIN_PROTOCOL_SPEC v4.7 -->
      <div id="blocko-global-preview-host" class="blocko-global-preview-host" aria-live="polite" data-preview-active="false" data-preview-state="closed"></div>

      <!-- Bottom-Left Floating View Selector FAB (Morphs from circle into segmented selector box) -->
      <div class="m-view-fab-container is-collapsed" id="m-view-fab-container">
        <!-- Collapsed Circular Trigger Button (No Arrow) -->
        <button class="m-view-fab-trigger" id="m-view-fab-trigger" title="切换视图" aria-label="切换视图">
          <span class="m-fab-current-badge" id="m-fab-current-view">月</span>
        </button>

        <!-- Expanded Selection Box (Segmented Options: 日, 周, 月, 年) -->
        <div class="m-view-selector-box" id="m-view-selector-box">
          <button class="m-view-tab" data-view="day" id="m-tab-day">日</button>
          <button class="m-view-tab" data-view="week" id="m-tab-week">周</button>
          <button class="m-view-tab active" data-view="month" id="m-tab-month">月</button>
          <button class="m-view-tab" data-view="year" id="m-tab-year">年</button>
        </div>
      </div>

      <!-- Bottom-Right Floating Action Cluster (Today & Add Event) -->
      <div class="m-fab-right-cluster" id="m-fab-right-cluster">
        <button id="m-btn-today" class="m-fab-today" title="回到今日" style="display: none;">
          <span>今</span>
        </button>
        <button id="m-btn-add" class="m-fab-add" title="新建日程">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </button>
      </div>

      <!-- Dedicated Event Creation/Edit Page (创建/编辑日程专用页) -->
      <div id="m-event-modal" class="m-event-page" style="display: none;">
        <!-- Top Navigation Bar -->
        <header class="m-event-page-nav">
          <button type="button" id="m-btn-cancel" class="m-page-nav-btn m-nav-cancel" aria-label="取消">取消</button>
          <h2 id="m-modal-title" class="m-page-nav-title">新建日程</h2>
          <button type="submit" form="m-event-form" id="m-btn-save" class="m-page-nav-btn m-nav-save" aria-label="保存">完成</button>
          <button type="button" id="m-btn-modal-close" style="display: none;" title="关闭"></button>
        </header>

        <!-- Scrollable Page Content Body -->
        <main class="m-event-page-body">
          <form id="m-event-form" class="m-event-editor-form">
            <!-- 1. Hero Title Card & Smart Presets -->
            <section class="m-editor-card m-title-card">
              <div class="m-title-input-wrapper">
                <input
                  type="text"
                  id="m-input-title"
                  class="m-page-title-input"
                  placeholder="添加日程标题..."
                  maxlength="100"
                  required
                  autocomplete="off"
                />
                <button type="button" id="m-btn-title-clear" class="m-input-clear-btn" style="display: none;" title="清空标题">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 2C6.47 2 2 6.47 2 12s4.47 10 10 10 10-4.47 10-10S17.53 2 12 2zm5 13.59L15.59 17 12 13.41 8.41 17 7 15.59 10.59 12 7 8.41 8.41 7 12 10.59 15.59 7 17 8.41 13.41 12 17 15.59z"/></svg>
                </button>
              </div>

              <!-- Quick Presets (No emojis) -->
              <div class="m-preset-bar">
                <span class="m-preset-label">快捷预设</span>
                <div class="m-preset-scroll" id="m-preset-chips">
                  <button type="button" class="m-preset-chip" data-title="例会" data-cat="work">例会</button>
                  <button type="button" class="m-preset-chip" data-title="健身" data-cat="health">健身</button>
                  <button type="button" class="m-preset-chip" data-title="聚餐" data-cat="life">聚餐</button>
                  <button type="button" class="m-preset-chip" data-title="学习" data-cat="study">学习</button>
                  <button type="button" class="m-preset-chip" data-title="体检" data-cat="health">体检</button>
                  <button type="button" class="m-preset-chip" data-title="出差" data-cat="life">出差</button>
                  <button type="button" class="m-preset-chip" data-title="复盘" data-cat="work">复盘</button>
                </div>
              </div>
            </section>

            <!-- 2. Time & Date Planning Card -->
            <section class="m-editor-card m-time-card">
              <!-- All-Day Toggle -->
              <div class="m-form-cell m-cell-allday">
                <div class="m-cell-left">
                  <svg class="m-cell-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                  <span class="m-cell-title">全天日程</span>
                </div>
                <label class="m-switch">
                  <input type="checkbox" id="m-input-all-day" />
                  <span class="m-switch-track"><span class="m-switch-thumb"></span></span>
                </label>
              </div>

              <div class="m-cell-divider"></div>

              <!-- Start Time Row -->
              <div class="m-form-cell m-cell-time-row" id="m-row-start-time">
                <div class="m-cell-left">
                  <span class="m-time-dot m-dot-start"></span>
                  <span class="m-cell-title">开始</span>
                </div>
                <div class="m-time-picker-group">
                  <input type="date" id="m-input-start-date" class="m-chip-date" required />
                  <div id="m-group-start-time" class="m-time-subgroup">
                    <input type="time" id="m-input-start-time" class="m-chip-time" value="09:00" required />
                  </div>
                </div>
              </div>

              <div class="m-cell-divider"></div>

              <!-- End Time Row -->
              <div class="m-form-cell m-cell-time-row" id="m-row-end-time">
                <div class="m-cell-left">
                  <span class="m-time-dot m-dot-end"></span>
                  <span class="m-cell-title">结束</span>
                </div>
                <div class="m-time-picker-group">
                  <input type="date" id="m-input-end-date" class="m-chip-date" required />
                  <div id="m-group-end-time" class="m-time-subgroup">
                    <input type="time" id="m-input-end-time" class="m-chip-time" value="10:00" required />
                  </div>
                </div>
              </div>

              <!-- Quick Duration Adjustment Bar (加减15分和一个小时四个选项) -->
              <div class="m-duration-bar" id="m-duration-bar">
                <span class="m-duration-hint" id="m-duration-label">时长：<br><span class="m-duration-val">1小时00分钟</span></span>
                <div class="m-duration-pills">
                  <button type="button" class="m-dur-btn" data-delta="-15">-15分</button>
                  <button type="button" class="m-dur-btn" data-delta="15">+15分</button>
                  <button type="button" class="m-dur-btn" data-delta="-60">-1小时</button>
                  <button type="button" class="m-dur-btn" data-delta="60">+1小时</button>
                </div>
              </div>
            </section>

            <!-- 3. Category Selection Card (4 categories, no emojis) -->
            <section class="m-editor-card m-category-card">
              <div class="m-card-heading">
                <svg class="m-cell-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
                <span>日程分类</span>
              </div>
              <div class="m-category-grid" id="m-category-selector">
                <button type="button" class="m-cat-chip is-selected" data-cat="work">
                  <span class="m-cat-dot dot-work"></span>
                  <span class="m-cat-name">工作</span>
                </button>
                <button type="button" class="m-cat-chip" data-cat="life">
                  <span class="m-cat-dot dot-life"></span>
                  <span class="m-cat-name">生活</span>
                </button>
                <button type="button" class="m-cat-chip" data-cat="health">
                  <span class="m-cat-dot dot-health"></span>
                  <span class="m-cat-name">健康</span>
                </button>
                <button type="button" class="m-cat-chip" data-cat="study">
                  <span class="m-cat-dot dot-study"></span>
                  <span class="m-cat-name">学习</span>
                </button>
              </div>
              <!-- Hidden input for category value -->
              <input type="hidden" id="m-input-category" value="work" />
            </section>

            <!-- 4. Reminder & Recurrence Card (Custom Select Triggers) -->
            <section class="m-editor-card m-settings-card">
              <!-- Reminder -->
              <div class="m-form-cell">
                <div class="m-cell-left">
                  <svg class="m-cell-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                  <span class="m-cell-title">事件提醒</span>
                </div>
                <div class="m-custom-select" id="m-wrap-reminder">
                  <button type="button" class="m-custom-select-trigger" id="m-btn-reminder-trigger">
                    <span class="m-custom-select-val" id="m-label-reminder">提前 15 分钟</span>
                    <svg class="m-custom-select-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>
                  <input type="hidden" id="m-input-reminder" value="15" />
                </div>
              </div>

              <div class="m-cell-divider"></div>

              <!-- Recurrence -->
              <div class="m-form-cell">
                <div class="m-cell-left">
                  <svg class="m-cell-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
                  <span class="m-cell-title">重复规则</span>
                </div>
                <div class="m-custom-select" id="m-wrap-rrule">
                  <button type="button" class="m-custom-select-trigger" id="m-btn-rrule-trigger">
                    <span class="m-custom-select-val" id="m-label-rrule">不重复</span>
                    <svg class="m-custom-select-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>
                  <input type="hidden" id="m-input-rrule" value="" />
                </div>
              </div>
            </section>

            <!-- 5. Notes & Details Card -->
            <section class="m-editor-card m-notes-card">
              <div class="m-card-heading">
                <svg class="m-cell-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
                <span>备注说明</span>
                <span class="m-char-counter" id="m-notes-counter">0 / 2000</span>
              </div>
              <textarea
                id="m-input-notes"
                class="m-page-textarea"
                rows="3"
                placeholder="添加会议议程、地点、链接或详细说明..."
                maxlength="2000"
              ></textarea>
            </section>

            <div id="m-event-conflict-banner" class="m-event-conflict-banner" role="alert" style="display: none;"></div>

            <!-- 6. Delete Action (shown in edit mode) -->
            <div class="m-editor-danger-zone">
              <button type="button" id="m-btn-delete" class="m-page-btn-delete" style="display: none;">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                <span>删除此日程</span>
              </button>
            </div>
          </form>
        </main>

        <!-- Custom Bottom-Sheet Picker for Select Options -->
        <div id="m-custom-picker-sheet" class="m-picker-backdrop" style="display: none;">
          <div class="m-picker-sheet">
            <div class="m-picker-sheet-header">
              <span class="m-picker-sheet-title" id="m-picker-sheet-title">请选择</span>
              <button type="button" class="m-picker-sheet-close" id="m-picker-sheet-close">完成</button>
            </div>
            <div class="m-picker-sheet-options" id="m-picker-sheet-options"></div>
          </div>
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
          <div class="m-skin-body">
            <div id="m-skin-store-error" class="skin-store-error" role="alert" style="display: none;"></div>
            <div id="m-skin-notice" class="m-skin-notice" style="display: none;"></div>
            <div id="m-skin-list" class="m-skin-list"></div>
            <div class="skin-import-section">
              <div class="skin-import-header">
                <strong>导入自定义皮肤 (沙箱校验)</strong>
                <label class="m-btn skin-import-file-label">
                  选择 JSON
                  <input type="file" id="m-skin-import-file" accept=".json,application/json" style="display: none;" />
                </label>
              </div>
              <textarea id="m-skin-import-json" class="m-textarea skin-import-textarea" rows="3" placeholder="粘贴 manifest.json 或皮肤 JSON"></textarea>
              <button type="button" id="m-btn-import-skin-json" class="m-btn m-btn-primary" style="width: 100%; margin-top: 6px;">校验并导入皮肤</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Settings & Diagnostics Modal -->
      <div id="settings-modal" class="blocko-modal-backdrop" style="display: none;">
        <div class="blocko-modal m-settings-diag-modal">
          <div class="modal-header">
            <div style="display: flex; align-items: center; gap: 8px;">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
              <h3>系统设置与提醒诊断</h3>
            </div>
            <button id="btn-settings-modal-close" class="modal-close-btn" title="关闭">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div class="modal-form">
            <!-- 1. 提醒防漏检 / 权限诊断模块 -->
            <div class="m-diag-section">
              <div class="m-diag-header">
                <div style="display: flex; align-items: center; gap: 6px;">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                  <span class="m-diag-title">提醒防漏检 / 权限诊断</span>
                </div>
                <span id="m-diag-device-badge" class="m-diag-badge">检测中...</span>
              </div>
              <p class="m-diag-intro">
                提醒由手机系统调度，不需要保持应用打开。若系统强行停止应用、限制后台运行或禁止自启动，提醒可能延迟或漏发。强行停止后请重新打开时块。
              </p>

              <!-- Diagnostic Item 1: 系统通知权限 -->
              <div class="m-diag-card">
                <div class="m-diag-card-top">
                  <div class="m-diag-card-label">
                    <span class="m-diag-status-dot" id="dot-perm-notify"></span>
                    <span class="m-diag-item-name">系统通知权限</span>
                  </div>
                  <span class="m-diag-status-text" id="status-perm-notify">检测中</span>
                </div>
                <div class="m-diag-card-desc">请同时开启应用通知和「日程提醒通知」类别，声音和锁屏显示受系统设置影响。</div>
                <div class="m-diag-card-act">
                  <button type="button" id="btn-fix-perm-notify" class="m-diag-btn">去开启通知</button>
                </div>
              </div>

              <div class="m-diag-card" id="card-perm-exact" hidden>
                <div class="m-diag-card-top">
                  <div class="m-diag-card-label">
                    <span class="m-diag-status-dot" id="dot-perm-exact"></span>
                    <span class="m-diag-item-name">精确提醒</span>
                  </div>
                  <span class="m-diag-status-text" id="status-perm-exact">检测中</span>
                </div>
                <div class="m-diag-card-desc">未允许「闹钟和提醒」时仍会安排提醒，但系统可能延迟送达。</div>
                <div class="m-diag-card-act">
                  <button type="button" id="btn-fix-perm-exact" class="m-diag-btn">去开启精确提醒</button>
                </div>
              </div>

              <!-- Diagnostic Item 2: 原生电池优化白名单 -->
              <div class="m-diag-card">
                <div class="m-diag-card-top">
                  <div class="m-diag-card-label">
                    <span class="m-diag-status-dot" id="dot-perm-battery"></span>
                    <span class="m-diag-item-name">后台电池策略</span>
                  </div>
                  <span class="m-diag-status-text" id="status-perm-battery">检测中</span>
                </div>
                <div class="m-diag-card-desc">如锁屏或重启后收不到提醒，请检查是否限制了时块的后台活动。</div>
                <div class="m-diag-card-act">
                  <button type="button" id="btn-fix-perm-battery" class="m-diag-btn">查看电池设置</button>
                </div>
              </div>

              <!-- Diagnostic Item 3: 厂商专属自启动管理 -->
              <div class="m-diag-card">
                <div class="m-diag-card-top">
                  <div class="m-diag-card-label">
                    <span class="m-diag-status-dot" id="dot-perm-autostart"></span>
                    <span class="m-diag-item-name">厂商自启动与后台活动</span>
                  </div>
                  <span class="m-diag-status-text" id="status-perm-autostart">需确认</span>
                </div>
                <div class="m-diag-card-desc" id="desc-perm-autostart">
                  请检查系统是否允许时块在重启后接收提醒。
                </div>
                <div class="m-diag-card-act">
                  <button type="button" id="btn-fix-perm-autostart" class="m-diag-btn m-diag-btn-primary">前往自启动管理</button>
                </div>
              </div>

              <!-- Diagnostic Item 4: 本地硬件 RTC 状态与自愈 -->
              <div class="m-diag-card">
                <div class="m-diag-card-top">
                  <div class="m-diag-card-label">
                    <span class="m-diag-status-dot ok" id="dot-perm-rtc"></span>
                    <span class="m-diag-item-name">本机提醒队列</span>
                  </div>
                  <span class="m-diag-status-text" id="status-perm-rtc">检测中</span>
                </div>
                <div class="m-diag-card-desc">
                  重启后自动恢复，首次解锁前仅显示通用提示。恢复时可补发最近 1 小时内的未送达提醒。重复日程每档预排最多 60 次，请定期打开应用续排。
                </div>
                <div class="m-diag-card-act">
                  <button type="button" id="btn-resync-alarms" class="m-diag-btn">重新校准所有提醒</button>
                </div>
              </div>
            </div>

            <div style="border-top: 1px solid var(--card-border, rgba(0,0,0,0.06)); margin: 4px 0;"></div>


            <div class="form-group">
              <label>日程备份与导出</label>
              <small>JSON 可在时块 Web 或 Windows 端恢复日程，包括起止时间、提醒及重复例外。ICS 供其他日历导入日程和提醒。应用偏好留在本机。</small>
              <div style="display: flex; gap: 10px; margin-top: 4px;">
                <button type="button" id="btn-export-ics" class="btn btn-ghost" style="flex: 1;">
                  导出 ICS（其他日历）
                </button>
                <button type="button" id="btn-export-json" class="btn btn-ghost" style="flex: 1;">
                  导出 JSON 日程备份
                </button>
              </div>
            </div>

            <div class="form-group" style="margin-top: 10px;">
              <label style="color: var(--holiday-work, #ef4444);">重置与清除本地数据</label>
              <p style="font-size: 12px; color: var(--text-sub); line-height: 1.4; margin-top: 2px;">
                执行后将清空本地存储的所有日程与缓存数据，恢复至出厂初始状态。此操作不可逆。
              </p>
              <button type="button" id="btn-wipe-data" class="btn btn-danger" style="margin-top: 6px;">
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
