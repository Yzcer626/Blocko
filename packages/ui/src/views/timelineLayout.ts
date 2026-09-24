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
 * Dynamically splits concurrent events into side-by-side columns
 */
export function layoutOverlappingTimeline(events: TimelineEventItem[]): ColumnAllocatedItem[] {
  if (events.length === 0) return [];

  // Sort primarily by startMinute, secondarily by duration descending
  const sorted = [...events].sort((a, b) => {
    if (a.startMinute !== b.startMinute) {
      return a.startMinute - b.startMinute;
    }
    return (b.endMinute - b.startMinute) - (a.endMinute - a.startMinute);
  });

  // Group into overlapping clusters
  const clusters: TimelineEventItem[][] = [];
  let currentCluster: TimelineEventItem[] = [];
  let clusterEnd = -1;

  for (const event of sorted) {
    if (currentCluster.length === 0) {
      currentCluster.push(event);
      clusterEnd = event.endMinute;
    } else {
      if (event.startMinute < clusterEnd) {
        // Overlaps with current cluster
        currentCluster.push(event);
        clusterEnd = Math.max(clusterEnd, event.endMinute);
      } else {
        // New disjoint cluster
        clusters.push(currentCluster);
        currentCluster = [event];
        clusterEnd = event.endMinute;
      }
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
    const columns: number[] = []; // tracks the endMinute of event in column i
    const allocatedInCluster: { event: TimelineEventItem; col: number }[] = [];

    for (const ev of cluster) {
      let placedCol = -1;
      for (let i = 0; i < columns.length; i++) {
        const colEnd = columns[i];
        if (colEnd !== undefined && ev.startMinute >= colEnd) {
          columns[i] = ev.endMinute;
          placedCol = i;
          break;
        }
      }
      if (placedCol === -1) {
        placedCol = columns.length;
        columns.push(ev.endMinute);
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
