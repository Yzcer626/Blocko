import { IndexedDBStorageAdapter } from '@blocko/ui';
export { IndexedDBStorageAdapter, INDEXEDDB_VERSION, INDEXEDDB_STORES } from '@blocko/ui';

export const localDB = new IndexedDBStorageAdapter('BlockoDesktopDB');
