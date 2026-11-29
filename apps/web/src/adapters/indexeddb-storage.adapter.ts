import {
  CalendarEvent,
  CalendarEventSchema,
  CanvasBlock,
  CanvasBlockSchema,
  generateUUID,
  type IShredCapableStorageDriver,
  type IStorageDriver
} from '@blocko/core';

export const INDEXEDDB_VERSION = 2;
export const INDEXEDDB_STORES = ['events', 'meta', 'canvas_blocks'] as const;

export class IndexedDBStorageAdapter implements IStorageDriver, IShredCapableStorageDriver {
  private dbName: string;
  private version: number;
  private db: IDBDatabase | null = null;
  private initPromise: Promise<void> | null = null;

  constructor(dbName = 'BlockoLocalDB', version = INDEXEDDB_VERSION) {
    this.dbName = dbName;
    this.version = version;
  }

  getDbName(): string {
    return this.dbName;
  }

  getVersion(): number {
    return this.version;
  }

  async init(): Promise<void> {
    if (this.db) return;
    if (this.initPromise) return this.initPromise;
    if (typeof indexedDB === 'undefined') {
      console.warn('[IndexedDB] indexedDB is not supported in this environment, skipping IDB init');
      return;
    }

    this.initPromise = new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.version);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;

        // Events Object Store (v1+)
        if (!db.objectStoreNames.contains('events')) {
          const eventStore = db.createObjectStore('events', { keyPath: 'id' });
          eventStore.createIndex('idx_updated_at', 'updated_at', { unique: false });
          eventStore.createIndex('idx_is_deleted', 'is_deleted', { unique: false });
          eventStore.createIndex('idx_start_timestamp', 'start_timestamp', { unique: false });
        }

        // Meta Object Store (v1+, for sync metadata, tokens, settings)
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }

        // Canvas Blocks Object Store (v2+, for modular canvas persistence)
        if (!db.objectStoreNames.contains('canvas_blocks')) {
          const blockStore = db.createObjectStore('canvas_blocks', { keyPath: 'id' });
          blockStore.createIndex('idx_type', 'type', { unique: false });
          blockStore.createIndex('idx_updated_at', 'updated_at', { unique: false });
          blockStore.createIndex('idx_is_deleted', 'is_deleted', { unique: false });
        }
      };

      request.onsuccess = (event) => {
        const openedDb = (event.target as IDBOpenDBRequest).result;
        openedDb.onversionchange = () => {
          openedDb.close();
          if (this.db === openedDb) {
            this.db = null;
          }
        };
        this.db = openedDb;
        this.initPromise = null;
        resolve();
      };

      request.onerror = (event) => {
        this.initPromise = null;
        console.error('[IndexedDB] Failed to open database:', (event.target as IDBOpenDBRequest).error);
        reject((event.target as IDBOpenDBRequest).error);
      };
    });

    return this.initPromise;
  }

  private async ensureDb(): Promise<IDBDatabase | null> {
    if (!this.db && typeof indexedDB !== 'undefined') {
      await this.init();
    }
    return this.db;
  }

  private async clearStore(storeName: string): Promise<void> {
    const db = await this.ensureDb();
    if (!db || !db.objectStoreNames.contains(storeName)) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        store.clear();

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async getAllEvents(): Promise<CalendarEvent[]> {
    const db = await this.ensureDb();
    if (!db || !db.objectStoreNames.contains('events')) return [];

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction('events', 'readonly');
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
    if (events.length === 0) return;
    const db = await this.ensureDb();
    if (!db || !db.objectStoreNames.contains('events')) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction('events', 'readwrite');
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

  async replaceEvents(events: CalendarEvent[]): Promise<void> {
    const db = await this.ensureDb();
    if (!db || !db.objectStoreNames.contains('events')) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction('events', 'readwrite');
        const store = tx.objectStore('events');
        store.clear();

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
    const db = await this.ensureDb();
    if (!db || !db.objectStoreNames.contains('events')) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction('events', 'readwrite');
        const store = tx.objectStore('events');
        const request = store.delete(id);

        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async clearEvents(): Promise<void> {
    return this.clearStore('events');
  }

  async getAllCanvasBlocks(options?: { includeDeleted?: boolean }): Promise<CanvasBlock[]> {
    const db = await this.ensureDb();
    if (!db || !db.objectStoreNames.contains('canvas_blocks')) return [];

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction('canvas_blocks', 'readonly');
        const store = tx.objectStore('canvas_blocks');
        const request = store.getAll();

        request.onsuccess = () => {
          const rawList = request.result || [];
          const validList: CanvasBlock[] = [];
          for (const item of rawList) {
            const parsed = CanvasBlockSchema.safeParse(item);
            if (parsed.success) {
              if (options?.includeDeleted || parsed.data.is_deleted === 0) {
                validList.push(parsed.data);
              }
            }
          }
          resolve(validList);
        };

        request.onerror = () => reject(request.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async getCanvasBlock(id: string): Promise<CanvasBlock | null> {
    const db = await this.ensureDb();
    if (!db || !db.objectStoreNames.contains('canvas_blocks')) return null;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction('canvas_blocks', 'readonly');
        const store = tx.objectStore('canvas_blocks');
        const request = store.get(id);

        request.onsuccess = () => {
          if (!request.result) {
            resolve(null);
            return;
          }
          const parsed = CanvasBlockSchema.safeParse(request.result);
          resolve(parsed.success ? parsed.data : null);
        };

        request.onerror = () => reject(request.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async saveCanvasBlocks(blocks: CanvasBlock[]): Promise<void> {
    if (blocks.length === 0) return;
    const validatedBlocks = blocks.map((block) => CanvasBlockSchema.parse(block));
    const db = await this.ensureDb();
    if (!db || !db.objectStoreNames.contains('canvas_blocks')) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction('canvas_blocks', 'readwrite');
        const store = tx.objectStore('canvas_blocks');

        for (const block of validatedBlocks) {
          store.put(block);
        }

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async replaceCanvasBlocks(blocks: CanvasBlock[]): Promise<void> {
    const validatedBlocks = blocks.map((block) => CanvasBlockSchema.parse(block));
    const db = await this.ensureDb();
    if (!db || !db.objectStoreNames.contains('canvas_blocks')) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction('canvas_blocks', 'readwrite');
        const store = tx.objectStore('canvas_blocks');
        store.clear();

        for (const block of validatedBlocks) {
          store.put(block);
        }

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async saveCanvasBlock(block: CanvasBlock): Promise<void> {
    return this.saveCanvasBlocks([block]);
  }

  async deleteCanvasBlock(id: string): Promise<void> {
    const db = await this.ensureDb();
    if (!db || !db.objectStoreNames.contains('canvas_blocks')) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction('canvas_blocks', 'readwrite');
        const store = tx.objectStore('canvas_blocks');
        const request = store.delete(id);

        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async clearCanvasBlocks(): Promise<void> {
    return this.clearStore('canvas_blocks');
  }

  async getMeta<T = unknown>(key: string): Promise<T | null> {
    const db = await this.ensureDb();
    if (!db || !db.objectStoreNames.contains('meta')) return null;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction('meta', 'readonly');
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
    const db = await this.ensureDb();
    if (!db || !db.objectStoreNames.contains('meta')) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction('meta', 'readwrite');
        const store = tx.objectStore('meta');
        const request = store.put({ key, value, updated_at: Date.now() });

        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async deleteMeta(key: string): Promise<void> {
    const db = await this.ensureDb();
    if (!db || !db.objectStoreNames.contains('meta')) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction('meta', 'readwrite');
        const store = tx.objectStore('meta');
        const request = store.delete(key);

        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async clearMeta(): Promise<void> {
    return this.clearStore('meta');
  }

  /**
   * Clear every object store in the IndexedDB database (events, canvas_blocks, meta, and any future stores).
   */
  async clearAll(): Promise<void> {
    const db = await this.ensureDb();
    if (!db) return;

    const storeNames = Array.from(db.objectStoreNames);
    if (storeNames.length === 0) return;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(storeNames, 'readwrite');
        for (const name of storeNames) {
          tx.objectStore(name).clear();
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * Close active connection and physically delete the IndexedDB database.
   */
  async deleteDatabase(): Promise<void> {
    await this.close();
    if (typeof indexedDB === 'undefined' || typeof indexedDB.deleteDatabase !== 'function') {
      return;
    }

    let wasBlocked = false;
    await new Promise<void>((resolve, reject) => {
      try {
        const req = indexedDB.deleteDatabase(this.dbName);
        req.onsuccess = () => resolve();
        req.onblocked = () => {
          wasBlocked = true;
          console.warn(`[IndexedDB] Deletion of "${this.dbName}" was blocked by another open connection`);
          resolve();
        };
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });

    if (wasBlocked) {
      await this.init();
      await this.clearAll();
      await this.close();
    }
  }

  /**
   * GDPR Article 17 physical shred for IndexedDB:
   * Empties all object stores first, then closes and physically deletes the database.
   */
  async shredAll(): Promise<void> {
    if (this.db) {
      await this.clearAll();
    } else if (typeof indexedDB !== 'undefined' && typeof indexedDB.deleteDatabase !== 'function') {
      await this.init();
      if (this.db) {
        await this.clearAll();
      }
    }
    await this.deleteDatabase();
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

  // --- IStorageDriver compatibility methods ---

  async execute(sql: string, _params?: unknown[]): Promise<void> {
    const normalized = sql.trim().replace(/;+\s*$/, '');
    const deleteMatch = /^DELETE\s+FROM\s+([a-zA-Z0-9_]+)$/i.exec(normalized);
    if (deleteMatch) {
      const storeName = deleteMatch[1]!.toLowerCase();
      await this.clearStore(storeName);
      return;
    }
    if (/^(PRAGMA|VACUUM)\b/i.test(normalized)) {
      return;
    }
    throw new Error(`[IndexedDB] Unsupported SQL execute statement: ${sql}`);
  }

  async query<T = unknown>(sql: string, _params?: unknown[]): Promise<T[]> {
    const normalized = sql.trim().replace(/;+\s*$/, '');
    const selectMatch = /^SELECT\s+\*\s+FROM\s+([a-zA-Z0-9_]+)$/i.exec(normalized);
    if (selectMatch) {
      const storeName = selectMatch[1]!.toLowerCase();
      if (storeName === 'events') {
        return (await this.getAllEvents()) as unknown as T[];
      }
      if (storeName === 'canvas_blocks') {
        return (await this.getAllCanvasBlocks({ includeDeleted: true })) as unknown as T[];
      }
      if (storeName === 'meta') {
        const db = await this.ensureDb();
        if (!db || !db.objectStoreNames.contains('meta')) return [];
        return new Promise((resolve, reject) => {
          try {
            const tx = db.transaction('meta', 'readonly');
            const req = tx.objectStore('meta').getAll();
            req.onsuccess = () => resolve((req.result || []) as T[]);
            req.onerror = () => reject(req.error);
          } catch (err) {
            reject(err);
          }
        });
      }
      return [];
    }
    throw new Error(`[IndexedDB] Unsupported SQL query statement: ${sql}`);
  }

  async transaction<T>(action: () => Promise<T>): Promise<T> {
    return action();
  }

  async close(): Promise<void> {
    this.initPromise = null;
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}

export const localDB = new IndexedDBStorageAdapter();
