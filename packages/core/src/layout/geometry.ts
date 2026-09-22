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
 * Snaps target coordinates to reference coordinates/edges within 8px threshold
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
}

/**
 * 48 or 96 column flow grid layout packing algorithm
 */
export function calculateFlowGridLayout(
  items: FlowGridItem[],
  totalColumns: 48 | 96 = 48
): PlacedFlowItem[] {
  const placed: PlacedFlowItem[] = [];
  let currentRow = 0;
  let currentCol = 0;

  for (const item of items) {
    const colSpan = Math.min(Math.max(1, item.colSpan), totalColumns);

    // If current row cannot fit the column span, wrap to the next row
    if (currentCol + colSpan > totalColumns) {
      currentRow++;
      currentCol = 0;
    }

    placed.push({
      id: item.id,
      column: currentCol,
      row: currentRow,
      colSpan
    });

    currentCol += colSpan;
    if (currentCol >= totalColumns) {
      currentRow++;
      currentCol = 0;
    }
  }

  return placed;
}
