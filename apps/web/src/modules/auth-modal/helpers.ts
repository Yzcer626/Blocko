export type AuthTab = 'code-login' | 'pwd-login' | 'register';

export function escapeHtml(str: string): string {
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

export function maskPhone(phone: string): string {
  if (phone.length === 11) {
    return `${phone.slice(0, 3)}****${phone.slice(7)}`;
  }
  return phone;
}

export function formatLastSyncTime(timestamp: number | null): string {
  if (!timestamp) return '未同步至云端';
  const diff = Date.now() - timestamp;
  if (diff < 60 * 1000) return '刚刚已同步';
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)}分钟前已同步`;
  const d = new Date(timestamp);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} 已同步`;
}

export function showAuthError(elementId: string, msg: string): void {
  const errorBox = document.getElementById(elementId);
  if (errorBox) {
    errorBox.textContent = msg;
    errorBox.style.display = 'block';
    errorBox.classList.remove('shake');
    void errorBox.offsetWidth; // trigger reflow
    errorBox.classList.add('shake');
  }
}

export function clearAuthError(elementId: string): void {
  const errorBox = document.getElementById(elementId);
  if (errorBox) {
    errorBox.textContent = '';
    errorBox.style.display = 'none';
  }
}

export function bindPasswordToggle(buttonId: string, inputId: string): void {
  const pwdInput = document.getElementById(inputId) as HTMLInputElement | null;
  const toggleEyeBtn = document.getElementById(buttonId);
  toggleEyeBtn?.addEventListener('click', () => {
    if (pwdInput) {
      pwdInput.type = pwdInput.type === 'password' ? 'text' : 'password';
    }
  });
}
