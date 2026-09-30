import { Capacitor, CapacitorHttp } from '@capacitor/core';

/**
 * Blocko Mobile API Configuration
 *
 * Supports:
 * 1. Build-time / Dev env variable: VITE_API_BASE_URL
 * 2. Runtime override via localStorage: 'blocko_custom_api_base'
 * 3. Default fallback:
 *    - In browser dev mode (localhost/127.0.0.1 without custom base): empty string '' (uses Vite proxy)
 *    - In Capacitor Android / Production: uses your remote server
 */

// 默认服务器线上站点地址（Nginx 反向代理至 Node 3000）
const DEFAULT_REMOTE_API_BASE = 'http://39.105.131.16';

export function getApiBaseUrl(): string {
  // 1. 允许在客户端本地存储自定义配置
  try {
    const custom = localStorage.getItem('blocko_custom_api_base');
    if (custom && custom.trim()) {
      return custom.trim().replace(/\/+$/, '');
    }
  } catch {}

  // 2. 检查环境变量
  const envUrl = import.meta.env.VITE_API_BASE_URL;
  if (envUrl && typeof envUrl === 'string' && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '');
  }

  // 3. 判断是否在本地浏览器开发模式
  if (typeof window !== 'undefined') {
    const isLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    
    // 如果在本地开发服务器端口且有 Vite proxy 支持，直接走相对路径 ''
    if (isLocalhost && (window.location.port === '5175' || window.location.port === '5173')) {
      return '';
    }
  }

  // 4. 打包为 Android APK、或者手机直接访问时，默认指向你的服务器
  return DEFAULT_REMOTE_API_BASE;
}

export function buildApiUrl(path: string): string {
  const base = getApiBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

/**
 * 跨平台可靠请求封装：
 * 在 Capacitor 原生环境下优先使用 CapacitorHttp 原生请求（避开 Android WebView CORS 与混合内容限制）；
 * 在 Web / 浏览器环境下使用标准 fetch。
 */
export async function apiRequest<T = any>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
    headers?: Record<string, string>;
    body?: any;
    params?: Record<string, string>;
  } = {}
): Promise<{ ok: boolean; status: number; data: T }> {
  const url = buildApiUrl(path);
  const method = options.method || 'GET';
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    try {
      console.log(`[CapacitorHttp] Sending ${method} request to: ${url}`);
      const res = await CapacitorHttp.request({
        url,
        method,
        headers,
        ...(options.body !== undefined ? { data: options.body } : {}),
        ...(options.params !== undefined ? { params: options.params } : {})
      });

      let parsedData = res.data;
      if (typeof parsedData === 'string') {
        try {
          parsedData = JSON.parse(parsedData);
        } catch {
          // keep as string
        }
      }

      const ok = res.status >= 200 && res.status < 300;
      return {
        ok,
        status: res.status,
        data: parsedData as T
      };
    } catch (nativeErr: any) {
      console.error('[CapacitorHttp] Native request error:', nativeErr);
      throw new Error(nativeErr.message || '原生网络请求失败');
    }
  }

  // Browser / Web fallback
  try {
    const fetchInit: RequestInit = {
      method,
      headers
    };
    if (options.body !== undefined && method !== 'GET') {
      fetchInit.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }

    const res = await fetch(url, fetchInit);
    let data: any;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      data = await res.json();
    } else {
      data = await res.text();
    }

    return {
      ok: res.ok,
      status: res.status,
      data
    };
  } catch (webErr: any) {
    console.error('[Fetch] Web request error:', webErr);
    throw new Error(webErr.message || '网络连接失败');
  }
}
