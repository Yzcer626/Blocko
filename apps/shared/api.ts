// Only the public service origin belongs in the clients. Development uses the Vite proxy.
export function resolveApiOrigin(configured?: string, protocol = globalThis.location?.protocol): string {
  if (!configured?.trim()) return '';
  const url = new URL(configured.trim());
  if (!['http:', 'https:'].includes(url.protocol) || url.href !== url.origin + '/') {
    throw new Error('账号服务地址应为 HTTP 或 HTTPS 站点根地址');
  }
  // HTTPS pages must use a same-origin proxy when the upstream is HTTP.
  if (protocol === 'https:' && url.protocol === 'http:') return '';
  return url.origin;
}

export function apiOrigin(): string {
  return resolveApiOrigin(import.meta.env.PROD ? import.meta.env.VITE_API_BASE_URL : undefined);
}

export function apiFetch(path: string, init: RequestInit): Promise<Response> {
  return fetch(apiOrigin() + path, init);
}

export function accountNotice(origin = apiOrigin()): string {
  return origin.startsWith('http:')
    ? '当前服务使用 HTTP，登录信息和日程未加密传输。请使用测试账号。'
    : '登录后可在不同设备间同步日程';
}
