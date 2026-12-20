import { apiFetch } from '../../../shared/api';
export interface UserProfile {
  id: string;
  phone: string;
  nickname: string;
  avatar: string | null;
  createdAt: number;
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error' | 'offline' | 'conflict';

export interface AuthState {
  isAuthenticated: boolean;
  token: string | null;
  user: UserProfile | null;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  isOnline: boolean;
}

export type AuthListener = (state: AuthState) => void;

const TOKEN_KEY = 'blocko_auth_token_v1';
const USER_KEY = 'blocko_auth_user_v1';
const LAST_SYNC_KEY = 'blocko_last_synced_at_v1';

class AuthStateManager {
  private state: AuthState = {
    isAuthenticated: false,
    token: null,
    user: null,
    syncStatus: 'idle',
    lastSyncedAt: null,
    isOnline: typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true
  };

  private listeners: Set<AuthListener> = new Set();

  constructor() {
    this.initFromStorage();
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.state.isOnline = true;
        this.notify();
      });
      window.addEventListener('offline', () => {
        this.state.isOnline = false;
        this.state.syncStatus = 'offline';
        this.notify();
      });
    }
  }

  private initFromStorage(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const token = localStorage.getItem(TOKEN_KEY);
      const userRaw = localStorage.getItem(USER_KEY);
      const lastSyncRaw = localStorage.getItem(LAST_SYNC_KEY);

      if (token && userRaw) {
        const user = JSON.parse(userRaw);
        this.state.isAuthenticated = true;
        this.state.token = token;
        this.state.user = user;
      }

      if (lastSyncRaw) {
        this.state.lastSyncedAt = Number(lastSyncRaw);
      }
    } catch (e) {
      console.warn('[AuthState] Failed to load cached auth state:', e);
    }
  }

  getState(): AuthState {
    return { ...this.state };
  }

  subscribe(listener: AuthListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const s = this.getState();
    for (const listener of this.listeners) {
      listener(s);
    }
  }

  setSyncStatus(status: SyncStatus): void {
    this.state.syncStatus = status;
    this.notify();
  }

  setLastSyncedAt(timestamp: number): void {
    this.state.lastSyncedAt = timestamp;
    try {
      localStorage.setItem(LAST_SYNC_KEY, String(timestamp));
    } catch {}
    this.notify();
  }

  private saveAuth(token: string, user: UserProfile): void {
    this.state.isAuthenticated = true;
    this.state.token = token;
    this.state.user = user;
    try {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch {}
    this.notify();
  }

  private clearAuth(): void {
    this.state.isAuthenticated = false;
    this.state.token = null;
    this.state.user = null;
    this.state.syncStatus = 'idle';
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch {}
    this.notify();
  }

  async sendVerificationCode(phone: string, purpose = 'login'): Promise<{ success: boolean; message: string; debugCode?: string }> {
    const res = await apiFetch('/api/auth/send-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, purpose })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || '发送验证码失败');
    }
    return data;
  }

  async loginWithCode(phone: string, code: string): Promise<{ user: UserProfile; isNewUser: boolean }> {
    const res = await apiFetch('/api/auth/login-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, code })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || '验证码登录失败');
    }

    this.saveAuth(data.token, data.user);
    return { user: data.user, isNewUser: Boolean(data.isNewUser) };
  }

  async loginWithPassword(phone: string, password: string): Promise<{ user: UserProfile }> {
    const res = await apiFetch('/api/auth/login-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, password })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || '账号密码登录失败');
    }

    this.saveAuth(data.token, data.user);
    return { user: data.user };
  }

  async register(phone: string, code: string, password: string, nickname?: string): Promise<{ user: UserProfile }> {
    const res = await apiFetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, code, password, nickname })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || '注册失败');
    }

    this.saveAuth(data.token, data.user);
    return { user: data.user };
  }

  async checkAuth(): Promise<UserProfile | null> {
    if (!this.state.token) return null;

    try {
      const res = await apiFetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${this.state.token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.user) {
          this.state.user = data.user;
          try {
            localStorage.setItem(USER_KEY, JSON.stringify(data.user));
          } catch {}
          this.notify();
          return data.user;
        }
        return this.state.user;
      }

      // Only clear local credentials on explicit HTTP 401 (invalid/expired token per server authMiddleware)
      if (res.status === 401) {
        this.clearAuth();
        return null;
      }

      // Preserve local session on 5xx server errors or other transient/gateway failures
      if (res.status >= 500) {
        const nextStatus: SyncStatus = this.state.isOnline ? 'error' : 'offline';
        if (this.state.syncStatus !== nextStatus) {
          this.state.syncStatus = nextStatus;
          this.notify();
        }
      }
      console.warn(`[AuthState] checkAuth received HTTP ${res.status}; preserving local session`);
      return this.state.user;
    } catch {
      // If offline or network exception, keep local session usable
      if (!this.state.isOnline && this.state.syncStatus !== 'offline') {
        this.state.syncStatus = 'offline';
        this.notify();
      }
      return this.state.user;
    }
  }

  async updateProfile(nickname?: string, avatar?: string): Promise<UserProfile> {
    if (!this.state.token) throw new Error('未登录');

    const res = await apiFetch('/api/auth/update-profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.state.token}`
      },
      body: JSON.stringify({ nickname, avatar })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || '更新资料失败');
    }

    this.state.user = data.user;
    try {
      localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    } catch {}
    this.notify();
    return data.user;
  }

  async deleteAccount(password: string, code: string): Promise<void> {
    if (!this.state.token) throw new Error('未登录');

    const res = await apiFetch('/api/auth/delete-account', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.state.token}`
      },
      body: JSON.stringify({ password, code })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || '注销账号失败');
    }

    this.clearAuth();
  }

  logout(): void {
    this.clearAuth();
  }
}

export const authState = new AuthStateManager();
