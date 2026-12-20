import {
  createSyncManager,
  type ReconcileResponseData,
  type SyncChangeCallback,
  type SyncConflict
} from '@blocko/ui';
import { apiRequest } from '../config/api';
import { authState } from './auth-state';
import { localDB } from '../adapters/indexeddb-storage.adapter';

export type { SyncChangeCallback, SyncConflict };

export const syncManager = createSyncManager({
  storageKey: 'blocko_mobile_events_v1',
  getLocalDB: () => localDB,
  getAuthState: () => authState,
  requestReconcile: async (path, token, payload) => {
    const res = await apiRequest<ReconcileResponseData>(path, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`
      },
      body: payload
    });
    if (!res.ok || !res.data) {
      throw new Error(`同步服务返回 ${res.status}`);
    }
    return res.data;
  }
});
