import {
  CalendarExporter,
  CalendarEventSchema,
  seriesFamilies,
  type CalendarEvent
} from '@blocko/core';

export type SyncChangeCallback = (updatedEvents: CalendarEvent[]) => void;

export interface ConflictMember {
  id: string;
  local: CalendarEvent | null;
  remote: CalendarEvent | null;
}

export interface SyncConflict extends ConflictMember {
  members?: ConflictMember[];
}

export interface SyncResolution {
  conflict: SyncConflict;
  useLocal: boolean;
}

export interface SyncResult {
  success: boolean;
  events?: CalendarEvent[];
}

export interface SyncLocalDB {
  getSyncCheckpoint(key: string): Promise<{ base: CalendarEvent[]; round: string }>;
  getAllEvents(): Promise<CalendarEvent[]>;
  acceptSync(
    key: string,
    apply: (
      current: Map<string, CalendarEvent>,
      savedRound: string
    ) => { put: CalendarEvent[]; base: CalendarEvent[]; remove?: string[] }
  ): Promise<CalendarEvent[]>;
}

export interface SyncAuthSnapshot {
  isAuthenticated?: boolean;
  token: string | null;
  user: { id: string } | null;
  syncStatus?: string;
}

export interface SyncAuthState {
  getState(): SyncAuthSnapshot;
  subscribe(listener: (state: SyncAuthSnapshot) => void): () => void;
  setSyncStatus(status: 'idle' | 'syncing' | 'synced' | 'error' | 'offline' | 'conflict'): void;
  setLastSyncedAt(timestamp: number): void;
}

export interface ReconcileRequestPayload {
  round: string;
  changes: Array<{ id: string; base: CalendarEvent | null; event: CalendarEvent | null }>;
  seriesBase?: CalendarEvent[];
}

export interface ReconcileResponseData {
  syncedEvents: unknown[];
  conflicts: string[];
  conflictFamilies?: string[][];
  serverTimestamp: number;
}

export interface CreateSyncManagerOptions {
  storageKey: string;
  getLocalDB: () => SyncLocalDB;
  getAuthState: () => SyncAuthState;
  requestReconcile?: (
    path: '/api/sync/reconcile' | '/api/sync/reconcile-series',
    token: string,
    payload: ReconcileRequestPayload
  ) => Promise<ReconcileResponseData>;
}

export interface SyncManagerController {
  getConflicts(): SyncConflict[];
  onSyncUpdated(cb: SyncChangeCallback): () => void;
  triggerSync(delay?: number): void;
  sync(resolution?: SyncResolution): Promise<SyncResult>;
}

const byId = (events: CalendarEvent[]) => new Map(events.map(event => [event.id, event]));
// CalendarEventSchema normalizes field order and optional/default fields on both sides.
const equal = (a?: CalendarEvent | null, b?: CalendarEvent | null) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

async function defaultFetchReconcile(
  path: '/api/sync/reconcile' | '/api/sync/reconcile-series',
  token: string,
  payload: ReconcileRequestPayload
): Promise<ReconcileResponseData> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error('同步服务返回 ' + response.status);
  return (await response.json()) as ReconcileResponseData;
}

export function createSyncManager(options: CreateSyncManagerOptions): SyncManagerController {
  const requestReconcile = options.requestReconcile ?? defaultFetchReconcile;

  class SharedSyncManager implements SyncManagerController {
    private syncTimer?: ReturnType<typeof setTimeout>;
    private isSyncing = false;
    private retry = false;
    private owner: string | undefined;
    private conflicts: SyncConflict[] = [];
    private changeCallbacks = new Set<SyncChangeCallback>();

    constructor() {
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('online', () => this.triggerSync(1000));
      }
      options.getAuthState().subscribe(state => {
        if (this.owner !== state.user?.id) {
          this.owner = state.user?.id;
          this.conflicts = [];
        }
        if (state.isAuthenticated && !this.isSyncing && state.syncStatus === 'idle') {
          this.triggerSync(500);
        }
      });
    }

    getConflicts(): SyncConflict[] {
      return this.conflicts;
    }

    onSyncUpdated(cb: SyncChangeCallback): () => void {
      this.changeCallbacks.add(cb);
      return () => {
        this.changeCallbacks.delete(cb);
      };
    }

    triggerSync(delay = 800): void {
      clearTimeout(this.syncTimer);
      this.syncTimer = setTimeout(() => {
        void this.sync();
      }, delay);
    }

    async sync(resolution?: SyncResolution): Promise<SyncResult> {
      const auth = options.getAuthState();
      const { user, token } = auth.getState();
      if (!user || !token) return { success: false };
      const online = typeof navigator === 'undefined' || navigator.onLine !== false;
      if (!online) {
        auth.setSyncStatus('offline');
        return { success: false };
      }
      if (this.isSyncing) {
        this.retry = true;
        return { success: false };
      }
      this.isSyncing = true;
      auth.setSyncStatus('syncing');
      try {
        const key = 'sync-base:' + user.id;
        const execute = () => this.exchange(key, token, resolution);
        return typeof navigator !== 'undefined' && navigator.locks
          ? await navigator.locks.request(key, execute)
          : await execute();
      } catch (err) {
        console.warn('[SyncManager] Sync failed:', err);
        const stillOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
        if (auth.getState().token === token) {
          auth.setSyncStatus(stillOnline ? 'error' : 'offline');
        }
        return { success: false };
      } finally {
        this.isSyncing = false;
        if (this.retry || auth.getState().token !== token) {
          this.retry = false;
          this.triggerSync();
        }
      }
    }

    private async exchange(
      key: string,
      token: string,
      resolution?: SyncResolution
    ): Promise<SyncResult> {
      const auth = options.getAuthState();
      const localDB = options.getLocalDB();
      if (auth.getState().token !== token) return { success: false };
      const { base: baseline, round } = await localDB.getSyncCheckpoint(key);
      const base = byId(baseline);
      const sent = byId(await localDB.getAllEvents());
      const reviewed = resolution?.conflict;
      const reviewing = reviewed?.members;
      const reviewedIds = new Set(reviewing?.map(row => row.id));
      const versions =
        reviewing?.flatMap(row =>
          [row.local, row.remote].filter((e): e is CalendarEvent => !!e)
        ) ?? [];
      const localFamily = seriesFamilies(base.values(), sent.values(), versions).find(ids =>
        ids.some(id => reviewedIds.has(id))
      );
      const adoptCloud =
        !!reviewed &&
        !!reviewing &&
        !resolution?.useLocal &&
        this.conflicts.includes(reviewed) &&
        reviewing.every(row => equal(sent.get(row.id), row.local)) &&
        localFamily?.every(id => reviewedIds.has(id));
      const changes = [];
      for (const id of new Set([...base.keys(), ...sent.keys()])) {
        if (adoptCloud && reviewedIds.has(id)) continue;
        let ancestor = base.get(id) ?? null;
        let event = sent.get(id) ?? null;
        if (
          !reviewing &&
          resolution?.conflict.id === id &&
          equal(resolution.conflict.local, event) &&
          this.conflicts.includes(resolution.conflict)
        ) {
          ancestor = resolution.conflict.remote;
          if (!resolution.useLocal) event = ancestor;
        }
        if (!equal(ancestor, event)) changes.push({ id, base: ancestor, event });
      }
      const isSeries = (e: CalendarEvent | null) =>
        !!(e?.rrule || e?.recurrence?.parent_id || e?.recurrence?.predecessor_id);
      const guarded = !!reviewing || changes.some(c => isSeries(c.base) || isSeries(c.event));
      const data = await requestReconcile(
        guarded ? '/api/sync/reconcile-series' : '/api/sync/reconcile',
        token,
        { round, changes, ...(guarded && { seriesBase: baseline.filter(isSeries) }) }
      );
      if (!Array.isArray(data?.syncedEvents) || !Array.isArray(data?.conflicts)) {
        throw new Error('同步响应无效');
      }
      const remote = new Map<string, CalendarEvent>();
      for (const raw of data.syncedEvents) {
        const row = CalendarEventSchema.safeParse(raw);
        if (row.success) remote.set(row.data.id, row.data);
        // Preserve unsupported legacy records on the server. Do not acknowledge an unreadable local ID.
        else if (sent.has((raw as { id?: string } | null)?.id ?? '') || base.has((raw as { id?: string } | null)?.id ?? '')) {
          throw new Error('云端日程格式无法读取');
        }
      }
      const blocked = new Set<string>(data.conflicts);
      const blockedMembers = new Set<string>((data.conflictFamilies ?? []).flat());
      const conflicts: SyncConflict[] = [];
      const events = await localDB.acceptSync(key, (current, savedRound) => {
        if (auth.getState().token !== token) throw new Error('账号已切换');
        if (round !== savedRound) {
          this.retry = true;
          throw new Error('另一标签已完成同步，正在重新核对。');
        }
        const next = new Map(remote);
        const put: CalendarEvent[] = [];
        const remove: string[] = [];
        const defer = new Set<string>();
        const grouped = new Set<string>();
        for (const ids of seriesFamilies(
          base.values(),
          sent.values(),
          current.values(),
          remote.values(),
          versions
        )) {
          if (ids.some(id => !equal(current.get(id), sent.get(id)))) {
            ids.forEach(id => defer.add(id));
            this.retry = true;
          }
          const changedSinceReview =
            adoptCloud &&
            ids.some(id => reviewedIds.has(id)) &&
            (ids.some(id => !reviewedIds.has(id)) ||
              reviewing!.some(row => !equal(row.remote, remote.get(row.id))));
          if (ids.some(id => blockedMembers.has(id)) || changedSinceReview) {
            const members = ids.map(id => ({
              id,
              local: current.get(id) ?? null,
              remote: remote.get(id) ?? null
            }));
            const first = members.find(row => row.local?.rrule || row.remote?.rrule) ?? members[0]!;
            conflicts.push({ ...first, members });
            ids.forEach(id => {
              blocked.add(id);
              grouped.add(id);
            });
          }
        }
        for (const id of new Set([
          ...sent.keys(),
          ...current.keys(),
          ...remote.keys(),
          ...base.keys()
        ])) {
          const local = current.get(id);
          const cloud = remote.get(id);
          if (blocked.has(id) || defer.has(id)) {
            const prior = base.get(id);
            if (prior) next.set(id, prior);
            else next.delete(id);
            if (blocked.has(id) && !grouped.has(id)) {
              conflicts.push({ id, local: local ?? null, remote: cloud ?? null });
            }
          } else if (!equal(sent.get(id), local)) {
            // A change made while the request was in flight is based on the sent local view.
            const prior = sent.get(id);
            if (prior) next.set(id, prior);
            else next.delete(id);
            this.retry = true;
          } else if (cloud && !equal(local, cloud)) {
            put.push(cloud);
          } else if (adoptCloud && reviewedIds.has(id) && !cloud && local) {
            remove.push(id);
          }
        }
        return { put, ...(remove.length && { remove }), base: Array.from(next.values()) };
      });
      if (auth.getState().token !== token) return { success: false };
      this.conflicts = conflicts;
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(options.storageKey, JSON.stringify(events));
        }
      } catch {
        /* IndexedDB already committed. */
      }
      for (const cb of this.changeCallbacks) cb(events);
      if (conflicts.length) auth.setSyncStatus('conflict');
      else if (!this.retry) {
        auth.setLastSyncedAt(data.serverTimestamp);
        auth.setSyncStatus('synced');
      }
      return { success: !conflicts.length && !this.retry, events };
    }
  }

  return new SharedSyncManager();
}

export function appendSyncConflictPanels(
  container: HTMLElement,
  conflicts: SyncConflict[],
  onResolve: (resolution: SyncResolution) => void
): void {
  if (typeof document === 'undefined' || conflicts.length === 0) return;

  for (const conflict of conflicts) {
    const panel = document.createElement('details');
    const label = document.createElement('summary');
    label.textContent = '处理冲突 · ' + (conflict.local?.title ?? conflict.remote?.title ?? conflict.id);
    panel.append(label);
    const version = (name: string, row: CalendarEvent | null, host: HTMLElement = panel) => {
      const p = document.createElement('p');
      p.style.whiteSpace = 'pre-wrap';
      p.textContent =
        !row || row.is_deleted
          ? name + '：已删除'
          : [
              name + '：' + row.title,
              new Date(row.start_timestamp).toLocaleString() +
                ' — ' +
                new Date(row.end_timestamp).toLocaleString(),
              '备注：' + (row.notes || '无'),
              '分类：' + row.category_id + ' · ' + row.status + (row.is_all_day ? ' · 全天' : ''),
              '重复：' + (row.rrule || '无'),
              ...(row.recurrence ? [JSON.stringify(row.recurrence)] : []),
              '提醒：' +
                (row.reminders
                  .map(r => r.minutes_before + ' 分钟' + (r.sound ? ' ' + r.sound : ''))
                  .join('、') || '无')
            ].join('\n');
      host.append(p);
    };
    const choose = (text: string, useLocal: boolean, reviewed: SyncConflict) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-secondary';
      button.textContent = text;
      button.onclick = () => onResolve({ conflict: reviewed, useLocal });
      panel.append(button);
    };
    if (conflict.members) {
      label.textContent =
        '系列同步冲突 · ' + (conflict.local?.title ?? conflict.remote?.title ?? conflict.id);
      const notice = document.createElement('p');
      notice.textContent =
        '本机系列改动仍待同步。采用云端系列会替换本机该组改动，可先下载本机草稿，再按云端最新安排重新操作。';
      panel.append(notice);
      const draft = document.createElement('button');
      draft.type = 'button';
      draft.className = 'btn btn-secondary';
      draft.textContent = '下载本机系列草稿';
      draft.onclick = () => {
        const events = conflict.members!.flatMap(row => (row.local ? [row.local] : []));
        const url = URL.createObjectURL(
          new Blob([CalendarExporter.exportToJson({ events })], { type: 'application/json' })
        );
        const link = document.createElement('a');
        link.href = url;
        link.download = 'blocko-series-draft.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
      panel.append(draft);
      choose('采用云端系列', false, conflict);
      for (const member of conflict.members) {
        const entry = document.createElement('details');
        const heading = document.createElement('summary');
        const row = member.local ?? member.remote;
        heading.textContent =
          (row?.rrule ? '系列' : '单场') +
          ' · ' +
          (row ? new Date(row.start_timestamp).toLocaleString() : member.id);
        entry.append(heading);
        version('本机', member.local, entry);
        version('云端', member.remote, entry);
        panel.append(entry);
      }
    } else {
      version('本机', conflict.local);
      version('云端', conflict.remote);
      choose('采用本机版本', true, conflict);
      choose('采用云端版本', false, conflict);
    }
    container.prepend(panel);
  }
}
