import { CalendarEvent, CalendarEventSchema, generateUUID } from '@blocko/core';

export class IndexedDBStorageAdapter {
  private dbName: string;
  private version: number;
  private db: IDBDatabase | null = null;

  constructor(dbName = 'BlockoDesktopDB', version = 1) {
    this.dbName = dbName;
    this.version = version;
  }

  async init(): Promise<void> {
    if (this.db) return;
    if (typeof indexedDB === 'undefined') {
      console.warn('[IndexedDB] indexedDB is not supported in this environment, skipping IDB init');
      return;
    }

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.version);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;

        // Events Object Store
        if (!db.objectStoreNames.contains('events')) {
          const eventStore = db.createObjectStore('events', { keyPath: 'id' });
          eventStore.createIndex('idx_updated_at', 'updated_at', { unique: false });
          eventStore.createIndex('idx_is_deleted', 'is_deleted', { unique: false });
          eventStore.createIndex('idx_start_timestamp', 'start_timestamp', { unique: false });
        }

        // Meta Object Store (for sync metadata, tokens, settings)
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };

      request.onsuccess = (event) => {
        this.db = (event.target as IDBOpenDBRequest).result;
        resolve();
      };

      request.onerror = (event) => {
        console.error('[IndexedDB] Failed to open database:', (event.target as IDBOpenDBRequest).error);
        reject((event.target as IDBOpenDBRequest).error);
      };
    });
  }

  async getAllEvents(): Promise<CalendarEvent[]> {
    if (!this.db) return [];

    return new Promise((resolve, reject) => {
      try {
        const tx = this.db!.transaction('events', 'readonly');
        const store = tx.objectStore('events');
        const request = store.getAll();

        request.onsuccess = () => {
          const rawList = request.result || [];
          const validList: CalendarEvent[] = [];
          for (const item of rawList) {
            const parsed = CalendarEventSchema.safeParse(item);
            if (parsed.success) {
              validList.push(parsed.data);
            }
          }
          resolve(validList);
        };

        request.onerror = () => {
          reject(request.error);
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  async saveEvents(events: CalendarEvent[]): Promise<void> {
    if (!this.db || events.length === 0) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = this.db!.transaction('events', 'readwrite');
        const store = tx.objectStore('events');

        for (const evt of events) {
          store.put(evt);
        }

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async saveEvent(event: CalendarEvent): Promise<void> {
    return this.saveEvents([event]);
  }

  async deleteEvent(id: string): Promise<void> {
    if (!this.db) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = this.db!.transaction('events', 'readwrite');
        const store = tx.objectStore('events');
        const request = store.delete(id);

        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async getMeta<T = unknown>(key: string): Promise<T | null> {
    if (!this.db) return null;

    return new Promise((resolve, reject) => {
      try {
        const tx = this.db!.transaction('meta', 'readonly');
        const store = tx.objectStore('meta');
        const request = store.get(key);

        request.onsuccess = () => {
          if (request.result && request.result.value !== undefined) {
            resolve(request.result.value as T);
          } else {
            resolve(null);
          }
        };

        request.onerror = () => reject(request.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async setMeta<T = unknown>(key: string, value: T): Promise<void> {
    if (!this.db) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = this.db!.transaction('meta', 'readwrite');
        const store = tx.objectStore('meta');
        const request = store.put({ key, value, updated_at: Date.now() });

        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * Migrate existing events from localStorage into IndexedDB if IndexedDB is empty
   */
  async migrateFromLocalStorage(storageKey: string): Promise<CalendarEvent[]> {
    try {
      const existingInIdb = await this.getAllEvents();
      if (existingInIdb.length > 0) {
        return existingInIdb;
      }

      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(storageKey);
      if (!raw) return [];

      const list = JSON.parse(raw);
      if (Array.isArray(list) && list.length > 0) {
        const validEvents: CalendarEvent[] = [];
        for (const item of list) {
          if (!item.id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id)) {
            item.id = generateUUID();
          }
          const parseRes = CalendarEventSchema.safeParse(item);
          if (parseRes.success) {
            validEvents.push(parseRes.data);
          }
        }

        if (validEvents.length > 0) {
          await this.saveEvents(validEvents);
          console.info(`[IndexedDB] Successfully migrated ${validEvents.length} events from localStorage`);
          return validEvents;
        }
      }
      return [];
    } catch (err) {
      console.warn('[IndexedDB] Migration from localStorage skipped/failed:', err);
      return [];
    }
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}

export const localDB = new IndexedDBStorageAdapter('BlockoDesktopDB');
