import { appendSyncConflictPanels } from '@blocko/ui';
import { authState, type AuthState } from '../auth-state';
import { syncManager } from '../sync-manager';
import { escapeHtml, formatLastSyncTime, maskPhone } from './helpers';

export interface UserMenuCallbacks {
  onOpenSettings: () => void;
  onOpenAuthModal: () => void;
  onOpenDeregisterModal: () => void;
  onAuthChanged?: (() => void) | undefined;
}

const DROPDOWN_ACTION_ITEMS_HTML = `
  <button id="btn-manual-sync" class="dropdown-item-btn" type="button">
    <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/>
    </svg>
    <span>立即同步</span>
  </button>
  <button id="btn-edit-profile" class="dropdown-item-btn" type="button">
    <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
    </svg>
    <span>修改昵称</span>
  </button>
  <button id="btn-user-settings" class="dropdown-item-btn" type="button">
    <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
    <span>数据备份与隐私安全</span>
  </button>
  <button id="btn-logout" class="dropdown-item-btn" type="button">
    <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
    </svg>
    <span>退出登录</span>
  </button>
  <div class="dropdown-divider"></div>
  <button id="btn-open-deregister" class="dropdown-item-btn danger-item" type="button">
    <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
    </svg>
    <span>注销账号</span>
  </button>
`;

export function createUserMenuController(container: HTMLElement, callbacks: UserMenuCallbacks) {
  let isEditingNickname = false;
  let isConfirmingLogout = false;

  // Single global click listener to close popover when clicking outside
  document.addEventListener('click', (e) => {
    const popover = document.getElementById('user-dropdown-popover');
    const capsule = document.getElementById('user-profile-capsule');
    if (!popover || popover.style.display === 'none') return;

    const target = e.target as Node;
    if (!capsule?.contains(target) && !popover.contains(target)) {
      popover.style.display = 'none';
      isEditingNickname = false;
      isConfirmingLogout = false;
      renderHeaderUser();
    }
  });

  function renderDropdownActions(state: AuthState) {
    const actionsBox = document.getElementById('dropdown-actions-container');
    if (!actionsBox) return;

    if (isEditingNickname) {
      actionsBox.innerHTML = `
        <div class="dropdown-edit-row">
          <input type="text" id="input-edit-nickname" class="form-input dropdown-edit-input" value="${escapeHtml(state.user?.nickname || '')}" maxlength="20" placeholder="新昵称" autofocus />
          <div class="dropdown-edit-buttons">
            <button type="button" id="btn-save-nickname" class="btn btn-primary dropdown-edit-btn">保存</button>
            <button type="button" id="btn-cancel-nickname" class="btn btn-ghost dropdown-edit-btn">取消</button>
          </div>
        </div>
      `;
      const input = document.getElementById('input-edit-nickname') as HTMLInputElement | null;
      input?.focus();
      return;
    }

    if (isConfirmingLogout) {
      actionsBox.innerHTML = `
        <div class="dropdown-logout-confirm">
          <div class="logout-confirm-title">确定要退出当前账号吗？</div>
          <div class="logout-confirm-sub">离线日历数据将安全保存在本地</div>
          <div class="logout-confirm-buttons">
            <button type="button" id="btn-confirm-logout-yes" class="btn btn-danger dropdown-confirm-btn">确定退出</button>
            <button type="button" id="btn-confirm-logout-no" class="btn btn-ghost dropdown-confirm-btn">取消</button>
          </div>
        </div>
      `;
      return;
    }

    actionsBox.innerHTML = DROPDOWN_ACTION_ITEMS_HTML;
    appendSyncConflictPanels(actionsBox, syncManager.getConflicts(), resolution => {
      void syncManager.sync(resolution);
    });
  }

  function renderHeaderUser() {
    const state = authState.getState();

    // 1. Unauthenticated state
    if (!state.isAuthenticated || !state.user) {
      container.innerHTML = `
        <div class="user-guest-wrap" id="user-guest-wrap">
          <button id="btn-open-auth-modal" class="btn btn-ghost user-login-btn" title="登录 / 注册云端账号">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
              <circle cx="12" cy="7" r="4"></circle>
            </svg>
            <span>登录 / 注册</span>
          </button>
          <button id="btn-user-settings-guest" class="btn btn-ghost user-backup-btn" title="数据备份与隐私安全">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            <span>数据备份</span>
          </button>
        </div>
      `;
      return;
    }

    // 2. Authenticated state
    const syncDotClass =
      state.syncStatus === 'syncing'
        ? 'sync-dot-syncing'
        : state.syncStatus === 'synced'
          ? 'sync-dot-synced'
          : state.syncStatus === 'error' || state.syncStatus === 'conflict'
            ? 'sync-dot-error'
            : 'sync-dot-offline';

    const syncTooltip =
      state.syncStatus === 'syncing'
        ? '正在同步...'
        : state.syncStatus === 'synced'
          ? '云端数据已同步'
          : state.syncStatus === 'conflict' ? '有同步冲突，请选择版本'
          : state.syncStatus === 'error'
            ? '同步遇到问题，点击重试'
            : '当前处于离线模式';

    const initial = state.user.nickname ? state.user.nickname.charAt(0).toUpperCase() : '时';

    // If popover already exists, do in-place update to preserve open/close state and avoid recreation
    const existingPopover = document.getElementById('user-dropdown-popover');
    if (existingPopover && document.getElementById('user-profile-capsule')) {
      const nicknameEl = container.querySelector('.user-nickname-text');
      if (nicknameEl) nicknameEl.textContent = state.user.nickname;

      const badgeEls = container.querySelectorAll('.user-sync-badge');
      badgeEls.forEach((b) => {
        b.className = `user-sync-badge ${syncDotClass}`;
        b.setAttribute('title', syncTooltip);
      });

      const syncBadgeEl = document.getElementById('dropdown-sync-badge');
      if (syncBadgeEl) {
        syncBadgeEl.className = `sync-status-badge ${syncDotClass}`;
        syncBadgeEl.textContent = syncTooltip;
      }

      const syncTimeEl = document.getElementById('sync-last-time');
      if (syncTimeEl) {
        syncTimeEl.textContent = formatLastSyncTime(state.lastSyncedAt);
      }

      const initialEls = container.querySelectorAll('.dropdown-avatar, .user-avatar-circle');
      initialEls.forEach((el) => {
        if (el.firstChild && el.firstChild.nodeType === Node.TEXT_NODE) {
          el.firstChild.textContent = initial;
        }
      });

      const nameEl = document.getElementById('dropdown-nickname');
      if (nameEl) nameEl.textContent = state.user.nickname;

      // Update actions panel if edit or logout confirm is active
      renderDropdownActions(state);
      return;
    }

    // Initial render of authenticated DOM structure
    container.innerHTML = `
      <div class="user-profile-capsule" id="user-profile-capsule" tabindex="0">
        <div class="user-avatar-circle" title="${escapeHtml(state.user.nickname)}">
          ${initial}
          <span class="user-sync-badge ${syncDotClass}" title="${syncTooltip}"></span>
        </div>
        <span class="user-nickname-text">${escapeHtml(state.user.nickname)}</span>
        <svg class="dropdown-arrow-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M6 9l6 6 6-6"/>
        </svg>
      </div>

      <!-- User Dropdown Popover -->
      <div class="user-dropdown-popover" id="user-dropdown-popover" style="display: none;">
        <div class="dropdown-header">
          <div class="dropdown-avatar">${initial}</div>
          <div class="dropdown-user-meta" id="dropdown-user-meta">
            <div class="dropdown-name" id="dropdown-nickname">${escapeHtml(state.user.nickname)}</div>
            <div class="dropdown-phone">${maskPhone(state.user.phone)}</div>
          </div>
        </div>
        <div class="dropdown-sync-panel">
          <div class="sync-status-row">
            <span class="sync-indicator-label">云端同步</span>
            <span class="sync-status-badge ${syncDotClass}" id="dropdown-sync-badge">${syncTooltip}</span>
          </div>
          <div class="sync-time-hint" id="sync-last-time">
            ${formatLastSyncTime(state.lastSyncedAt)}
          </div>
        </div>
        <div class="dropdown-actions" id="dropdown-actions-container">
          ${DROPDOWN_ACTION_ITEMS_HTML}
        </div>
      </div>
    `;

    if (isEditingNickname || isConfirmingLogout) {
      renderDropdownActions(state);
    }
  }

  // Event Delegation on container: Guarantees button clicks always execute even after re-rendering!
  container.addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;

    // 1. Guest login button
    if (target.closest('#btn-open-auth-modal')) {
      e.stopPropagation();
      callbacks.onOpenAuthModal();
      return;
    }

    // 1.1 Guest settings / backup button
    if (target.closest('#btn-user-settings-guest')) {
      e.stopPropagation();
      callbacks.onOpenSettings();
      return;
    }

    // 2. User Capsule toggle
    if (target.closest('#user-profile-capsule')) {
      e.stopPropagation();
      const popover = document.getElementById('user-dropdown-popover');
      if (popover) {
        const isHidden = popover.style.display === 'none';
        popover.style.display = isHidden ? 'block' : 'none';
        if (isHidden) {
          isEditingNickname = false;
          isConfirmingLogout = false;
          renderDropdownActions(authState.getState());
        }
      }
      return;
    }

    // 3. Manual Sync button
    if (target.closest('#btn-manual-sync')) {
      e.stopPropagation();
      const btn = document.getElementById('btn-manual-sync');
      btn?.classList.add('syncing');
      await syncManager.sync();
      btn?.classList.remove('syncing');
      return;
    }

    // 4. Edit profile button
    if (target.closest('#btn-edit-profile')) {
      e.stopPropagation();
      isEditingNickname = true;
      renderDropdownActions(authState.getState());
      return;
    }

    // 4.1 Save Nickname button
    if (target.closest('#btn-save-nickname')) {
      e.stopPropagation();
      const input = document.getElementById('input-edit-nickname') as HTMLInputElement | null;
      const newName = input?.value.trim();
      if (newName) {
        try {
          await authState.updateProfile(newName);
        } catch (err: unknown) {
          alert(err instanceof Error ? err.message : '修改昵称失败');
        }
      }
      isEditingNickname = false;
      renderHeaderUser();
      return;
    }

    // 4.2 Cancel Nickname button
    if (target.closest('#btn-cancel-nickname')) {
      e.stopPropagation();
      isEditingNickname = false;
      renderDropdownActions(authState.getState());
      return;
    }

    // 4.3 User settings / backup button (logged in)
    if (target.closest('#btn-user-settings')) {
      e.stopPropagation();
      const popover = document.getElementById('user-dropdown-popover');
      if (popover) popover.style.display = 'none';
      callbacks.onOpenSettings();
      return;
    }

    // 5. Logout button
    if (target.closest('#btn-logout')) {
      e.stopPropagation();
      isConfirmingLogout = true;
      renderDropdownActions(authState.getState());
      return;
    }

    // 5.1 Confirm Logout Yes button
    if (target.closest('#btn-confirm-logout-yes')) {
      e.stopPropagation();
      authState.logout();
      isConfirmingLogout = false;
      isEditingNickname = false;
      renderHeaderUser();
      if (callbacks.onAuthChanged) callbacks.onAuthChanged();
      return;
    }

    // 5.2 Confirm Logout No button
    if (target.closest('#btn-confirm-logout-no')) {
      e.stopPropagation();
      isConfirmingLogout = false;
      renderDropdownActions(authState.getState());
      return;
    }

    // 6. Open Deregister Account Modal
    if (target.closest('#btn-open-deregister')) {
      e.stopPropagation();
      const popover = document.getElementById('user-dropdown-popover');
      if (popover) popover.style.display = 'none';
      callbacks.onOpenDeregisterModal();
      return;
    }

    // Stop propagation inside popover to keep it open when clicking inside
    const popover = document.getElementById('user-dropdown-popover');
    if (popover && popover.contains(target)) {
      e.stopPropagation();
    }
  });

  return { renderHeaderUser };
}
