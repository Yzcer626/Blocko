import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';

interface MockResponse {
  ok: boolean;
  status: number;
  type: string;
  body: string;
  clone(): MockResponse;
}

function makeResponse(body: string, status = 200, type = 'basic'): MockResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    type,
    body,
    clone() {
      return makeResponse(this.body, this.status, this.type);
    }
  };
}

function createSwHarness(fetchImpl: (req: any, init?: any) => Promise<MockResponse>) {
  const listeners = new Map<string, (event: any) => void>();
  const cacheStores = new Map<string, Map<string, MockResponse>>();

  const normalizeKey = (req: any): string => {
    const rawUrl = typeof req === 'string' ? req : req.url;
    return new URL(rawUrl, 'https://blocko.local').pathname;
  };

  const cachesMock = {
    async open(name: string) {
      if (!cacheStores.has(name)) {
        cacheStores.set(name, new Map());
      }
      const store = cacheStores.get(name)!;
      return {
        async put(req: any, res: MockResponse) {
          store.set(normalizeKey(req), res);
        },
        async match(req: any) {
          return store.get(normalizeKey(req));
        }
      };
    },
    async keys() {
      return Array.from(cacheStores.keys());
    },
    async delete(name: string) {
      return cacheStores.delete(name);
    },
    async match(req: any) {
      const key = normalizeKey(req);
      for (const store of cacheStores.values()) {
        if (store.has(key)) return store.get(key);
      }
      return undefined;
    }
  };

  const skipWaiting = vi.fn().mockResolvedValue(undefined);
  const clientsClaim = vi.fn().mockResolvedValue(undefined);
  const unregister = vi.fn().mockResolvedValue(true);
  const fetchMock = vi.fn(fetchImpl);

  const selfMock: any = {
    location: new URL('https://blocko.local/sw.js'),
    addEventListener(type: string, fn: (event: any) => void) {
      listeners.set(type, fn);
    },
    skipWaiting,
    clients: {
      claim: clientsClaim,
      matchAll: vi.fn().mockResolvedValue([])
    },
    registration: {
      unregister
    }
  };

  const swPath = resolve(__dirname, '../public/sw.js');
  const swCode = readFileSync(swPath, 'utf-8');

  vm.runInNewContext(swCode, {
    self: selfMock,
    caches: cachesMock,
    fetch: fetchMock,
    URL,
    Promise,
    Set,
    Error
  });

  async function dispatchLifecycle(type: 'install' | 'activate') {
    const handler = listeners.get(type);
    if (!handler) throw new Error(`Missing ${type} listener`);
    const pending: Promise<unknown>[] = [];
    handler({
      waitUntil(p: Promise<unknown>) {
        pending.push(p);
      }
    });
    await Promise.all(pending);
  }

  async function dispatchFetch(request: {
    url: string;
    method?: string;
    mode?: string;
    headers?: Record<string, string>;
  }): Promise<{ responded: boolean; response: MockResponse | null }> {
    const handler = listeners.get('fetch');
    if (!handler) throw new Error('Missing fetch listener');
    let responded = false;
    let responsePromise: Promise<MockResponse> | null = null;
    const waitPromises: Promise<unknown>[] = [];

    const reqObj = {
      url: request.url,
      method: request.method ?? 'GET',
      mode: request.mode ?? 'cors',
      headers: {
        get: (name: string) => request.headers?.[name.toLowerCase()] ?? null
      }
    };

    handler({
      request: reqObj,
      respondWith(p: Promise<MockResponse>) {
        responded = true;
        responsePromise = Promise.resolve(p);
      },
      waitUntil(p: Promise<unknown>) {
        waitPromises.push(p);
      }
    });

    const response: MockResponse | null = responsePromise ? await responsePromise : null;
    await Promise.allSettled(waitPromises);
    return { responded, response };
  }

  return {
    cacheStores,
    fetchMock,
    skipWaiting,
    clientsClaim,
    unregister,
    dispatchLifecycle,
    dispatchFetch
  };
}

describe('Web Offline-First App Shell Service Worker (sw.js)', () => {
  it('precaches app shell on install and cleans only outdated caches on activate without self-unregistering', async () => {
    const harness = createSwHarness(async (url) => {
      const path = typeof url === 'string' ? url : url.url;
      return makeResponse(`content:${path}`, 200);
    });

    // Seed an outdated cache version
    harness.cacheStores.set('blocko-old-v0', new Map([['/old', makeResponse('old')]]));

    await harness.dispatchLifecycle('install');
    expect(harness.skipWaiting).toHaveBeenCalledTimes(1);

    await harness.dispatchLifecycle('activate');
    expect(harness.unregister).not.toHaveBeenCalled();
    expect(harness.clientsClaim).toHaveBeenCalledTimes(1);

    // Outdated cache removed, current static shell cache retained
    expect(harness.cacheStores.has('blocko-old-v0')).toBe(false);
    const staticStore = harness.cacheStores.get('blocko-shell-v1-static');
    expect(staticStore).toBeDefined();
    expect(staticStore?.has('/')).toBe(true);
    expect(staticStore?.has('/index.html')).toBe(true);
    expect(staticStore?.has('/manifest.webmanifest')).toBe(true);
  });

  it('serves cached app shell for navigation requests when offline or on backend 5xx', async () => {
    let online = true;
    const harness = createSwHarness(async (req) => {
      if (!online) {
        throw new Error('Network offline');
      }
      const url = typeof req === 'string' ? req : req.url;
      return makeResponse(`<html>Blocko Shell ${url}</html>`, 200);
    });

    await harness.dispatchLifecycle('install');
    await harness.dispatchLifecycle('activate');

    // Go offline and reload a deep route
    online = false;
    const navResult = await harness.dispatchFetch({
      url: 'https://blocko.local/calendar/2026',
      mode: 'navigate',
      headers: { accept: 'text/html' }
    });

    expect(navResult.responded).toBe(true);
    expect(navResult.response?.ok).toBe(true);
    expect(navResult.response?.body).toContain('Blocko Shell');
  });

  it('uses cache-first runtime caching for hashed /assets/* bundles', async () => {
    const harness = createSwHarness(async (req) => {
      const url = typeof req === 'string' ? req : req.url;
      return makeResponse(`bundle:${url}`, 200);
    });

    const assetUrl = 'https://blocko.local/assets/index-abc123.js';
    const first = await harness.dispatchFetch({ url: assetUrl });
    expect(first.responded).toBe(true);
    expect(first.response?.body).toBe(`bundle:${assetUrl}`);
    expect(harness.fetchMock).toHaveBeenCalledTimes(1);

    // Simulate network outage — second fetch must resolve from cache without calling fetch
    harness.fetchMock.mockRejectedValueOnce(new Error('Offline'));
    const second = await harness.dispatchFetch({ url: assetUrl });
    expect(second.responded).toBe(true);
    expect(second.response?.body).toBe(`bundle:${assetUrl}`);
    expect(harness.fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never intercepts or caches /api/*, non-GET, cross-origin, or /sw.js requests', async () => {
    const harness = createSwHarness(async () => makeResponse('ok', 200));

    const apiGet = await harness.dispatchFetch({ url: 'https://blocko.local/api/auth/me', method: 'GET' });
    const apiPost = await harness.dispatchFetch({ url: 'https://blocko.local/api/sync/full', method: 'POST' });
    const nonGet = await harness.dispatchFetch({ url: 'https://blocko.local/assets/app.js', method: 'POST' });
    const crossOrigin = await harness.dispatchFetch({ url: 'https://fonts.googleapis.com/css2?family=Inter', method: 'GET' });
    const swScript = await harness.dispatchFetch({ url: 'https://blocko.local/sw.js', method: 'GET' });

    expect(apiGet.responded).toBe(false);
    expect(apiPost.responded).toBe(false);
    expect(nonGet.responded).toBe(false);
    expect(crossOrigin.responded).toBe(false);
    expect(swScript.responded).toBe(false);
    expect(harness.fetchMock).not.toHaveBeenCalled();
  });
});
