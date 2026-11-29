import type { IStorageDriver } from '@blocko/pal';

export interface IShredCapableStorageDriver {
  shredAll?: () => Promise<void>;
  clearAll?: () => Promise<void>;
  deleteDatabase?: () => Promise<void>;
}

export type PrivacyStorageDriver =
  | IStorageDriver
  | (Partial<IStorageDriver> & IShredCapableStorageDriver);

export interface ShredLocalDataOptions {
  /** Additional storage drivers (e.g. IndexedDB alongside SQLite) to physically wipe. */
  additionalDrivers?: PrivacyStorageDriver[];
  /**
   * Clear browser `localStorage`:
   * - `true`: call `localStorage.clear()` (plus remove any `fallbackLocalStorageKeys` if `clear` is unavailable)
   * - `string[]`: remove the listed keys
   */
  clearLocalStorage?: boolean | string[];
  /** Known keys to remove if `clearLocalStorage: true` runs in an environment whose `localStorage` lacks `.clear()`. */
  fallbackLocalStorageKeys?: string[];
  /** Clear browser `sessionStorage` when available. */
  clearSessionStorage?: boolean;
  /** Optional IndexedDB database names to physically delete via `indexedDB.deleteDatabase`. */
  indexedDbNames?: string[];
}

interface StorageLike {
  removeItem?: (key: string) => void;
  clear?: () => void;
}

interface IDBOpenRequestLike {
  onsuccess: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onblocked: ((event: unknown) => void) | null;
  error?: unknown;
}

interface IDBFactoryLike {
  deleteDatabase?: (name: string) => IDBOpenRequestLike;
}

function getGlobalBrowserEnv(): {
  localStorage?: StorageLike;
  sessionStorage?: StorageLike;
  indexedDB?: IDBFactoryLike;
} {
  return globalThis as unknown as {
    localStorage?: StorageLike;
    sessionStorage?: StorageLike;
    indexedDB?: IDBFactoryLike;
  };
}

export class DataPrivacyManager {
  private driver: PrivacyStorageDriver;

  constructor(driver: PrivacyStorageDriver) {
    this.driver = driver;
  }

  /**
   * Physically delete an IndexedDB database by name when running in a browser/WebView runtime.
   */
  static async deleteIndexedDatabase(dbName: string): Promise<void> {
    const idb = getGlobalBrowserEnv().indexedDB;
    if (!idb || typeof idb.deleteDatabase !== 'function') {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      try {
        const req = idb.deleteDatabase!(dbName);
        req.onsuccess = () => resolve();
        req.onblocked = () => resolve();
        req.onerror = () => reject(req.error ?? new Error(`Failed to delete IndexedDB "${dbName}"`));
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * Clear browser `localStorage` and/or `sessionStorage` safely across environments.
   */
  static clearBrowserStorage(options?: Pick<ShredLocalDataOptions, 'clearLocalStorage' | 'fallbackLocalStorageKeys' | 'clearSessionStorage'>): void {
    const env = getGlobalBrowserEnv();

    if (options?.clearLocalStorage && env.localStorage) {
      const storage = env.localStorage;
      if (options.clearLocalStorage === true) {
        try {
          if (typeof storage.clear === 'function') {
            storage.clear();
          }
        } catch {
          // Ignore storage access errors in restricted environments
        }
        if (options.fallbackLocalStorageKeys && typeof storage.removeItem === 'function') {
          for (const key of options.fallbackLocalStorageKeys) {
            try {
              storage.removeItem(key);
            } catch {
              // Ignore individual key removal errors
            }
          }
        }
      } else if (Array.isArray(options.clearLocalStorage) && typeof storage.removeItem === 'function') {
        for (const key of options.clearLocalStorage) {
          try {
            storage.removeItem(key);
          } catch {
            // Ignore individual key removal errors
          }
        }
      }
    }

    if (options?.clearSessionStorage && env.sessionStorage) {
      try {
        if (typeof env.sessionStorage.clear === 'function') {
          env.sessionStorage.clear();
        }
      } catch {
        // Ignore sessionStorage access errors
      }
    }
  }

  private async shredDriver(driver: PrivacyStorageDriver): Promise<void> {
    const shredCapable = driver as IShredCapableStorageDriver;
    if (typeof shredCapable.shredAll === 'function') {
      await shredCapable.shredAll();
      return;
    }

    const sqlDriver = driver as Partial<IStorageDriver>;
    if (typeof sqlDriver.execute === 'function') {
      const runSqlWipe = async () => {
        await sqlDriver.execute!('DELETE FROM reminders;');
        await sqlDriver.execute!('DELETE FROM events;');
        await sqlDriver.execute!('DELETE FROM canvas_blocks;');
        await sqlDriver.execute!('DELETE FROM categories;');
        await sqlDriver.execute!('PRAGMA user_version = 0;');
      };

      if (typeof sqlDriver.transaction === 'function') {
        await sqlDriver.transaction(runSqlWipe);
      } else {
        await runSqlWipe();
      }

      // Run VACUUM to clean and reclaim physical disk sectors
      try {
        await sqlDriver.execute('VACUUM;');
      } catch {
        // In-memory, IndexedDB, or some SQLite configurations may skip VACUUM
      }
    }

    if (typeof shredCapable.clearAll === 'function') {
      await shredCapable.clearAll();
    }

    if (typeof shredCapable.deleteDatabase === 'function') {
      await shredCapable.deleteDatabase();
    }
  }

  /**
   * GDPR Article 17 "Right to be forgotten" / Complete physical wipe:
   * - For SQLite `IStorageDriver`: empties reminders, events, canvas_blocks, categories,
   *   resets `user_version`, and runs `VACUUM` to zero out physical database pages.
   * - For IndexedDB / shred-capable drivers: clears all object stores (including `events`,
   *   `canvas_blocks`, `meta`) and physically deletes the database.
   * - Optionally shreds additional drivers, named IndexedDB databases, and browser web storage.
   */
  async shredAllLocalData(options?: ShredLocalDataOptions): Promise<void> {
    await this.shredDriver(this.driver);

    if (options?.additionalDrivers) {
      for (const extraDriver of options.additionalDrivers) {
        await this.shredDriver(extraDriver);
      }
    }

    if (options?.indexedDbNames) {
      for (const dbName of options.indexedDbNames) {
        await DataPrivacyManager.deleteIndexedDatabase(dbName);
      }
    }

    if (options?.clearLocalStorage || options?.clearSessionStorage) {
      DataPrivacyManager.clearBrowserStorage(options);
    }
  }
}
