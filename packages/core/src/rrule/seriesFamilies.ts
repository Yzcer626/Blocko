import type { CalendarEvent } from '../models/event';

/** Combine links from before and after a move, including retired rows needed by undo. */
export function seriesFamilies(...snapshots: Iterable<CalendarEvent>[]): string[][] {
  const edges = new Map<string, Set<string>>();
  function neighbours(id: string) {
    let set = edges.get(id);
    if (!set) edges.set(id, set = new Set());
    return set;
  }
  for (const rows of snapshots) {
    for (const row of rows) {
      for (const linked of [row.recurrence?.parent_id, row.recurrence?.predecessor_id]) {
        if (!linked) continue;
        neighbours(linked).add(row.id);
        neighbours(row.id).add(linked);
      }
    }
  }
  const visited = new Set<string>();
  const families: string[][] = [];
  for (const id of edges.keys()) {
    if (visited.has(id)) continue;
    const stack = [id], family: string[] = [];
    while (stack.length) {
      const member = stack.pop()!;
      if (visited.has(member)) continue;
      visited.add(member);
      family.push(member);
      for (const linked of edges.get(member)!) stack.push(linked);
    }
    families.push(family.sort());
  }
  return families;
}
