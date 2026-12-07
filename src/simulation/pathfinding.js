import {
  ARENA_HALF_SIZE,
  GRID_CELL_SIZE,
  GRID_DIM,
  ROBOT_CLEARANCE,
} from './constants.js';
import { getElementVerticalSpan, pointIntersectsObstacle } from './environmentData.js';

const TOTAL_CELLS = GRID_DIM * GRID_DIM;
const _gScore = new Float32Array(TOTAL_CELLS);
const _cameFrom = new Int32Array(TOTAL_CELLS);
const _closed = new Uint8Array(TOTAL_CELLS);

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function worldToGrid(x, z) {
  const gx = clamp(Math.floor((x + ARENA_HALF_SIZE) / GRID_CELL_SIZE), 0, GRID_DIM - 1);
  const gz = clamp(Math.floor((z + ARENA_HALF_SIZE) / GRID_CELL_SIZE), 0, GRID_DIM - 1);
  return { gx, gz };
}

export function gridToWorld(gx, gz) {
  return {
    x: -ARENA_HALF_SIZE + (gx + 0.5) * GRID_CELL_SIZE,
    z: -ARENA_HALF_SIZE + (gz + 0.5) * GRID_CELL_SIZE,
  };
}

/**
 * Builds a Float32Array costmap of size GRID_DIM * GRID_DIM.
 * Value = Infinity for impassable cells (obstacles / inner hazard core),
 * > 1.0 for hazard safety buffers, 1.0 for normal traversable terrain.
 */
export function buildNavigationGrid(obstacles, hazards) {
  const costGrid = new Float32Array(GRID_DIM * GRID_DIM);
  costGrid.fill(1.0);

  for (let gz = 0; gz < GRID_DIM; gz++) {
    for (let gx = 0; gx < GRID_DIM; gx++) {
      const idx = gz * GRID_DIM + gx;
      const { x, z } = gridToWorld(gx, gz);

      // Keep inside irregular perimeter embankment (radius ~22.4m)
      if (
        Math.abs(x) > ARENA_HALF_SIZE - 0.7 ||
        Math.abs(z) > ARENA_HALF_SIZE - 0.7 ||
        Math.hypot(x * 0.96, z * 1.02) > 22.3
      ) {
        costGrid[idx] = Infinity;
        continue;
      }

      // Check obstacles with robot clearance
      let blocked = false;
      for (let i = 0; i < obstacles.length; i++) {
        if (pointIntersectsObstacle(x, z, obstacles[i], ROBOT_CLEARANCE)) {
          blocked = true;
          break;
        }
      }
      if (blocked) {
        costGrid[idx] = Infinity;
        continue;
      }

      // Check DETECTED hazards only (unknown hazards are discovered dynamically)
      for (let i = 0; i < hazards.length; i++) {
        const haz = hazards[i];
        if (!haz.detected) continue;
        const dist = Math.hypot(x - haz.x, z - haz.z);
        if (dist <= haz.radius + 0.65) {
          costGrid[idx] = Infinity;
          break;
        } else if (dist <= haz.radius + 1.8) {
          costGrid[idx] = Math.max(costGrid[idx], 7.0);
        }
      }
    }
  }

  return costGrid;
}

export function findNearestPassableCell(costGrid, gx, gz, maxRadius = 4) {
  if (Number.isFinite(costGrid[gz * GRID_DIM + gx])) {
    return { gx, gz };
  }
  let best = null;
  let bestDist = Infinity;
  for (let r = 1; r <= maxRadius; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = gx + dx;
        const nz = gz + dz;
        if (nx < 0 || nx >= GRID_DIM || nz < 0 || nz >= GRID_DIM) continue;
        if (Number.isFinite(costGrid[nz * GRID_DIM + nx])) {
          const d = dx * dx + dz * dz;
          if (d < bestDist) {
            bestDist = d;
            best = { gx: nx, gz: nz };
          }
        }
      }
    }
    if (best) return best;
  }
  return null;
}

function hasLineOfSight(costGrid, ax, az, bx, bz) {
  const steps = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 2;
  if (steps === 0) return true;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const gx = Math.round(ax + (bx - ax) * t);
    const gz = Math.round(az + (bz - az) * t);
    if (gx < 0 || gx >= GRID_DIM || gz < 0 || gz >= GRID_DIM) return false;
    const cost = costGrid[gz * GRID_DIM + gx];
    if (!Number.isFinite(cost) || cost > 2.5) return false;
  }
  return true;
}

function smoothGridPath(costGrid, gridPath) {
  if (gridPath.length <= 2) return gridPath;
  const smoothed = [gridPath[0]];
  let anchor = 0;
  while (anchor < gridPath.length - 1) {
    let farthest = anchor + 1;
    const maxProbe = Math.min(gridPath.length - 1, anchor + 18);
    for (let probe = maxProbe; probe > anchor + 1; probe--) {
      if (
        hasLineOfSight(
          costGrid,
          gridPath[anchor].gx,
          gridPath[anchor].gz,
          gridPath[probe].gx,
          gridPath[probe].gz
        )
      ) {
        farthest = probe;
        break;
      }
    }
    smoothed.push(gridPath[farthest]);
    anchor = farthest;
  }
  return smoothed;
}

const NEIGHBORS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/**
 * 8-connected A* pathfinder with octile heuristic and line-of-sight smoothing.
 * Returns array of world-space waypoints [{x, z}, ...] excluding start.
 */
export function findPathAStar(costGrid, startWorld, goalWorld) {
  const rawStart = worldToGrid(startWorld.x, startWorld.z);
  const rawGoal = worldToGrid(goalWorld.x, goalWorld.z);

  const start = findNearestPassableCell(costGrid, rawStart.gx, rawStart.gz, 8);
  const goal = findNearestPassableCell(costGrid, rawGoal.gx, rawGoal.gz, 8);
  if (!start || !goal) return [];
  if (start.gx === goal.gx && start.gz === goal.gz) {
    return [{ x: goalWorld.x, z: goalWorld.z }];
  }

  const total = GRID_DIM * GRID_DIM;
  _gScore.fill(Infinity);
  _cameFrom.fill(-1);
  _closed.fill(0);
  const gScore = _gScore;
  const cameFrom = _cameFrom;
  const closed = _closed;

  const startIdx = start.gz * GRID_DIM + start.gx;
  const goalIdx = goal.gz * GRID_DIM + goal.gx;
  gScore[startIdx] = 0;

  // Lightweight binary min-heap for fast A*
  const heapIdx = [];
  const heapF = [];

  const pushHeap = (idx, f) => {
    heapIdx.push(idx);
    heapF.push(f);
    let i = heapIdx.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] <= heapF[i]) break;
      [heapIdx[p], heapIdx[i]] = [heapIdx[i], heapIdx[p]];
      [heapF[p], heapF[i]] = [heapF[i], heapF[p]];
      i = p;
    }
  };

  const popHeap = () => {
    const top = heapIdx[0];
    const lastIdx = heapIdx.pop();
    const lastF = heapF.pop();
    if (heapIdx.length > 0) {
      heapIdx[0] = lastIdx;
      heapF[0] = lastF;
      let i = 0;
      const n = heapIdx.length;
      while (true) {
        let smallest = i;
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        if (l < n && heapF[l] < heapF[smallest]) smallest = l;
        if (r < n && heapF[r] < heapF[smallest]) smallest = r;
        if (smallest === i) break;
        [heapIdx[i], heapIdx[smallest]] = [heapIdx[smallest], heapIdx[i]];
        [heapF[i], heapF[smallest]] = [heapF[smallest], heapF[i]];
        i = smallest;
      }
    }
    return top;
  };

  const heuristic = (gx, gz) => {
    const dx = Math.abs(gx - goal.gx);
    const dz = Math.abs(gz - goal.gz);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };

  pushHeap(startIdx, heuristic(start.gx, start.gz));

  let found = false;
  while (heapIdx.length > 0) {
    const currIdx = popHeap();
    if (closed[currIdx]) continue;
    if (currIdx === goalIdx) {
      found = true;
      break;
    }
    closed[currIdx] = 1;

    const cx = currIdx % GRID_DIM;
    const cz = (currIdx / GRID_DIM) | 0;

    for (let k = 0; k < NEIGHBORS.length; k++) {
      const [dx, dz, stepDist] = NEIGHBORS[k];
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nx >= GRID_DIM || nz < 0 || nz >= GRID_DIM) continue;

      const nIdx = nz * GRID_DIM + nx;
      if (closed[nIdx]) continue;

      const cellCost = costGrid[nIdx];
      if (!Number.isFinite(cellCost)) continue;

      // Prevent diagonal corner cutting across blocked cardinal cells
      if (dx !== 0 && dz !== 0) {
        const c1 = costGrid[cz * GRID_DIM + nx];
        const c2 = costGrid[nz * GRID_DIM + cx];
        if (!Number.isFinite(c1) || !Number.isFinite(c2)) continue;
      }

      const tentativeG = gScore[currIdx] + stepDist * cellCost;
      if (tentativeG < gScore[nIdx]) {
        gScore[nIdx] = tentativeG;
        cameFrom[nIdx] = currIdx;
        pushHeap(nIdx, tentativeG + heuristic(nx, nz));
      }
    }
  }

  if (!found) return [];

  const gridPath = [];
  let trace = goalIdx;
  while (trace !== -1) {
    gridPath.push({ gx: trace % GRID_DIM, gz: (trace / GRID_DIM) | 0 });
    if (trace === startIdx) break;
    trace = cameFrom[trace];
  }
  gridPath.reverse();

  const smoothed = smoothGridPath(costGrid, gridPath);
  // Skip index 0 (start cell) and map to world coordinates
  const waypoints = smoothed.slice(1).map((cell) => gridToWorld(cell.gx, cell.gz));
  return waypoints;
}

/**
 * Static grid of tall ground-level walls/rubble (blocks sensor line-of-sight).
 * Overhead fallen slabs (baseY >= 1.1) do NOT block ground-level sensor rays underneath.
 */
export function buildWallOcclusionGrid(obstacles) {
  const grid = new Uint8Array(TOTAL_CELLS);
  for (let gz = 0; gz < GRID_DIM; gz++) {
    for (let gx = 0; gx < GRID_DIM; gx++) {
      const { x, z } = gridToWorld(gx, gz);
      for (let i = 0; i < obstacles.length; i++) {
        const el = obstacles[i];
        if (el.visualOnly) continue;
        const span = getElementVerticalSpan(x, z, el, 0.05);
        if (span && span.bottomY < 0.8 && span.topY > 1.0) {
          grid[gz * GRID_DIM + gx] = 1;
          break;
        }
      }
    }
  }
  return grid;
}

export function hasSensorLineOfSight(wallGrid, ax, az, bx, bz) {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.ceil(dist / 0.5);
  if (steps <= 1) return true;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const wx = ax + (bx - ax) * t;
    const wz = az + (bz - az) * t;
    const g = worldToGrid(wx, wz);
    if (wallGrid[g.gz * GRID_DIM + g.gx] === 1) return false;
  }
  return true;
}

export function raycastNavGridDistance(costGrid, ox, oz, angle, maxDist = 12.0) {
  const dirX = Math.sin(angle);
  const dirZ = Math.cos(angle);
  for (let d = 0.65; d <= maxDist; d += 0.35) {
    const px = ox + dirX * d;
    const pz = oz + dirZ * d;
    if (Math.abs(px) >= ARENA_HALF_SIZE - 0.6 || Math.abs(pz) >= ARENA_HALF_SIZE - 0.6) {
      return d;
    }
    const g = worldToGrid(px, pz);
    if (!Number.isFinite(costGrid[g.gz * GRID_DIM + g.gx])) {
      return d;
    }
  }
  return maxDist;
}
