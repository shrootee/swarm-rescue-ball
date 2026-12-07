import {
  ARENA_HALF_SIZE,
  RESCUE_BASE,
  ROBOT_HEIGHT_CLEARANCE,
} from './constants.js';

/**
 * Deterministic irregular earthquake disaster terrain elevation.
 * Includes craters, rubble swells, and flattened staging tarmac at Rescue Base.
 */
export function getTerrainHeight(x, z) {
  const dxBase = x - RESCUE_BASE.x;
  const dzBase = z - RESCUE_BASE.z;
  const distBase = Math.hypot(dxBase, dzBase);
  const baseFlatten = Math.min(1, Math.max(0, (distBase - 3.6) / 3.2));

  // Keep primary under-slab passage floor fairly even so clearance math matches visual gap
  const inWestPassage = x > -13.5 && x < -7.5 && z > -6.5 && z < 4.0;
  const passageFlatten = inWestPassage ? 0.25 : 1.0;

  // Multi-frequency uneven earthquake earth & rubble mounds
  const h1 = Math.sin(x * 0.18 + 0.4) * Math.cos(z * 0.16 - 0.3) * 0.26;
  const h2 = Math.sin((x - z) * 0.34) * 0.11;
  const h3 = Math.cos(x * 0.62 + z * 0.51) * 0.05;

  // Subtle localized craters from structural impacts
  const c1 = Math.exp(-((x - 2.5) ** 2 + (z + 6.5) ** 2) / 9.0) * -0.28;
  const c2 = Math.exp(-((x + 4.0) ** 2 + (z - 9.0) ** 2) / 11.0) * -0.22;

  // Organic outer embankment rise near irregular boundary
  const radial = Math.hypot(x * 0.96, z * 1.02);
  const edgeRise = radial > 21.5 ? (radial - 21.5) * 0.22 : 0;

  return (h1 + h2 + h3 + c1 + c2) * baseFlatten * passageFlatten + edgeRise;
}

export function getTerrainSlope(x, z) {
  const eps = 0.4;
  const dx = (getTerrainHeight(x + eps, z) - getTerrainHeight(x - eps, z)) / (2 * eps);
  const dz = (getTerrainHeight(x, z + eps) - getTerrainHeight(x, z - eps)) / (2 * eps);
  return Math.hypot(dx, dz);
}

/**
 * Computes local coordinates and vertical span of a 3D obstacle element at (px, pz).
 * Returns null if (px, pz) is outside the horizontal footprint (+ padding).
 */
export function getElementVerticalSpan(px, pz, el, padding = 0) {
  const dx = px - el.x;
  const dz = pz - el.z;
  const maxReach = (el.width + el.depth) * 0.5 + padding;
  if (Math.abs(dx) > maxReach || Math.abs(dz) > maxReach) {
    return null;
  }

  const cos = Math.cos(-el.rotationY);
  const sin = Math.sin(-el.rotationY);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  const halfW = el.width * 0.5 + padding;
  const halfD = el.depth * 0.5 + padding;

  if (Math.abs(localX) > halfW || Math.abs(localZ) > halfD) {
    return null;
  }

  const clampedX = Math.max(-el.width * 0.5, Math.min(el.width * 0.5, localX));
  const clampedZ = Math.max(-el.depth * 0.5, Math.min(el.depth * 0.5, localZ));
  const bottomY =
    (el.baseY || 0) +
    clampedX * (el.tiltLocalX || 0) +
    clampedZ * (el.tiltLocalZ || 0);
  const topY = bottomY + el.height;

  return { localX, localZ, bottomY, topY };
}

/**
 * Checks if a robot of height ROBOT_HEIGHT_CLEARANCE is blocked horizontally at (px, pz).
 */
export function pointIntersectsObstacle(px, pz, el, padding = 0) {
  if (el.visualOnly) return false;
  const span = getElementVerticalSpan(px, pz, el, padding);
  if (!span) return false;
  return span.bottomY < ROBOT_HEIGHT_CLEARANCE && span.topY > 0.12;
}

/**
 * Inspects overhead clearance at (px, pz). Returns { underSlab, minClearance, slabLabel }.
 */
export function inspectOverheadClearance(px, pz, obstacles) {
  let minClearance = Infinity;
  let slabLabel = null;
  for (let i = 0; i < obstacles.length; i++) {
    const el = obstacles[i];
    if (el.visualOnly || (el.baseY || 0) <= 0.1) continue;
    const span = getElementVerticalSpan(px, pz, el, 0.15);
    if (span && span.bottomY >= ROBOT_HEIGHT_CLEARANCE && span.bottomY < minClearance) {
      minClearance = span.bottomY;
      slabLabel = el.label || el.zone;
    }
  }
  return {
    underSlab: Number.isFinite(minClearance),
    minClearance: Number.isFinite(minClearance) ? minClearance : null,
    slabLabel,
  };
}

/**
 * Resolves 3D clearance-aware circle vs oriented-box collision in XZ plane.
 */
export function resolveObstacleCollision(px, pz, radius, el) {
  if (el.visualOnly) return { x: px, z: pz, collided: false };

  const dx = px - el.x;
  const dz = pz - el.z;
  const cos = Math.cos(-el.rotationY);
  const sin = Math.sin(-el.rotationY);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;

  const halfW = el.width * 0.5;
  const halfD = el.depth * 0.5;

  const closestX = Math.max(-halfW, Math.min(halfW, localX));
  const closestZ = Math.max(-halfD, Math.min(halfD, localZ));

  const distX = localX - closestX;
  const distZ = localZ - closestZ;
  const distSq = distX * distX + distZ * distZ;

  if (distSq >= radius * radius) {
    return { x: px, z: pz, collided: false };
  }

  // Check vertical clearance at closest point on the obstacle
  const bottomY =
    (el.baseY || 0) +
    closestX * (el.tiltLocalX || 0) +
    closestZ * (el.tiltLocalZ || 0);
  const topY = bottomY + el.height;
  if (bottomY >= ROBOT_HEIGHT_CLEARANCE || topY <= 0.12) {
    return { x: px, z: pz, collided: false };
  }

  let pushLocalX = 0;
  let pushLocalZ = 0;

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const overlap = radius - dist;
    pushLocalX = (distX / dist) * overlap;
    pushLocalZ = (distZ / dist) * overlap;
  } else {
    const penX = halfW - Math.abs(localX);
    const penZ = halfD - Math.abs(localZ);
    if (penX < penZ) {
      pushLocalX = (localX >= 0 ? 1 : -1) * (penX + radius);
    } else {
      pushLocalZ = (localZ >= 0 ? 1 : -1) * (penZ + radius);
    }
  }

  const invCos = Math.cos(el.rotationY);
  const invSin = Math.sin(el.rotationY);
  return {
    x: px + (pushLocalX * invCos - pushLocalZ * invSin),
    z: pz + (pushLocalX * invSin + pushLocalZ * invCos),
    collided: true,
  };
}

/**
 * Raycasts horizontally from (ox, oz) along `angle` up to `maxDist` against obstacles & perimeter.
 * Used for real-time onboard camera obstacle distance HUD overlays.
 */
export function raycastObstacleDistance(ox, oz, angle, obstacles, maxDist = 12.0) {
  const dirX = Math.sin(angle);
  const dirZ = Math.cos(angle);
  const step = 0.25;

  for (let d = 0.6; d <= maxDist; d += step) {
    const px = ox + dirX * d;
    const pz = oz + dirZ * d;
    if (Math.abs(px) >= ARENA_HALF_SIZE - 0.6 || Math.abs(pz) >= ARENA_HALF_SIZE - 0.6) {
      return d;
    }
    for (let i = 0; i < obstacles.length; i++) {
      if (pointIntersectsObstacle(px, pz, obstacles[i], 0.08)) {
        return d;
      }
    }
  }
  return maxDist;
}

/**
 * Irregular, realistic earthquake disaster training site:
 * - Collapsed residential wing with accessible under-slab passage (Zone A)
 * - Fractured brick rowhouse with broken doorway & wooden rafters (Zone B)
 * - Pancaked apartment slabs & rebar columns (Zone C)
 * - Damaged industrial workshop & pipes (Zone D)
 * - Irregular rubble mounds & fractured concrete embankments
 */
export function createDisasterObstacles() {
  const items = [
    // =========================================================================
    // ZONE A (West): Collapsed Residential Building with Under-Slab Passage
    // Accessible 1.65m-1.95m passage beneath tilted roof slab along West corridor
    // =========================================================================
    {
      id: 'resA-west-wall',
      zone: 'Collapsed Residence A',
      kind: 'brick_wall',
      x: -13.0,
      z: -1.4,
      width: 0.7,
      depth: 7.4,
      baseY: 0,
      height: 2.2,
      rotationY: 0.05,
      label: 'Fractured Brick Load Wall',
    },
    {
      id: 'resA-east-wall-n',
      zone: 'Collapsed Residence A',
      kind: 'brick_wall',
      x: -7.9,
      z: 1.5,
      width: 0.7,
      depth: 2.8,
      baseY: 0,
      height: 1.65,
      rotationY: -0.06,
      label: 'Cracked Partition Wall',
    },
    {
      id: 'resA-east-wall-s',
      zone: 'Collapsed Residence A',
      kind: 'brick_wall',
      x: -8.1,
      z: -3.5,
      width: 0.7,
      depth: 2.4,
      baseY: 0,
      height: 1.55,
      rotationY: -0.08,
      label: 'Broken Window Pier',
    },
    {
      id: 'resA-entry-pier',
      zone: 'Collapsed Residence A',
      kind: 'pillar',
      x: -9.3,
      z: -4.9,
      width: 0.9,
      depth: 0.9,
      baseY: 0,
      height: 1.8,
      rotationY: 0.25,
      label: 'Partially Blocked Door Pier',
    },
    {
      id: 'resA-rubble-east',
      zone: 'Collapsed Residence A',
      kind: 'rubble_mound',
      x: -8.8,
      z: -0.8,
      width: 1.9,
      depth: 2.6,
      baseY: 0,
      height: 1.1,
      rotationY: 0.4,
      label: 'Collapsed Masonry Heap',
    },
    {
      id: 'resA-fallen-roof-slab',
      zone: 'Collapsed Residence A',
      kind: 'fallen_slab',
      x: -10.5,
      z: -1.2,
      width: 6.4,
      depth: 7.6,
      // Propped at 1.95m on West wall, sloping down to ~0.48m on East side!
      // West corridor (x ~ -12.2 to -10.0) has 1.45m-1.95m clearance -> PASSABLE!
      // East side (x > -9.2) drops below 1.15m -> IMPASSABLE!
      baseY: 1.32,
      height: 0.44,
      tiltLocalX: -0.24,
      tiltLocalZ: 0.02,
      rotationY: 0.04,
      hasRebar: true,
      label: 'Fallen Concrete Roof Slab',
    },
    {
      id: 'resA-timber-beam',
      zone: 'Collapsed Residence A',
      kind: 'wooden_beam',
      x: -11.9,
      z: -4.6,
      width: 2.6,
      depth: 0.24,
      baseY: 1.72,
      height: 0.24,
      tiltLocalX: -0.18,
      rotationY: 0.28,
      label: 'Fallen Roof Rafter',
    },
    {
      id: 'resA-pipe-debris',
      zone: 'Collapsed Residence A',
      kind: 'pipe',
      x: -12.3,
      z: 0.6,
      width: 0.35,
      depth: 2.8,
      baseY: 0,
      height: 0.35,
      rotationY: 0.12,
      label: 'Ruptured Conduit Pipe',
    },
    {
      id: 'resA-rear-debris',
      zone: 'Collapsed Residence A',
      kind: 'rubble_mound',
      x: -9.0,
      z: 3.1,
      width: 1.8,
      depth: 1.5,
      baseY: 0,
      height: 1.25,
      rotationY: -0.35,
      label: 'Rear Exit Debris',
    },

    // =========================================================================
    // ZONE B (North): Fractured Brick Rowhouse & Broken Doorway
    // =========================================================================
    {
      id: 'resB-front-left',
      zone: 'Brick Rowhouse B',
      kind: 'brick_wall',
      x: -4.0,
      z: 10.6,
      width: 4.0,
      depth: 0.65,
      baseY: 0,
      height: 2.5,
      rotationY: 0.16,
      label: 'Rowhouse Front Facade (W)',
    },
    {
      id: 'resB-front-right',
      zone: 'Brick Rowhouse B',
      kind: 'brick_wall',
      x: 2.4,
      z: 11.5,
      width: 3.8,
      depth: 0.65,
      baseY: 0,
      height: 2.3,
      rotationY: 0.14,
      label: 'Rowhouse Front Facade (E)',
    },
    {
      id: 'resB-door-lintel',
      zone: 'Brick Rowhouse B',
      kind: 'door_lintel',
      x: -0.8,
      z: 11.05,
      width: 2.4,
      depth: 0.85,
      baseY: 1.72,
      height: 0.48,
      tiltLocalX: -0.05,
      rotationY: 0.15,
      label: 'Cracked Doorway Lintel',
    },
    {
      id: 'resB-side-wall',
      zone: 'Brick Rowhouse B',
      kind: 'brick_wall',
      x: 4.0,
      z: 14.5,
      width: 0.65,
      depth: 5.8,
      baseY: 0,
      height: 2.7,
      rotationY: -0.1,
      label: 'Rowhouse Gable Wall',
    },
    {
      id: 'resB-back-slab',
      zone: 'Brick Rowhouse B',
      kind: 'fallen_slab',
      x: -0.6,
      z: 15.2,
      width: 6.2,
      depth: 4.6,
      baseY: 1.1,
      height: 0.4,
      tiltLocalZ: -0.22,
      rotationY: 0.14,
      hasRebar: true,
      label: 'Collapsed Second-Story Floor',
    },
    {
      id: 'resB-timber-pile',
      zone: 'Brick Rowhouse B',
      kind: 'wooden_beam',
      x: -4.8,
      z: 14.2,
      width: 3.4,
      depth: 0.35,
      baseY: 0.15,
      height: 0.45,
      rotationY: -0.65,
      label: 'Splintered Floor Joists',
    },

    // =========================================================================
    // ZONE C (East / NE): Pancaked Apartment Block & Rebar Columns
    // =========================================================================
    {
      id: 'aptC-core-wall',
      zone: 'Pancaked Block C',
      kind: 'concrete_wall',
      x: 11.5,
      z: 6.5,
      width: 5.8,
      depth: 0.85,
      baseY: 0,
      height: 3.2,
      rotationY: -0.28,
      label: 'Sheared Elevator Core Wall',
    },
    {
      id: 'aptC-pillar-1',
      zone: 'Pancaked Block C',
      kind: 'pillar',
      x: 8.6,
      z: 1.8,
      width: 0.9,
      depth: 0.9,
      baseY: 0,
      height: 2.2,
      rotationY: 0.15,
      label: 'Buckled Concrete Column',
    },
    {
      id: 'aptC-pillar-2',
      zone: 'Pancaked Block C',
      kind: 'pillar',
      x: 13.6,
      z: 2.6,
      width: 0.95,
      depth: 0.95,
      baseY: 0,
      height: 2.1,
      rotationY: -0.2,
      label: 'Cracked Support Column',
    },
    {
      id: 'aptC-overhang-slab',
      zone: 'Pancaked Block C',
      kind: 'fallen_slab',
      x: 11.1,
      z: 2.4,
      width: 6.6,
      depth: 4.5,
      baseY: 1.62,
      height: 0.45,
      tiltLocalZ: 0.16,
      rotationY: -0.22,
      hasRebar: true,
      label: 'Pancaked Floor Deck (Passable Gap)',
    },
    {
      id: 'aptC-rubble-north',
      zone: 'Pancaked Block C',
      kind: 'rubble_mound',
      x: 15.2,
      z: 9.8,
      width: 3.8,
      depth: 3.1,
      baseY: 0,
      height: 1.55,
      rotationY: 0.55,
      label: 'Apartment Collapse Talus',
    },
    {
      id: 'aptC-rebar-tangle',
      zone: 'Pancaked Block C',
      kind: 'rebar_cluster',
      x: 7.4,
      z: 8.8,
      width: 2.2,
      depth: 1.8,
      baseY: 0,
      height: 1.1,
      rotationY: 0.72,
      label: 'Twisted Rebar & Concrete Chunks',
    },

    // =========================================================================
    // ZONE D (South-East): Damaged Workshop, Pipes & Leaning Roof Panel
    // =========================================================================
    {
      id: 'shopD-wall-1',
      zone: 'Industrial Ruins D',
      kind: 'concrete_wall',
      x: 12.0,
      z: -11.5,
      width: 5.5,
      depth: 0.75,
      baseY: 0,
      height: 2.4,
      rotationY: 0.34,
      label: 'Shattered Cinder Workshop Wall',
    },
    {
      id: 'shopD-wall-2',
      zone: 'Industrial Ruins D',
      kind: 'brick_wall',
      x: 15.5,
      z: -7.6,
      width: 0.7,
      depth: 4.8,
      baseY: 0,
      height: 2.1,
      rotationY: 0.28,
      label: 'Collapsed Annex Wall',
    },
    {
      id: 'shopD-leaning-slab',
      zone: 'Industrial Ruins D',
      kind: 'fallen_slab',
      x: 12.2,
      z: -8.2,
      width: 5.4,
      depth: 4.4,
      baseY: 1.25,
      height: 0.38,
      tiltLocalX: 0.24,
      rotationY: 0.31,
      hasRebar: true,
      label: 'Leaning Workshop Roof Slab',
    },
    {
      id: 'shopD-pipes',
      zone: 'Industrial Ruins D',
      kind: 'pipe',
      x: 7.8,
      z: -14.8,
      width: 4.2,
      depth: 0.9,
      baseY: 0,
      height: 0.85,
      rotationY: -0.42,
      label: 'Broken Utility Mains',
    },

    // =========================================================================
    // CENTRAL STREET & SCATTERED EARTHQUAKE DEBRIS (Irregular, non-grid)
    // =========================================================================
    {
      id: 'street-slab-1',
      zone: 'Damaged Roadway',
      kind: 'fallen_slab',
      x: -2.2,
      z: -3.2,
      width: 3.2,
      depth: 2.2,
      baseY: 0.15,
      height: 0.45,
      tiltLocalX: 0.18,
      rotationY: -0.52,
      hasRebar: true,
      label: 'Heaved Roadway Slab',
    },
    {
      id: 'street-rubble-2',
      zone: 'Damaged Roadway',
      kind: 'rubble_mound',
      x: 3.4,
      z: -7.8,
      width: 2.6,
      depth: 2.1,
      baseY: 0,
      height: 1.2,
      rotationY: 0.88,
      label: 'Shattered Masonry Mound',
    },
    {
      id: 'street-beam-3',
      zone: 'Central Ruins',
      kind: 'wooden_beam',
      x: -3.8,
      z: 3.6,
      width: 3.8,
      depth: 0.42,
      baseY: 0,
      height: 0.52,
      rotationY: 0.62,
      label: 'Toppled Timber Truss',
    },
    {
      id: 'sw-debris-1',
      zone: 'South-West Margin',
      kind: 'rubble_mound',
      x: -7.8,
      z: -14.2,
      width: 3.1,
      depth: 2.5,
      baseY: 0,
      height: 1.3,
      rotationY: -0.45,
      label: 'Culvert Collapse Debris',
    },
    {
      id: 'nw-rubble-corner',
      zone: 'North-West Margin',
      kind: 'rubble_mound',
      x: -14.8,
      z: 12.6,
      width: 3.8,
      depth: 3.2,
      baseY: 0,
      height: 1.6,
      rotationY: 0.35,
      label: 'Collapsed Shed Ruins',
    },
  ];

  // Add organic irregular earth/rubble boundary berms instead of a clean square wall
  const bermCount = 28;
  for (let i = 0; i < bermCount; i++) {
    const angle = (i / bermCount) * Math.PI * 2;
    const jitterR = 22.8 + Math.sin(i * 2.7) * 0.9;
    const bx = Math.cos(angle) * jitterR;
    const bz = Math.sin(angle) * jitterR;
    // Leave slightly lower rubble near Rescue Base staging corner
    if (bx < -14 && bz < -14) continue;
    items.push({
      id: `berm-${i}`,
      zone: 'Site Perimeter',
      kind: i % 3 === 0 ? 'concrete_wall' : 'rubble_mound',
      x: bx,
      z: bz,
      width: 3.8 + (i % 3) * 0.9,
      depth: 2.2 + ((i + 1) % 2) * 0.8,
      baseY: 0,
      height: 1.4 + (i % 4) * 0.35,
      rotationY: angle + Math.PI / 2 + Math.sin(i) * 0.25,
      label: 'Perimeter Rubble Berm',
    });
  }

  return items;
}

/**
 * Irregular broken asphalt roadway segments across the disaster training site.
 */
export const DAMAGED_ROADS = [
  { id: 'road-main-1', x: -5.5, z: -6.2, width: 22, depth: 4.2, rotationY: 0.14 },
  { id: 'road-main-2', x: 8.5, z: -4.2, width: 18, depth: 4.0, rotationY: -0.09 },
  { id: 'road-cross-1', x: 2.6, z: 3.5, width: 4.1, depth: 24, rotationY: -0.11 },
];

export function createHazardsForScenario(scenarioId) {
  const baseHazards = [
    {
      id: 'HAZ-01',
      type: 'CHEMICAL_LEAK',
      label: 'Corrosive Chemical Drum Leak',
      x: -4.8,
      z: -9.8,
      radius: 2.9,
      severity: 'HIGH',
      detected: false,
      detectedBy: null,
      detectedAt: null,
    },
    {
      id: 'HAZ-02',
      type: 'ELECTRICAL_ARC',
      label: 'Downed High-Voltage Line',
      x: 6.4,
      z: -2.2,
      radius: 2.8,
      severity: 'CRITICAL',
      detected: false,
      detectedBy: null,
      detectedAt: null,
    },
    {
      id: 'HAZ-03',
      type: 'THERMAL_FIRE',
      label: 'Ruptured Gas Thermal Pocket',
      x: 6.8,
      z: 12.2,
      radius: 3.0,
      severity: 'HIGH',
      detected: false,
      detectedBy: null,
      detectedAt: null,
    },
    {
      id: 'HAZ-04',
      type: 'UNSTABLE_COLLAPSE',
      label: 'Unstable Masonry Void',
      x: -14.2,
      z: 6.8,
      radius: 2.5,
      severity: 'MEDIUM',
      detected: false,
      detectedBy: null,
      detectedAt: null,
    },
  ];

  if (scenarioId === 'HAZARD_AVOIDANCE') {
    baseHazards.push({
      id: 'HAZ-05',
      type: 'THERMAL_FIRE',
      label: 'Active Roadway Gas Flare',
      x: -11.4,
      z: -11.4,
      radius: 3.1,
      severity: 'CRITICAL',
      detected: false,
      detectedBy: null,
      detectedAt: null,
    });
  }

  return baseHazards;
}

export function createSurvivorsForScenario(scenarioId) {
  // Primary trapped survivor right inside Zone A's dark under-slab passage!
  const underSlabSurvivor = {
    id: 'SURV-01',
    label: 'Survivor Alpha (Under Fallen Roof Slab)',
    x: -11.1,
    z: 0.4,
    vitals: 'TRAPPED UNDER SLAB — 104 BPM',
    priority: 'CRITICAL',
    underSlab: true,
    detected: false,
    detectedBy: null,
    detectedAt: null,
  };

  const otherSurvivors = [
    {
      id: 'SURV-02',
      label: 'Survivor Bravo (Brick Rowhouse B)',
      x: -0.9,
      z: 13.8,
      vitals: 'WEAK PULSE — 116 BPM',
      priority: 'CRITICAL',
      detected: false,
      detectedBy: null,
      detectedAt: null,
    },
    {
      id: 'SURV-03',
      label: 'Survivor Charlie (Pancaked Block C)',
      x: 11.4,
      z: 3.1,
      vitals: 'CONSCIOUS — 88 BPM',
      priority: 'HIGH',
      detected: false,
      detectedBy: null,
      detectedAt: null,
    },
    {
      id: 'SURV-04',
      label: 'Survivor Delta (Workshop Ruins D)',
      x: 10.6,
      z: -9.0,
      vitals: 'PINNED — 108 BPM',
      priority: 'HIGH',
      detected: false,
      detectedBy: null,
      detectedAt: null,
    },
    {
      id: 'SURV-05',
      label: 'Survivor Echo (South Road Crater)',
      x: 1.8,
      z: -16.8,
      vitals: 'STABLE — 86 BPM',
      priority: 'MEDIUM',
      detected: false,
      detectedBy: null,
      detectedAt: null,
    },
  ];

  const list = [underSlabSurvivor, ...otherSurvivors];

  if (scenarioId === 'ROBOT_FAILURE') {
    list.push({
      id: 'SURV-06',
      label: 'Survivor Foxtrot (Far East Ruins)',
      x: 18.2,
      z: -1.5,
      vitals: 'TRAPPED — 98 BPM',
      priority: 'HIGH',
      detected: false,
      detectedBy: null,
      detectedAt: null,
    });
  }

  return list;
}
