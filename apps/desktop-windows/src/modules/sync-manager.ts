import {
  createSyncManager,
  type ReconcileResponseData,
  type SyncChangeCallback,
  type SyncConflict
} from '@blocko/ui';
import { apiFetch } from '../../../shared/api';
import { authState } from './auth-state';
import { localDB } from '../adapters/indexeddb-storage.adapter';

export type { SyncChangeCallback, SyncConflict };

export const syncManager = createSyncManager({
  storageKey: 'blocko_desktop_events_v1',
  getLocalDB: () => localDB,
  getAuthState: () => authState,
  requestReconcile: async (path, token, payload) => {
    const response = await apiFetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });
    if (!response.ok) throw new Error(`同步服务返回 ${response.status}`);
    return (await response.json()) as ReconcileResponseData;
  }
});
