import { authState } from '../auth-state';
import { maskPhone, setBoxError, clearBoxError, getErrorMessage } from './helpers';

export interface DeregisterModalOptions {
  deregisterBackdrop: HTMLElement | null;
  onDeregistered: () => void;
  onAuthChanged?: (() => void) | undefined;
}

export function createDeregisterModal(options: DeregisterModalOptions) {
  const { deregisterBackdrop, onDeregistered, onAuthChanged } = options;

  let deregisterCountdownTimer: ReturnType<typeof setInterval> | null = null;
  let deregisterRemainingSeconds = 0;

  const setDeregisterError = (msg: string) => setBoxError('deregister-error-msg', msg);
  const clearDeregisterError = () => clearBoxError('deregister-error-msg');

  function closeDeregisterModal() {
    if (!deregisterBackdrop) return;
    deregisterBackdrop.style.display = 'none';
    clearDeregisterError();
    if (deregisterCountdownTimer) {
      clearInterval(deregisterCountdownTimer);
      deregisterCountdownTimer = null;
      deregisterRemainingSeconds = 0;
    }
  }

  function openDeregisterModal() {
    if (!deregisterBackdrop) return;
    deregisterBackdrop.style.display = 'flex';
    renderDeregisterModalContent();
  }

  function renderDeregisterModalContent() {
    if (!deregisterBackdrop) return;
    const state = authState.getState();
    const phone = state.user?.phone || '';
    const masked = maskPhone(phone);

    deregisterBackdrop.innerHTML = `
      <div class="blocko-modal deregister-modal-card">
        <div class="modal-header">
          <div class="deregister-header-brand">
            <div class="deregister-danger-icon">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                <line x1="12" y1="9" x2="12" y2="13"/>
                <line x1="12" y1="17" x2="12.01" y2="17"/>
              </svg>
            </div>
            <div>
              <h3 class="deregister-title">注销账号</h3>
              <p class="deregister-subtitle">永久注销账号及关联的云端日历数据</p>
            </div>
          </div>
          <button id="btn-deregister-modal-close" class="modal-close-btn" title="关闭">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <div class="deregister-warning-box">
          <div class="deregister-warning-title">⚠️ 高风险操作警示</div>
          <div class="deregister-warning-desc">
            注销后，您的账号信息与所有云端同步的日历日程将被<strong>永久销毁且无法找回</strong>。为了确保本人操作，必须<strong>同时验证账号密码与手机短信验证码</strong>。
          </div>
        </div>

        <div class="deregister-user-pill">
          <span class="user-pill-label">当前注销账号</span>
          <span class="user-pill-phone">${masked}</span>
        </div>

        <div id="deregister-error-msg" class="auth-error-box" style="display: none;"></div>

        <form id="deregister-form" class="modal-form deregister-form">
          <div class="form-group">
            <label for="deregister-password">登录密码 <span class="required">*</span></label>
            <div class="input-with-eye">
              <input type="password" id="deregister-password" class="form-input" placeholder="请输入当前账号登录密码" required autocomplete="current-password" />
              <button type="button" id="btn-toggle-deregister-pwd" class="btn-eye" title="显示/隐藏密码">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>
          </div>

          <div class="form-group">
            <label for="deregister-code">短信验证码 <span class="required">*</span></label>
            <div class="input-with-action">
              <input type="text" id="deregister-code" class="form-input" placeholder="6位短信验证码" maxlength="6" required autocomplete="one-time-code" />
              <button type="button" id="btn-send-deregister-code" class="btn btn-secondary btn-send-code">获取验证码</button>
            </div>
            <div id="deregister-debug-code-hint" class="debug-code-hint" style="display: none;"></div>
          </div>

          <div class="modal-actions" style="margin-top: 24px; display: flex; gap: 12px; justify-content: flex-end;">
            <button type="button" id="btn-deregister-cancel" class="btn btn-ghost" style="flex: 1;">取消</button>
            <button type="submit" id="btn-confirm-deregister" class="btn btn-danger" style="flex: 1.2;">确认彻底注销</button>
          </div>
        </form>
      </div>
    `;

    document.getElementById('btn-deregister-modal-close')?.addEventListener('click', closeDeregisterModal);
    document.getElementById('btn-deregister-cancel')?.addEventListener('click', closeDeregisterModal);

    const pwdInput = document.getElementById('deregister-password') as HTMLInputElement | null;
    const toggleEye = document.getElementById('btn-toggle-deregister-pwd');
    toggleEye?.addEventListener('click', () => {
      if (pwdInput) {
        pwdInput.type = pwdInput.type === 'password' ? 'text' : 'password';
      }
    });

    const sendBtn = document.getElementById('btn-send-deregister-code') as HTMLButtonElement | null;
    if (deregisterRemainingSeconds > 0 && sendBtn) {
      sendBtn.disabled = true;
      sendBtn.textContent = `${deregisterRemainingSeconds}s 后重发`;
    }

    sendBtn?.addEventListener('click', async () => {
      if (!phone) {
        setDeregisterError('无法获取当前账号手机号');
        return;
      }
      clearDeregisterError();
      sendBtn.disabled = true;
      sendBtn.textContent = '发送中...';

      try {
        const res = await authState.sendVerificationCode(phone, 'deregister');
        deregisterRemainingSeconds = 60;
        sendBtn.textContent = `${deregisterRemainingSeconds}s 后重发`;
        if (deregisterCountdownTimer) clearInterval(deregisterCountdownTimer);
        deregisterCountdownTimer = setInterval(() => {
          deregisterRemainingSeconds--;
          if (deregisterRemainingSeconds <= 0) {
            if (deregisterCountdownTimer) clearInterval(deregisterCountdownTimer);
            deregisterCountdownTimer = null;
            sendBtn.disabled = false;
            sendBtn.textContent = '获取验证码';
          } else {
            sendBtn.textContent = `${deregisterRemainingSeconds}s 后重发`;
          }
        }, 1000);

        if (res.debugCode) {
          const hint = document.getElementById('deregister-debug-code-hint');
          if (hint) {
            hint.style.display = 'block';
            hint.innerHTML = `
              <span>开发测试验证码：<strong>${res.debugCode}</strong></span>
              <a href="javascript:void(0)" id="btn-fill-deregister-code" class="debug-fill-link">一键填入</a>
            `;
            document.getElementById('btn-fill-deregister-code')?.addEventListener('click', () => {
              const codeInput = document.getElementById('deregister-code') as HTMLInputElement | null;
              if (codeInput) codeInput.value = res.debugCode!;
            });
          }
        }
      } catch (err: unknown) {
        sendBtn.disabled = false;
        sendBtn.textContent = '获取验证码';
        setDeregisterError(getErrorMessage(err, '发送验证码失败'));
      }
    });

    const form = document.getElementById('deregister-form') as HTMLFormElement | null;
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearDeregisterError();

      const pwd = (document.getElementById('deregister-password') as HTMLInputElement | null)?.value || '';
      const code = (document.getElementById('deregister-code') as HTMLInputElement | null)?.value.trim() || '';

      if (!pwd) {
        setDeregisterError('请输入当前账号的登录密码');
        return;
      }
      if (!code || code.length !== 6) {
        setDeregisterError('请输入6位有效短信验证码');
        return;
      }

      const submitBtn = document.getElementById('btn-confirm-deregister') as HTMLButtonElement | null;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = '正在注销...';
      }

      try {
        await authState.deleteAccount(pwd, code);
        closeDeregisterModal();
        onDeregistered();
        alert('账号已注销，所有云端数据已彻底销毁。本地已恢复为离线模式。');
        if (onAuthChanged) onAuthChanged();
      } catch (err: unknown) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = '确认彻底注销';
        }
        setDeregisterError(getErrorMessage(err, '注销失败，请核对密码与短信验证码'));
      }
    });
  }

  deregisterBackdrop?.addEventListener('click', (e) => {
    if (e.target === deregisterBackdrop) {
      closeDeregisterModal();
    }
  });

  return {
    openDeregisterModal,
    closeDeregisterModal,
    isDeregisterOpen: () => Boolean(deregisterBackdrop && deregisterBackdrop.style.display !== 'none')
  };
}
