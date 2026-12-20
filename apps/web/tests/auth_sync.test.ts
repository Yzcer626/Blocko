import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { authState } from '../src/modules/auth-state';
import { initAuthUI } from '../src/modules/auth-modal';

// 1. Mock LocalStorage
class MockLocalStorage {
  private store: Map<string, string> = new Map();
  getItem(key: string) { return this.store.get(key) ?? null; }
  setItem(key: string, val: string) { this.store.set(key, String(val)); }
  removeItem(key: string) { this.store.delete(key); }
  clear() { this.store.clear(); }
}

// 2. Mock DOM Element
class MockElement {
  tagName: string;
  id: string = '';
  className: string = '';
  textContent: string = '';
  disabled: boolean = false;
  value: string = '';
  type: string = '';
  style: any = { display: '' };
  attributes: Record<string, string> = {};
  children: MockElement[] = [];
  parentNode: MockElement | null = null;
  listeners: Record<string, Array<(e?: any) => void>> = {};

  constructor(tagName = 'DIV') {
    this.tagName = tagName.toUpperCase();
  }

  get innerHTML(): string {
    return this.textContent;
  }

  set innerHTML(html: string) {
    this.textContent = html;
    this.children = [];
    // Extract IDs from HTML to create mock child elements
    const idMatches = html.match(/id="([^"]+)"/g);
    if (idMatches) {
      for (const m of idMatches) {
        const idVal = m.match(/id="([^"]+)"/)?.[1];
        if (idVal) {
          const child = new MockElement('div');
          child.id = idVal;
          this.appendChild(child);
        }
      }
    }
    // Extract data-tab
    const tabMatches = html.match(/data-tab="([^"]+)"/g);
    if (tabMatches) {
      for (const m of tabMatches) {
        const tabVal = m.match(/data-tab="([^"]+)"/)?.[1];
        if (tabVal) {
          const btn = new MockElement('button');
          btn.setAttribute('data-tab', tabVal);
          btn.className = 'auth-tab-btn';
          this.appendChild(btn);
        }
      }
    }
  }

  appendChild(child: MockElement) {
    child.parentNode = this;
    this.children.push(child);
  }

  setAttribute(k: string, v: string) {
    this.attributes[k] = v;
    if (k === 'id') this.id = v;
    if (k === 'class') this.className = v;
  }

  getAttribute(k: string): string | null {
    return this.attributes[k] ?? null;
  }

  addEventListener(type: string, handler: (e?: any) => void) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(handler);
  }

  focus() {
    (document as unknown as { activeElement: MockElement }).activeElement = this;
  }

  click() {
    if (this.listeners['click']) {
      for (const fn of this.listeners['click']) {
        fn({ target: this, stopPropagation: () => {} });
      }
    }
  }

  contains(node: any): boolean {
    let curr = node;
    while (curr) {
      if (curr === this) return true;
      curr = curr.parentNode;
    }
    return false;
  }

  querySelector(selector: string): MockElement | null {
    const search = (node: MockElement): MockElement | null => {
      for (const child of node.children) {
        if (selector.startsWith('#') && child.id === selector.slice(1)) return child;
        if (selector.startsWith('.') && child.classList.contains(selector.slice(1))) return child;
        if (selector.startsWith('button[data-tab="') && child.getAttribute('data-tab') === selector.match(/data-tab="([^"]+)"/)?.[1]) return child;
        const res = search(child);
        if (res) return res;
      }
      return null;
    };
    return search(this);
  }

  querySelectorAll(selector: string): MockElement[] {
    const list: MockElement[] = [];
    const search = (node: MockElement) => {
      for (const child of node.children) {
        if (selector.startsWith('.') && child.classList.contains(selector.slice(1))) {
          list.push(child);
        }
        search(child);
      }
    };
    search(this);
    return list;
  }

  classList = {
    add: (...cls: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      cls.forEach(c => set.add(c));
      this.className = Array.from(set).join(' ');
    },
    remove: (...cls: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      cls.forEach(c => set.delete(c));
      this.className = Array.from(set).join(' ');
    },
    contains: (cls: string) => this.className.split(/\s+/).includes(cls)
  };
}

describe('Web Auth & Cloud Sync Suite', () => {
  let mockFetch: any;
  let mockStorage: MockLocalStorage;
  let rootElement: MockElement;
  let userContainer: MockElement;
  let authModal: MockElement;
  let deregisterModal: MockElement;

  beforeEach(() => {
    mockStorage = new MockLocalStorage();
    (global as any).localStorage = mockStorage;

    userContainer = new MockElement('DIV');
    userContainer.id = 'user-header-container';

    authModal = new MockElement('DIV');
    authModal.id = 'auth-modal';
    authModal.style.display = 'none';

    deregisterModal = new MockElement('DIV');
    deregisterModal.id = 'deregister-modal';
    deregisterModal.style.display = 'none';

    rootElement = new MockElement('DIV');
    rootElement.appendChild(userContainer);
    rootElement.appendChild(authModal);
    rootElement.appendChild(deregisterModal);

    (global as any).document = {
      getElementById: (id: string) => {
        if (id === 'user-header-container') return userContainer;
        if (id === 'auth-modal') return authModal;
        if (id === 'deregister-modal') return deregisterModal;
        return rootElement.querySelector('#' + id);
      },
      addEventListener: vi.fn()
    };

    (global as any).window = {
      addEventListener: vi.fn(),
      confirm: vi.fn(() => true),
      prompt: vi.fn(() => '新昵称')
    };

    authState.logout();

    mockFetch = vi.fn();
    global.fetch = mockFetch;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('AuthState Manager', () => {
    it('initializes with unauthenticated guest state', () => {
      const state = authState.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(state.token).toBeNull();
      expect(state.user).toBeNull();
      expect(state.syncStatus).toBe('idle');
    });

    it('handles verification code sending via API', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          message: '验证码已发送',
          debugCode: '123456'
        })
      });

      const res = await authState.sendVerificationCode('13800138000', 'login');
      expect(res.success).toBe(true);
      expect(res.debugCode).toBe('123456');

      expect(mockFetch).toHaveBeenCalledWith(
        '/api/auth/send-code',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ phone: '13800138000', purpose: 'login' })
        })
      );
    });

    it('saves user and token upon successful code login and notifies subscribers', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          token: 'mock-jwt-token-xyz',
          isNewUser: false,
          user: {
            id: 'u-100',
            phone: '13911112222',
            nickname: '测试时友',
            avatar: null,
            createdAt: 1774000000000
          }
        })
      });

      const listener = vi.fn();
      const unsubscribe = authState.subscribe(listener);

      await authState.loginWithCode('13911112222', '123456');

      const state = authState.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.token).toBe('mock-jwt-token-xyz');
      expect(state.user?.phone).toBe('13911112222');
      expect(state.user?.nickname).toBe('测试时友');

      // Verify localStorage was updated
      expect(mockStorage.getItem('blocko_auth_token_v1')).toBe('mock-jwt-token-xyz');

      unsubscribe();
    });

    it('clears state and storage on logout', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          token: 'token-abc',
          user: { id: 'u-1', phone: '13812345678', nickname: '用户A', avatar: null, createdAt: Date.now() }
        })
      });

      await authState.loginWithPassword('13812345678', 'secret123');
      expect(authState.getState().isAuthenticated).toBe(true);

      authState.logout();
      expect(authState.getState().isAuthenticated).toBe(false);
      expect(authState.getState().token).toBeNull();
      expect(mockStorage.getItem('blocko_auth_token_v1')).toBeNull();
    });

    it('clears local auth session ONLY on HTTP 401 from /api/auth/me', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          token: 'expired-jwt-token',
          user: { id: 'u-401', phone: '13800001111', nickname: '过期用户', avatar: null, createdAt: 1774000000000 }
        })
      });
      await authState.loginWithPassword('13800001111', 'secret123');

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: '身份凭证已失效，请重新登录' })
      });

      const user = await authState.checkAuth();
      expect(user).toBeNull();
      expect(authState.getState().isAuthenticated).toBe(false);
      expect(authState.getState().token).toBeNull();
      expect(authState.getState().user).toBeNull();
      expect(mockStorage.getItem('blocko_auth_token_v1')).toBeNull();
      expect(mockStorage.getItem('blocko_auth_user_v1')).toBeNull();
    });

    it('preserves local auth session on HTTP 5xx server errors', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          token: 'valid-jwt-token',
          user: { id: 'u-500', phone: '13800002222', nickname: '离线韧性用户', avatar: null, createdAt: 1774000000000 }
        })
      });
      await authState.loginWithPassword('13800002222', 'secret123');

      for (const status of [500, 502, 503, 504]) {
        mockFetch.mockResolvedValueOnce({
          ok: false,
          status,
          json: async () => ({ error: 'Internal Server Error' })
        });

        const user = await authState.checkAuth();
        expect(user?.id).toBe('u-500');
        expect(authState.getState().isAuthenticated).toBe(true);
        expect(authState.getState().token).toBe('valid-jwt-token');
        expect(authState.getState().syncStatus).toBe('error');
        expect(mockStorage.getItem('blocko_auth_token_v1')).toBe('valid-jwt-token');
        expect(mockStorage.getItem('blocko_auth_user_v1')).toContain('u-500');
      }
      warnSpy.mockRestore();
    });

    it('preserves local auth session on network failure or non-401 transient status', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          token: 'offline-jwt-token',
          user: { id: 'u-net', phone: '13800003333', nickname: '断网用户', avatar: null, createdAt: 1774000000000 }
        })
      });
      await authState.loginWithPassword('13800003333', 'secret123');

      // Transient 429 rate limit
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 429,
        json: async () => ({ error: 'Too Many Requests' })
      });
      const userAfter429 = await authState.checkAuth();
      expect(userAfter429?.id).toBe('u-net');
      expect(authState.getState().isAuthenticated).toBe(true);

      // Network exception
      mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      const userAfterOffline = await authState.checkAuth();
      expect(userAfterOffline?.id).toBe('u-net');
      expect(authState.getState().isAuthenticated).toBe(true);
      expect(authState.getState().token).toBe('offline-jwt-token');
      expect(mockStorage.getItem('blocko_auth_token_v1')).toBe('offline-jwt-token');
      warnSpy.mockRestore();
    });

    it('updates cached user profile on HTTP 200 from /api/auth/me', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          token: 'fresh-token',
          user: { id: 'u-200', phone: '13800004444', nickname: '旧昵称', avatar: null, createdAt: 1774000000000 }
        })
      });
      await authState.loginWithPassword('13800004444', 'secret123');

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          user: { id: 'u-200', phone: '13800004444', nickname: '新昵称', avatar: null, createdAt: 1774000000000 }
        })
      });

      const updated = await authState.checkAuth();
      expect(updated?.nickname).toBe('新昵称');
      expect(authState.getState().user?.nickname).toBe('新昵称');
      expect(mockStorage.getItem('blocko_auth_user_v1')).toContain('新昵称');
    });
  });

  describe('Auth Modal & User Header UI', () => {
    it('renders guest login button when unauthenticated', () => {
      const authUI = initAuthUI();
      expect(userContainer.innerHTML).toContain('btn-open-auth-modal');
      expect(userContainer.innerHTML).toContain('登录 / 注册');

      // Open modal
      authUI?.openModal('code-login');
      expect(authModal.style.display).toBe('flex');
      expect(document.activeElement?.id).toBe('auth-phone');
      expect(authUI?.isOpen()).toBe(true);

      // Verify Tabs exist
      const tabs = authModal.querySelectorAll('.auth-tab-btn');
      expect(tabs).toHaveLength(3);

      authUI?.closeModal();
      expect(document.activeElement?.id).toBe('btn-open-auth-modal');
      expect(authModal.style.display).toBe('none');
    });

    it('switches between code login, password login, and register tabs', () => {
      const authUI = initAuthUI();
      authUI?.openModal('code-login');

      // Click password login tab
      authModal.querySelector('#auth-phone')!.value = '123';
      const pwdTabBtn = authModal.querySelector('button[data-tab="pwd-login"]') as MockElement;
      expect(pwdTabBtn).not.toBeNull();
      pwdTabBtn.click();

      // Password input should now be in HTML
      expect(authModal.innerHTML).toContain('auth-password');
      expect(authModal.innerHTML).not.toContain('auth-code');
      expect(authModal.querySelector('#auth-phone')!.value).toBe('123');

      // Click register tab
      const regTabBtn = authModal.querySelector('button[data-tab="register"]') as MockElement;
      regTabBtn.click();

      // Nickname, code, and password inputs should all be in HTML
      expect(authModal.innerHTML).toContain('auth-nickname');
      expect(authModal.innerHTML).toContain('<summary>注册即代表同意《时块本地数据保护与隐私条例》</summary>');
      expect(authModal.querySelector('#auth-phone')!.value).toBe('123');
      expect(authModal.innerHTML).toContain('auth-code');
      expect(authModal.innerHTML).toContain('auth-password');
    });

    it('renders user capsule and dropdown popover when authenticated', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          token: 'jwt-token-111',
          user: {
            id: 'u-1',
            phone: '13888889999',
            nickname: '超级日程侠',
            avatar: null,
            createdAt: Date.now()
          }
        })
      });

      initAuthUI();
      await authState.loginWithCode('13888889999', '666888');

      // Header should now display capsule instead of login button
      expect(userContainer.innerHTML).not.toContain('btn-open-auth-modal');
      expect(userContainer.innerHTML).toContain('user-profile-capsule');
      expect(userContainer.innerHTML).toContain('超级日程侠');
      expect(userContainer.innerHTML).toContain('user-dropdown-popover');
      expect(userContainer.innerHTML).toContain('138****9999');
      expect(userContainer.innerHTML).toContain('立即同步');
      expect(userContainer.innerHTML).toContain('数据备份与隐私安全');
      expect(userContainer.innerHTML).toContain('退出登录');
      expect(userContainer.innerHTML).toContain('注销账号');
    });

    it('renders data backup entry in guest mode', () => {
      initAuthUI();
      expect(userContainer.innerHTML).toContain('btn-user-settings-guest');
      expect(userContainer.innerHTML).toContain('数据备份');
    });

    it('opens and closes deregister modal', () => {
      const authUI = initAuthUI();
      authUI?.openDeregisterModal();
      expect(deregisterModal.style.display).toBe('flex');
      expect(authUI?.isDeregisterOpen()).toBe(true);
      expect(deregisterModal.innerHTML).toContain('deregister-password');
      expect(deregisterModal.innerHTML).toContain('deregister-code');
      expect(deregisterModal.innerHTML).toContain('btn-confirm-deregister');

      authUI?.closeDeregisterModal();
      expect(deregisterModal.style.display).toBe('none');
      expect(authUI?.isDeregisterOpen()).toBe(false);
    });

    it('performs deleteAccount and clears authentication', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          token: 'token-to-delete',
          user: { id: 'u-del', phone: '13812345678', nickname: '注销测试', avatar: null, createdAt: Date.now() }
        })
      });

      await authState.loginWithPassword('13812345678', 'password123');
      expect(authState.getState().isAuthenticated).toBe(true);

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, message: '账号已注销' })
      });

      await authState.deleteAccount('password123', '123456');

      expect(mockFetch).toHaveBeenLastCalledWith(
        '/api/auth/delete-account',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer token-to-delete'
          }),
          body: JSON.stringify({ password: 'password123', code: '123456' })
        })
      );

      expect(authState.getState().isAuthenticated).toBe(false);
      expect(authState.getState().user).toBeNull();
      expect(authState.getState().token).toBeNull();
    });
  });
});
