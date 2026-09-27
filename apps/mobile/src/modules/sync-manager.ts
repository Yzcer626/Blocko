import { CalendarEvent } from '@blocko/core';
import { authState } from './auth-state';
import { localDB } from '../adapters/indexeddb-storage.adapter';
import { apiRequest } from '../config/api';

export type SyncChangeCallback = (updatedEvents: CalendarEvent[]) => void;

class SyncManager {
  private syncTimer: any = null;
  private isSyncing = false;
  private changeCallbacks: Set<SyncChangeCallback> = new Set();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        if (authState.getState().isAuthenticated) {
          this.triggerSync(1000);
        }
      });
    }

    // Auto sync on login
    authState.subscribe((state) => {
      if (state.isAuthenticated && !this.isSyncing && state.syncStatus === 'idle') {
        this.triggerSync(500);
      }
    });
  }

  onSyncUpdated(cb: SyncChangeCallback): () => void {
    this.changeCallbacks.add(cb);
    return () => {
      this.changeCallbacks.delete(cb);
    };
  }

  triggerSync(delay = 800): void {
    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
    }
    this.syncTimer = setTimeout(() => {
      this.sync();
    }, delay);
  }

  async sync(): Promise<{ success: boolean; events?: CalendarEvent[] }> {
    const state = authState.getState();
    if (!state.isAuthenticated || !state.token) {
      authState.setSyncStatus('idle');
      return { success: false };
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      authState.setSyncStatus('offline');
      return { success: false };
    }

    if (this.isSyncing) {
      return { success: false };
    }

    this.isSyncing = true;
    authState.setSyncStatus('syncing');

    try {
      // 1. Get current local events from IndexedDB
      const localEvents = await localDB.getAllEvents();

      // 2. Call bidirectional sync API via apiRequest
      const res = await apiRequest<{ syncedEvents: CalendarEvent[]; serverTimestamp: number }>(
        '/api/sync/full',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${state.token}`
          },
          body: {
            clientEvents: localEvents,
            lastSyncTime: state.lastSyncedAt || 0
          }
        }
      );

      if (!res.ok) {
        throw new Error(`Sync API returned status ${res.status}`);
      }

      const serverEvents = (res.data?.syncedEvents || []) as CalendarEvent[];

      // 3. Save merged events back to IndexedDB
      if (serverEvents.length > 0) {
        await localDB.saveEvents(serverEvents);
      }

      authState.setLastSyncedAt(res.data?.serverTimestamp || Date.now());
      authState.setSyncStatus('synced');

      // 4. Notify UI to re-render views if cloud had newer/merged data
      for (const cb of this.changeCallbacks) {
        cb(serverEvents);
      }

      this.isSyncing = false;
      return { success: true, events: serverEvents };
    } catch (err) {
      console.warn('[SyncManager] Sync failed:', err);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        authState.setSyncStatus('offline');
      } else {
        authState.setSyncStatus('error');
      }
      this.isSyncing = false;
      return { success: false };
    }
  }
}

export const syncManager = new SyncManager();
