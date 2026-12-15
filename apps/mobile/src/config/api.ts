import { Capacitor, CapacitorHttp } from '@capacitor/core';

// Browser builds use the same-origin /api proxy. Native builds opt in to a server.
export function getApiBaseUrl(): string {
  try {
    const custom = localStorage.getItem('blocko_custom_api_base')?.trim();
    if (custom) return custom.replace(/\/+$/, '');
  } catch {}

  return import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') || '';
}

export function buildApiUrl(path: string): string {
  const base = getApiBaseUrl();
  if (!base && Capacitor.isNativePlatform()) {
    throw new Error('当前安装包未配置账号服务，请使用访客模式。');
  }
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
