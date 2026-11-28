export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapResult {
  x: number;
  y: number;
  snappedX: boolean;
  snappedY: boolean;
}

export interface PanBounds {
  min_x: number;
  max_x: number;
  min_y: number;
  max_y: number;
  damping?: number | undefined;
}

export interface PanCoordinates {
  x: number;
  y: number;
}

const SNAP_THRESHOLD_PX = 8;

/**
 * Axis-Aligned Bounding Box (AABB) Collision Detection
 */
export function checkAABBCollision(boxA: BoundingBox, boxB: BoundingBox): boolean {
  return (
    boxA.x < boxB.x + boxB.width &&
    boxA.x + boxA.width > boxB.x &&
    boxA.y < boxB.y + boxB.height &&
    boxA.y + boxA.height > boxB.y
  );
}

/**
 * Magnetic snap calculation:
 * Snaps target coordinates to reference coordinates/edges within threshold
 */
export function calculateMagneticSnap(
  target: BoundingBox,
  references: BoundingBox[],
  threshold: number = SNAP_THRESHOLD_PX
): SnapResult {
  let bestX = target.x;
  let bestY = target.y;
  let minDiffX = threshold + 1;
  let minDiffY = threshold + 1;
  let snappedX = false;
  let snappedY = false;

  const targetLeft = target.x;
  const targetRight = target.x + target.width;
  const targetTop = target.y;
  const targetBottom = target.y + target.height;

  for (const ref of references) {
    const refLeft = ref.x;
    const refRight = ref.x + ref.width;
    const refTop = ref.y;
    const refBottom = ref.y + ref.height;

    // X-axis snap points: left-to-left, left-to-right, right-to-left, right-to-right
    const xCandidates = [
      { candidateX: refLeft, diff: Math.abs(targetLeft - refLeft) },
      { candidateX: refRight, diff: Math.abs(targetLeft - refRight) },
      { candidateX: refLeft - target.width, diff: Math.abs(targetRight - refLeft) },
      { candidateX: refRight - target.width, diff: Math.abs(targetRight - refRight) }
    ];

    for (const cand of xCandidates) {
      if (cand.diff <= threshold && cand.diff < minDiffX) {
        minDiffX = cand.diff;
        bestX = cand.candidateX;
        snappedX = true;
      }
    }

    // Y-axis snap points: top-to-top, top-to-bottom, bottom-to-top, bottom-to-bottom
    const yCandidates = [
      { candidateY: refTop, diff: Math.abs(targetTop - refTop) },
      { candidateY: refBottom, diff: Math.abs(targetTop - refBottom) },
      { candidateY: refTop - target.height, diff: Math.abs(targetBottom - refTop) },
      { candidateY: refBottom - target.height, diff: Math.abs(targetBottom - refBottom) }
    ];

    for (const cand of yCandidates) {
      if (cand.diff <= threshold && cand.diff < minDiffY) {
        minDiffY = cand.diff;
        bestY = cand.candidateY;
        snappedY = true;
      }
    }
  }

  return {
    x: bestX,
    y: bestY,
    snappedX,
    snappedY
  };
}

/**
 * Viewport pan boundary clamping & damping algorithm (CANVAS_ENGINE_SPEC.md §2.4).
 * When applyDamping=true (active drag), applies elastic resistance beyond bounds;
 * when applyDamping=false (pointerup restitution), hard-clamps inside bounds.
 */
export function clampPanBounds(
  x: number,
  y: number,
  bounds: 'unlimited' | PanBounds,
  applyDamping: boolean = true
): PanCoordinates {
  if (bounds === 'unlimited') {
    return { x, y };
  }

  const damping = Math.min(1, Math.max(0, bounds.damping ?? 0.25));

  const clampAxis = (val: number, min: number, max: number): number => {
    if (val < min) {
      return applyDamping ? min - (min - val) * damping : min;
    }
    if (val > max) {
      return applyDamping ? max + (val - max) * damping : max;
    }
    return val;
  };

  return {
    x: clampAxis(x, bounds.min_x, bounds.max_x),
    y: clampAxis(y, bounds.min_y, bounds.max_y)
  };
}

export interface FlowGridItem {
  id: string;
  colSpan: number; // e.g. 1 to totalColumns
  rowSpan?: number;
}

export interface PlacedFlowItem {
  id: string;
  column: number;
  row: number;
  colSpan: number;
  rowSpan?: number;
}

/**
 * 48 or 96 column flow grid layout packing algorithm (honors colSpan & rowSpan)
 */
export function calculateFlowGridLayout(
  items: FlowGridItem[],
  totalColumns: 48 | 96 = 48
): PlacedFlowItem[] {
  const placed: PlacedFlowItem[] = [];
  const occupied: boolean[][] = [];

  const ensureRow = (rowIdx: number) => {
    while (occupied.length <= rowIdx) {
      occupied.push(new Array<boolean>(totalColumns).fill(false));
    }
  };

  const canPlace = (row: number, col: number, colSpan: number, rowSpan: number): boolean => {
    if (col + colSpan > totalColumns) return false;
    for (let r = row; r < row + rowSpan; r++) {
      ensureRow(r);
      for (let c = col; c < col + colSpan; c++) {
        if (occupied[r]![c]) return false;
      }
    }
    return true;
  };

  const markOccupied = (row: number, col: number, colSpan: number, rowSpan: number) => {
    for (let r = row; r < row + rowSpan; r++) {
      ensureRow(r);
      for (let c = col; c < col + colSpan; c++) {
        occupied[r]![c] = true;
      }
    }
  };

  let cursorRow = 0;
  let cursorCol = 0;

  for (const item of items) {
    const colSpan = Math.min(Math.max(1, item.colSpan), totalColumns);
    const rowSpan = item.rowSpan !== undefined ? Math.max(1, Math.floor(item.rowSpan)) : 1;

    let placedRow = cursorRow;
    let placedCol = cursorCol;

    // Scan forward from cursor for the first free slot that fits colSpan x rowSpan
    while (!canPlace(placedRow, placedCol, colSpan, rowSpan)) {
      placedCol++;
      if (placedCol + colSpan > totalColumns) {
        placedRow++;
        placedCol = 0;
      }
    }

    markOccupied(placedRow, placedCol, colSpan, rowSpan);

    const entry: PlacedFlowItem = {
      id: item.id,
      column: placedCol,
      row: placedRow,
      colSpan
    };
    if (item.rowSpan !== undefined) {
      entry.rowSpan = rowSpan;
    }
    placed.push(entry);

    cursorRow = placedRow;
    cursorCol = placedCol + colSpan;
    if (cursorCol >= totalColumns) {
      cursorRow++;
      cursorCol = 0;
    }
  }

  return placed;
}
