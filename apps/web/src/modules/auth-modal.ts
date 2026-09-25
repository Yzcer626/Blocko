import { authState, UserProfile } from './auth-state';
import { syncManager } from './sync-manager';

export function initAuthUI(onAuthChanged?: () => void) {
  const container = document.getElementById('user-header-container');
  const modalBackdrop = document.getElementById('auth-modal');
  if (!container || !modalBackdrop) return;

  let currentTab: 'code-login' | 'pwd-login' | 'register' = 'code-login';
  let countdownTimer: any = null;
  let remainingSeconds = 0;
  let cachedDebugCode = '';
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

  // Render Header User Info / Login Button
  function renderHeaderUser() {
    const state = authState.getState();

    // 1. Unauthenticated state
    if (!state.isAuthenticated || !state.user) {
      container!.innerHTML = `
        <button id="btn-open-auth-modal" class="btn btn-ghost user-login-btn" title="登录 / 注册云端账号">
          <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
            <circle cx="12" cy="7" r="4"></circle>
          </svg>
          <span>登录 / 注册</span>
        </button>
      `;
      return;
    }

    // 2. Authenticated state
    const syncDotClass =
      state.syncStatus === 'syncing'
        ? 'sync-dot-syncing'
        : state.syncStatus === 'synced'
          ? 'sync-dot-synced'
          : state.syncStatus === 'error'
            ? 'sync-dot-error'
            : 'sync-dot-offline';

    const syncTooltip =
      state.syncStatus === 'syncing'
        ? '正在同步...'
        : state.syncStatus === 'synced'
          ? '云端数据已同步'
          : state.syncStatus === 'error'
            ? '同步遇到问题，点击重试'
            : '当前处于离线模式';

    const initial = state.user.nickname ? state.user.nickname.charAt(0).toUpperCase() : '时';

    // If popover already exists, do in-place update to preserve open/close state and avoid recreation
    const existingPopover = document.getElementById('user-dropdown-popover');
    if (existingPopover && document.getElementById('user-profile-capsule')) {
      const nicknameEl = container!.querySelector('.user-nickname-text');
      if (nicknameEl) nicknameEl.textContent = state.user.nickname;

      const badgeEls = container!.querySelectorAll('.user-sync-badge');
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

      const initialEls = container!.querySelectorAll('.dropdown-avatar, .user-avatar-circle');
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
    container!.innerHTML = `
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
          <button id="btn-logout" class="dropdown-item-btn danger-item" type="button">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
            </svg>
            <span>退出登录</span>
          </button>
        </div>
      </div>
    `;

    if (isEditingNickname || isConfirmingLogout) {
      renderDropdownActions(state);
    }
  }

  function renderDropdownActions(state: any) {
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

    actionsBox.innerHTML = `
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
      <button id="btn-logout" class="dropdown-item-btn danger-item" type="button">
        <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
        </svg>
        <span>退出登录</span>
      </button>
    `;
  }

  // Event Delegation on container: Guarantees button clicks always execute even after re-rendering!
  container.addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;

    // 1. Guest login button
    if (target.closest('#btn-open-auth-modal')) {
      e.stopPropagation();
      openModal();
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
        } catch (err: any) {
          alert(err.message || '修改昵称失败');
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
      if (onAuthChanged) onAuthChanged();
      return;
    }

    // 5.2 Confirm Logout No button
    if (target.closest('#btn-confirm-logout-no')) {
      e.stopPropagation();
      isConfirmingLogout = false;
      renderDropdownActions(authState.getState());
      return;
    }

    // Stop propagation inside popover to keep it open when clicking inside
    const popover = document.getElementById('user-dropdown-popover');
    if (popover && popover.contains(target)) {
      e.stopPropagation();
    }
  });

  // Subscribe to auth state changes
  authState.subscribe(() => {
    renderHeaderUser();
  });

  // Modal Methods
  function openModal(tab: 'code-login' | 'pwd-login' | 'register' = 'code-login') {
    currentTab = tab;
    modalBackdrop!.style.display = 'flex';
    renderModalContent();
  }

  function closeModal() {
    modalBackdrop!.style.display = 'none';
    clearError();
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  function setError(msg: string) {
    const errorBox = document.getElementById('auth-error-msg');
    if (errorBox) {
      errorBox.textContent = msg;
      errorBox.style.display = 'block';
      errorBox.classList.remove('shake');
      void errorBox.offsetWidth; // trigger reflow
      errorBox.classList.add('shake');
    }
  }

  function clearError() {
    const errorBox = document.getElementById('auth-error-msg');
    if (errorBox) {
      errorBox.textContent = '';
      errorBox.style.display = 'none';
    }
  }

  function renderModalContent() {
    modalBackdrop!.innerHTML = `
      <div class="blocko-modal auth-modal-card">
        <div class="modal-header">
          <div class="auth-header-brand">
            <img class="auth-logo-img" src="/logo.jpg" alt="时块" />
            <div>
              <h3 class="auth-title">时块 · 云端账号</h3>
              <p class="auth-subtitle">多端安全同步，漫游你的时间块</p>
            </div>
          </div>
          <button id="btn-auth-modal-close" class="modal-close-btn" title="关闭">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <div class="auth-tab-bar">
          <button class="auth-tab-btn ${currentTab === 'code-login' ? 'active' : ''}" data-tab="code-login">验证码快捷登录</button>
          <button class="auth-tab-btn ${currentTab === 'pwd-login' ? 'active' : ''}" data-tab="pwd-login">密码登录</button>
          <button class="auth-tab-btn ${currentTab === 'register' ? 'active' : ''}" data-tab="register">新用户注册</button>
        </div>

        <div id="auth-error-msg" class="auth-error-box" style="display: none;"></div>

        <form id="auth-form" class="modal-form auth-form">
          <div class="form-group">
            <label for="auth-phone">手机号码 <span class="required">*</span></label>
            <div class="input-with-prefix">
              <span class="phone-prefix">+86</span>
              <input type="tel" id="auth-phone" class="form-input" placeholder="请输入11位大陆手机号" maxlength="11" required />
            </div>
          </div>

          ${
            currentTab === 'code-login' || currentTab === 'register'
              ? `
            <div class="form-group">
              <label for="auth-code">短信验证码 <span class="required">*</span></label>
              <div class="input-with-action">
                <input type="text" id="auth-code" class="form-input" placeholder="6位验证码" maxlength="6" required />
                <button type="button" id="btn-send-code" class="btn btn-secondary btn-send-code">获取验证码</button>
              </div>
              <div id="debug-code-hint" class="debug-code-hint" style="display: none;"></div>
            </div>
          `
              : ''
          }

          ${
            currentTab === 'pwd-login' || currentTab === 'register'
              ? `
            <div class="form-group">
              <label for="auth-password">登录密码 <span class="required">*</span></label>
              <div class="input-with-eye">
                <input type="password" id="auth-password" class="form-input" placeholder="请输入密码（至少6位）" minlength="6" required />
                <button type="button" id="btn-toggle-pwd" class="btn-eye" title="显示/隐藏密码">
                  <svg class="eye-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                </button>
              </div>
            </div>
          `
              : ''
          }

          ${
            currentTab === 'register'
              ? `
            <div class="form-group">
              <label for="auth-nickname">用户昵称 (选填)</label>
              <input type="text" id="auth-nickname" class="form-input" placeholder="设置一个好听的昵称（选填）" maxlength="20" />
            </div>
          `
              : ''
          }

          <div class="auth-submit-area">
            <button type="submit" id="btn-auth-submit" class="btn btn-primary btn-block">
              ${currentTab === 'code-login' ? '快捷免密登录 / 注册' : currentTab === 'pwd-login' ? '立即登录' : '创建新账号'}
            </button>
          </div>

          <div class="auth-footer-tips">
            ${
              currentTab === 'code-login'
                ? '提示：未注册的手机号验证通过后将自动创建账号'
                : currentTab === 'pwd-login'
                  ? '忘记密码？建议使用验证码快捷登录'
                  : '注册即代表同意时块本地数据保护与隐私条例'
            }
          </div>
        </form>
      </div>
    `;

    // Bind modal event listeners
    document.getElementById('btn-auth-modal-close')?.addEventListener('click', closeModal);

    // Tab buttons
    modalBackdrop!.querySelectorAll('.auth-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetTab = btn.getAttribute('data-tab') as any;
        if (targetTab) {
          currentTab = targetTab;
          clearError();
          renderModalContent();
        }
      });
    });

    // Password toggle eye
    const pwdInput = document.getElementById('auth-password') as HTMLInputElement | null;
    const toggleEyeBtn = document.getElementById('btn-toggle-pwd');
    toggleEyeBtn?.addEventListener('click', () => {
      if (pwdInput) {
        pwdInput.type = pwdInput.type === 'password' ? 'text' : 'password';
      }
    });

    // Send verification code button
    const sendBtn = document.getElementById('btn-send-code') as HTMLButtonElement | null;
    sendBtn?.addEventListener('click', async () => {
      const phoneInput = document.getElementById('auth-phone') as HTMLInputElement | null;
      const phone = phoneInput?.value.trim() || '';
      if (!phone || !/^1[3-9]\d{9}$/.test(phone)) {
        setError('请输入正确的11位手机号码');
        phoneInput?.focus();
        return;
      }

      clearError();
      sendBtn.disabled = true;
      sendBtn.textContent = '发送中...';

      try {
        const purpose = currentTab === 'register' ? 'register' : 'login';
        const res = await authState.sendVerificationCode(phone, purpose);

        // Start countdown
        remainingSeconds = 60;
        sendBtn.textContent = `${remainingSeconds}s 后重发`;
        countdownTimer = setInterval(() => {
          remainingSeconds--;
          if (remainingSeconds <= 0) {
            clearInterval(countdownTimer);
            countdownTimer = null;
            sendBtn.disabled = false;
            sendBtn.textContent = '获取验证码';
          } else {
            sendBtn.textContent = `${remainingSeconds}s 后重发`;
          }
        }, 1000);

        // Show debug code quick filler if in dev mode
        if (res.debugCode) {
          cachedDebugCode = res.debugCode;
          const hint = document.getElementById('debug-code-hint');
          if (hint) {
            hint.style.display = 'block';
            hint.innerHTML = `
              <span>开发测试验证码：<strong>${res.debugCode}</strong></span>
              <a href="javascript:void(0)" id="btn-fill-debug-code" class="debug-fill-link">一键填入</a>
            `;
            document.getElementById('btn-fill-debug-code')?.addEventListener('click', () => {
              const codeInput = document.getElementById('auth-code') as HTMLInputElement | null;
              if (codeInput) codeInput.value = cachedDebugCode;
            });
          }
        }
      } catch (err: any) {
        sendBtn.disabled = false;
        sendBtn.textContent = '获取验证码';
        setError(err.message || '发送验证码失败');
      }
    });

    // Form submission
    const form = document.getElementById('auth-form') as HTMLFormElement | null;
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearError();

      const phoneInput = document.getElementById('auth-phone') as HTMLInputElement | null;
      const phone = phoneInput?.value.trim() || '';
      if (!phone || !/^1[3-9]\d{9}$/.test(phone)) {
        setError('请输入有效的11位手机号码');
        return;
      }

      const submitBtn = document.getElementById('btn-auth-submit') as HTMLButtonElement | null;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = '请稍候...';
      }

      try {
        if (currentTab === 'code-login') {
          const codeInput = document.getElementById('auth-code') as HTMLInputElement | null;
          const code = codeInput?.value.trim() || '';
          if (!code || code.length !== 6) {
            setError('请输入6位数字验证码');
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = '快捷免密登录 / 注册';
            }
            return;
          }
          await authState.loginWithCode(phone, code);
        } else if (currentTab === 'pwd-login') {
          const pwdInputEl = document.getElementById('auth-password') as HTMLInputElement | null;
          const password = pwdInputEl?.value || '';
          if (!password) {
            setError('请输入密码');
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = '立即登录';
            }
            return;
          }
          await authState.loginWithPassword(phone, password);
        } else if (currentTab === 'register') {
          const codeInput = document.getElementById('auth-code') as HTMLInputElement | null;
          const code = codeInput?.value.trim() || '';
          const pwdInputEl = document.getElementById('auth-password') as HTMLInputElement | null;
          const password = pwdInputEl?.value || '';
          const nickInput = document.getElementById('auth-nickname') as HTMLInputElement | null;
          const nickname = nickInput?.value.trim() || undefined;

          if (!code || code.length !== 6) {
            setError('请输入6位数字验证码');
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = '创建新账号';
            }
            return;
          }
          if (!password || password.length < 6) {
            setError('密码长度至少为6位');
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = '创建新账号';
            }
            return;
          }
          await authState.register(phone, code, password, nickname);
        }

        // Login success!
        closeModal();
        // Trigger sync
        await syncManager.sync();
        if (onAuthChanged) onAuthChanged();
      } catch (err: any) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent =
            currentTab === 'code-login' ? '快捷免密登录 / 注册' : currentTab === 'pwd-login' ? '立即登录' : '创建新账号';
        }
        setError(err.message || '操作失败，请重试');
      }
    });
  }

  // Initial check auth from token
  authState.checkAuth().then(() => {
    renderHeaderUser();
  });

  return {
    openModal,
    closeModal,
    isOpen: () => modalBackdrop!.style.display !== 'none'
  };
}

function escapeHtml(str: string): string {
  return str.replace(/[&<>'"]/g, (tag) => {
    const chars: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    };
    return chars[tag] || tag;
  });
}

function maskPhone(phone: string): string {
  if (phone.length === 11) {
    return `${phone.slice(0, 3)}****${phone.slice(7)}`;
  }
  return phone;
}

function formatLastSyncTime(timestamp: number | null): string {
  if (!timestamp) return '未同步至云端';
  const diff = Date.now() - timestamp;
  if (diff < 60 * 1000) return '刚刚已同步';
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)}分钟前已同步`;
  const d = new Date(timestamp);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} 已同步`;
}
