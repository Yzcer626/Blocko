export interface TimelineEventItem {
  id: string;
  title: string;
  startMinute: number; // 0 to 1440
  endMinute: number;   // 0 to 1440
}

export interface ColumnAllocatedItem extends TimelineEventItem {
  columnIndex: number;
  totalColumns: number;
  clusterId?: string;
}

/**
 * Adaptive overlapping column allocation algorithm:
 * Dynamically splits concurrent events (including zero-duration milestones) into side-by-side columns
 */
export function layoutOverlappingTimeline(events: TimelineEventItem[]): ColumnAllocatedItem[] {
  if (events.length === 0) return [];

  // Normalize and clamp coordinates into [0, 1440] with endMinute >= startMinute
  const normalized = events.map(ev => {
    const clampedStart = Math.max(0, Math.min(1440, ev.startMinute));
    const clampedEnd = Math.max(clampedStart, Math.min(1440, ev.endMinute));
    return {
      ...ev,
      startMinute: clampedStart,
      endMinute: clampedEnd
    };
  });

  // Sort primarily by startMinute ascending, secondarily by duration descending
  const sorted = [...normalized].sort((a, b) => {
    if (a.startMinute !== b.startMinute) {
      return a.startMinute - b.startMinute;
    }
    return (b.endMinute - b.startMinute) - (a.endMinute - a.startMinute);
  });

  // Group into overlapping connected-component clusters
  const clusters: TimelineEventItem[][] = [];
  let currentCluster: TimelineEventItem[] = [];
  let clusterEnd = -Infinity;
  let clusterHasZeroPointAtEnd = false;

  for (const event of sorted) {
    const isZeroPoint = event.startMinute === event.endMinute;
    const overlapsCluster =
      currentCluster.length === 0 ||
      event.startMinute < clusterEnd ||
      (isZeroPoint && clusterHasZeroPointAtEnd && event.startMinute === clusterEnd);

    if (overlapsCluster) {
      currentCluster.push(event);
      if (event.endMinute > clusterEnd) {
        clusterEnd = event.endMinute;
        clusterHasZeroPointAtEnd = isZeroPoint;
      } else if (event.endMinute === clusterEnd && isZeroPoint) {
        clusterHasZeroPointAtEnd = true;
      }
    } else {
      clusters.push(currentCluster);
      currentCluster = [event];
      clusterEnd = event.endMinute;
      clusterHasZeroPointAtEnd = isZeroPoint;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  // Allocate columns for each cluster using greedy coloring
  const result: ColumnAllocatedItem[] = [];

  for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
    const cluster = clusters[cIdx]!;
    const clusterId = `cluster_${cluster[0]?.startMinute ?? 0}_${cIdx}`;
    const columns: Array<{ endMinute: number; isZeroPoint: boolean }> = [];
    const allocatedInCluster: { event: TimelineEventItem; col: number }[] = [];

    for (const ev of cluster) {
      const isZeroPoint = ev.startMinute === ev.endMinute;
      let placedCol = -1;

      for (let i = 0; i < columns.length; i++) {
        const col = columns[i]!;
        const canReuse =
          isZeroPoint && col.isZeroPoint
            ? col.endMinute < ev.startMinute
            : col.endMinute <= ev.startMinute;
        if (canReuse) {
          columns[i] = { endMinute: ev.endMinute, isZeroPoint };
          placedCol = i;
          break;
        }
      }
      if (placedCol === -1) {
        placedCol = columns.length;
        columns.push({ endMinute: ev.endMinute, isZeroPoint });
      }
      allocatedInCluster.push({ event: ev, col: placedCol });
    }

    const totalColumns = columns.length;
    for (const item of allocatedInCluster) {
      result.push({
        ...item.event,
        columnIndex: item.col,
        totalColumns,
        clusterId
      });
    }
  }

  return result;
}
