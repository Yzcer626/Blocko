import { accountNotice } from '../../../../shared/api';
import { authState } from '../auth-state';
import { syncManager } from '../sync-manager';
import { containDialogFocus } from '../dialog-focus';
import { type AuthTab, bindPasswordToggle, clearAuthError, showAuthError } from './helpers';

export function createAuthModalController(modalBackdrop: HTMLElement, onAuthChanged?: () => void) {
  let currentTab: AuthTab = 'code-login';
  let countdownTimer: ReturnType<typeof setInterval> | null = null;
  let remainingSeconds = 0;
  let cachedDebugCode = '';
  containDialogFocus(modalBackdrop);

  function openModal(tab: AuthTab = 'code-login') {
    currentTab = tab;
    modalBackdrop.style.display = 'flex';
    renderModalContent();
    document.getElementById('auth-phone')?.focus();
  }

  function closeModal() {
    modalBackdrop.style.display = 'none';
    clearAuthError('auth-error-msg');
    document.getElementById('btn-open-auth-modal')?.focus();
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  function getSubmitLabel(tab: AuthTab): string {
    return tab === 'code-login' ? '快捷免密登录 / 注册' : tab === 'pwd-login' ? '立即登录' : '创建新账号';
  }

  function renderModalContent(phone = '') {
    modalBackdrop.innerHTML = `
      <div class="blocko-modal auth-modal-card" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <div class="modal-header">
          <div class="auth-header-brand">
            <img class="auth-logo-img" src="/logo.png" alt="时块" />
            <div>
              <h3 class="auth-title" id="auth-title">时块 · 云端账号</h3>
              <p class="auth-subtitle">${accountNotice()}</p>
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
              ${getSubmitLabel(currentTab)}
            </button>
          </div>

          <div class="auth-footer-tips">
            ${
              currentTab === 'code-login'
                ? '提示：未注册的手机号验证通过后将自动创建账号'
                : currentTab === 'pwd-login'
                  ? '忘记密码？建议使用验证码快捷登录'
                  : `<details class="auth-privacy"><summary>注册即代表同意《时块本地数据保护与隐私条例》</summary>
                      <p>日程保存在此浏览器。登录后，日程与账号关联，并通过云端同步到其他已登录设备。</p>
                      <p>手机号用于验证身份。你可以在「数据备份」中导出本机日程，也可以清除本机日程与配置。要删除云端账号和同步日程，请在账号菜单中选择「注销账号」。</p>
                    </details>`
            }
          </div>
        </form>
      </div>
    `;

    const phoneInput = document.getElementById('auth-phone') as HTMLInputElement | null;
    if (phoneInput) phoneInput.value = phone;

    // Bind modal event listeners
    document.getElementById('btn-auth-modal-close')?.addEventListener('click', closeModal);

    // Tab buttons
    modalBackdrop.querySelectorAll('.auth-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetTab = btn.getAttribute('data-tab') as AuthTab | null;
        if (targetTab) {
          currentTab = targetTab;
          clearAuthError('auth-error-msg');
          renderModalContent(phoneInput?.value);
          modalBackdrop.querySelector<HTMLElement>(`button[data-tab="${targetTab}"]`)?.focus();
        }
      });
    });

    // Password toggle eye
    bindPasswordToggle('btn-toggle-pwd', 'auth-password');

    // Send verification code button
    const sendBtn = document.getElementById('btn-send-code') as HTMLButtonElement | null;
    sendBtn?.addEventListener('click', async () => {
      const phoneInput = document.getElementById('auth-phone') as HTMLInputElement | null;
      const phone = phoneInput?.value.trim() || '';
      if (!phone || !/^1[3-9]\d{9}$/.test(phone)) {
        showAuthError('auth-error-msg', '请输入正确的11位手机号码');
        phoneInput?.focus();
        return;
      }

      clearAuthError('auth-error-msg');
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
            if (countdownTimer) clearInterval(countdownTimer);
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
      } catch (err: unknown) {
        sendBtn.disabled = false;
        sendBtn.textContent = '获取验证码';
        showAuthError('auth-error-msg', err instanceof Error ? err.message : '发送验证码失败');
      }
    });

    // Form submission
    const form = document.getElementById('auth-form') as HTMLFormElement | null;
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAuthError('auth-error-msg');

      const phoneInput = document.getElementById('auth-phone') as HTMLInputElement | null;
      const phone = phoneInput?.value.trim() || '';
      if (!phone || !/^1[3-9]\d{9}$/.test(phone)) {
        showAuthError('auth-error-msg', '请输入有效的11位手机号码');
        return;
      }

      const submitBtn = document.getElementById('btn-auth-submit') as HTMLButtonElement | null;
      const resetSubmitBtn = () => {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = getSubmitLabel(currentTab);
        }
      };

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = '请稍候...';
      }

      try {
        if (currentTab === 'code-login') {
          const codeInput = document.getElementById('auth-code') as HTMLInputElement | null;
          const code = codeInput?.value.trim() || '';
          if (!code || code.length !== 6) {
            showAuthError('auth-error-msg', '请输入6位数字验证码');
            resetSubmitBtn();
            return;
          }
          await authState.loginWithCode(phone, code);
        } else if (currentTab === 'pwd-login') {
          const pwdInputEl = document.getElementById('auth-password') as HTMLInputElement | null;
          const password = pwdInputEl?.value || '';
          if (!password) {
            showAuthError('auth-error-msg', '请输入密码');
            resetSubmitBtn();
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
            showAuthError('auth-error-msg', '请输入6位数字验证码');
            resetSubmitBtn();
            return;
          }
          if (!password || password.length < 6) {
            showAuthError('auth-error-msg', '密码长度至少为6位');
            resetSubmitBtn();
            return;
          }
          await authState.register(phone, code, password, nickname);
        }

        // Login success!
        closeModal();
        await syncManager.sync();
        if (onAuthChanged) onAuthChanged();
      } catch (err: unknown) {
        resetSubmitBtn();
        showAuthError('auth-error-msg', err instanceof Error ? err.message : '操作失败，请重试');
      }
    });
  }

  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) {
      closeModal();
    }
  });

  return { openModal, closeModal };
}
