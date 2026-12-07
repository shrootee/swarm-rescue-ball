import {
  ARENA_HALF_SIZE,
  BATTERY_IDLE_DRAIN_PER_SEC,
  BATTERY_MOVE_DRAIN_PER_METER,
  BATTERY_TERRAIN_FACTOR,
  GRID_DIM,
  OPERATING_MODES,
  PENDULUM_PITCH_LIMIT,
  PENDULUM_ROLL_LIMIT,
  ROBOT_ACCEL,
  ROBOT_BRAKE_DECEL,
  ROBOT_COMM_RANGE,
  ROBOT_DRAG_DECEL,
  ROBOT_HAZARD_RANGE,
  ROBOT_HEIGHT_CLEARANCE,
  ROBOT_MANUAL_SPEED,
  ROBOT_MAX_REVERSE_SPEED,
  ROBOT_MAX_SPEED,
  ROBOT_MAX_TURN_RATE,
  ROBOT_RADIUS,
  ROBOT_SENSOR_RANGE,
  ROBOT_SPECS,
  ROBOT_STATES,
  ROBOT_TURN_ACCEL,
  SCENARIOS,
  SIM_STATUS,
} from './constants.js';
import {
  createDisasterObstacles,
  createHazardsForScenario,
  createSurvivorsForScenario,
  getTerrainSlope,
  inspectOverheadClearance,
  resolveObstacleCollision,
} from './environmentData.js';
import {
  buildNavigationGrid,
  buildWallOcclusionGrid,
  clamp,
  findPathAStar,
  gridToWorld,
  hasSensorLineOfSight,
  raycastNavGridDistance,
  worldToGrid,
} from './pathfinding.js';

function createIdentityQuat() {
  return { x: 0, y: 0, z: 0, w: 1 };
}

function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/**
 * Multiplies delta axis-angle rotation onto existing quaternion q (world-space rolling).
 */
function applyRollingRotation(q, dx, dz, radius) {
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-6) return q;

  // Axis = normalize(cross((0,1,0), (dx,0,dz))) = (dz/dist, 0, -dx/dist)
  const ax = dz / dist;
  const az = -dx / dist;
  const angle = dist / radius;
  const half = angle * 0.5;
  const s = Math.sin(half);
  const c = Math.cos(half);

  // dq = (ax*s, 0, az*s, c)
  const dqx = ax * s;
  const dqy = 0;
  const dqz = az * s;
  const dqw = c;

  // qNew = dq * q
  const nx = dqw * q.x + dqx * q.w + dqy * q.z - dqz * q.y;
  const ny = dqw * q.y - dqx * q.z + dqy * q.w + dqz * q.x;
  const nz = dqw * q.z + dqx * q.y - dqy * q.x + dqz * q.w;
  const nw = dqw * q.w - dqx * q.x - dqy * q.y - dqz * q.z;

  const norm = Math.hypot(nx, ny, nz, nw) || 1;
  return { x: nx / norm, y: ny / norm, z: nz / norm, w: nw / norm };
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function appendLog(sim, type, message, source = 'SYSTEM') {
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    time: formatTime(sim.elapsedTime),
    timestamp: sim.elapsedTime,
    type, // 'SYSTEM' | 'MESH' | 'SURVIVOR' | 'ALERT' | 'FAULT' | 'MODE'
    source,
    message,
  };
  sim.logs.unshift(entry);
  if (sim.logs.length > 120) {
    sim.logs.length = 120;
  }
}

function emitMeshPulse(sim, fromId, color = '#38bdf8') {
  const sender = sim.robots.find((r) => r.id === fromId);
  if (!sender) return;
  for (const peer of sim.robots) {
    if (peer.id === fromId || peer.failed) continue;
    const dist = Math.hypot(peer.x - sender.x, peer.z - sender.z);
    if (dist <= ROBOT_COMM_RANGE) {
      sim.commsLinks.push({
        id: `${fromId}-${peer.id}-${sim.elapsedTime.toFixed(2)}-${Math.random()}`,
        from: fromId,
        to: peer.id,
        color,
        ttl: 1.4,
      });
    }
  }
}

function countPassableCells(navGrid) {
  let count = 0;
  for (let i = 0; i < navGrid.length; i++) {
    if (Number.isFinite(navGrid[i])) count++;
  }
  return Math.max(1, count);
}

export function createSimulationState(scenarioId = 'COLLABORATIVE_SEARCH') {
  const scenario = SCENARIOS[scenarioId] || SCENARIOS.COLLABORATIVE_SEARCH;
  const obstacles = createDisasterObstacles();
  const hazards = createHazardsForScenario(scenario.id);
  const survivors = createSurvivorsForScenario(scenario.id);
  const navGrid = buildNavigationGrid(obstacles, hazards);
  const wallGrid = buildWallOcclusionGrid(obstacles);
  const coverageGrid = new Uint8Array(GRID_DIM * GRID_DIM);

  const robots = ROBOT_SPECS.map((spec, idx) => ({
    ...spec,
    index: idx,
    x: spec.spawnPos.x,
    z: spec.spawnPos.z,
    vx: 0,
    vz: 0,
    speed: 0,
    heading: Math.PI / 4,
    rollQuat: createIdentityQuat(),
    battery: 100,
    lowBatteryWarned: false,
    state: ROBOT_STATES.STANDBY,
    failed: false,
    assignedSectorLabel: `SECTOR-${idx + 1}`,
    target: null,
    manualTarget: null,
    path: [],
    trail: [{ x: spec.spawnPos.x, z: spec.spawnPos.z }],
    trailTimer: 0,
    replanTimer: idx * 0.25,
    stallTimer: 0,
    lastProgressX: spec.spawnPos.x,
    lastProgressZ: spec.spawnPos.z,
    survivorsFound: 0,
    hazardsDetected: 0,
    distanceTraveled: 0,
    underSlab: false,
    overheadClearance: null,
    lastLoggedSlab: null,
    coverageCooldown: 0,
    sensorRays: { left: 12, center: 12, right: 12 },
    priorityWaypoints: [],
    linearSpeed: 0,
    angularVel: 0,
    braking: false,
    pendulumPitch: 0,
    pendulumPitchVel: 0,
    pendulumRoll: 0,
    pendulumRollVel: 0,
    reverseEscapeTimer: 0,
    reverseEscapeTurn: 1,
  }));

  if (scenario.id === 'UNDER_SLAB_RESCUE') {
    // Task RB-01 to inspect the collapsed Residence A under-slab passage first
    robots[0].priorityWaypoints = [
      { x: -11.3, z: -5.4, note: 'Collapsed Residence A entrance' },
      { x: -11.2, z: 0.4, note: 'Under-slab dark passage interior' },
    ];
  }

  const sim = {
    scenarioId: scenario.id,
    mode: scenario.initialMode,
    selectedRobotId: scenario.selectedRobotId || 'RB-01',
    activeCameraRobotId: scenario.defaultCameraRobotId || 'RB-01',
    status: SIM_STATUS.IDLE,
    elapsedTime: 0,
    obstacles,
    hazards,
    survivors,
    navGrid,
    wallGrid,
    unreachableGrid: new Uint8Array(GRID_DIM * GRID_DIM),
    basePassableCells: countPassableCells(navGrid),
    coverageGrid,
    exploredCount: 0,
    coveragePercent: 0,
    robots,
    commsLinks: [],
    logs: [],
    scenarioFailureTriggered: false,
    missionCompletedLogged: false,
  };

  // Mark initial base surroundings covered by initial sensors
  for (const robot of sim.robots) {
    markSensorCoverage(sim, robot);
  }
  recomputeCoverageStats(sim);
  computeSectorLabels(sim);

  appendLog(
    sim,
    'SYSTEM',
    `Scenario initialized: ${scenario.label} (${sim.mode} mode).`,
    'COMMAND'
  );

  return sim;
}

function recomputeCoverageStats(sim) {
  let coveredPassable = 0;
  for (let i = 0; i < sim.coverageGrid.length; i++) {
    if (sim.coverageGrid[i] > 0 && Number.isFinite(sim.navGrid[i])) {
      coveredPassable++;
    }
  }
  sim.exploredCount = coveredPassable;
  const passableTotal = countPassableCells(sim.navGrid);
  sim.basePassableCells = passableTotal;
  sim.coveragePercent = Math.min(100, (coveredPassable / passableTotal) * 100);
}

function markSensorCoverage(sim, robot) {
  const minG = worldToGrid(robot.x - ROBOT_SENSOR_RANGE, robot.z - ROBOT_SENSOR_RANGE);
  const maxG = worldToGrid(robot.x + ROBOT_SENSOR_RANGE, robot.z + ROBOT_SENSOR_RANGE);
  const rangeSq = ROBOT_SENSOR_RANGE * ROBOT_SENSOR_RANGE;
  const ownerCode = robot.index + 1;
  let added = 0;

  for (let gz = minG.gz; gz <= maxG.gz; gz++) {
    for (let gx = minG.gx; gx <= maxG.gx; gx++) {
      const idx = gz * GRID_DIM + gx;
      if (sim.coverageGrid[idx] !== 0) continue;
      const { x, z } = gridToWorld(gx, gz);
      const dx = x - robot.x;
      const dz = z - robot.z;
      if (dx * dx + dz * dz <= rangeSq) {
        if (!hasSensorLineOfSight(sim.wallGrid, robot.x, robot.z, x, z)) continue;
        sim.coverageGrid[idx] = ownerCode;
        if (Number.isFinite(sim.navGrid[idx])) {
          added++;
        }
      }
    }
  }

  if (added > 0) {
    sim.exploredCount += added;
    sim.coveragePercent = Math.min(100, (sim.exploredCount / sim.basePassableCells) * 100);
  }
}

/**
 * Returns the ordered list of robots currently operating under autonomous swarm control.
 */
export function getAutonomousRobots(sim) {
  if (sim.mode === OPERATING_MODES.MANUAL) return [];
  return sim.robots.filter((r) => {
    if (r.failed || r.battery <= 0) return false;
    if (sim.mode === OPERATING_MODES.HYBRID && r.id === sim.selectedRobotId) {
      return false;
    }
    return true;
  });
}

function computeSectorLabels(sim) {
  const autoBots = getAutonomousRobots(sim);
  for (const r of sim.robots) {
    if (r.failed) {
      r.assignedSectorLabel = 'OFFLINE';
    } else if (
      sim.mode === OPERATING_MODES.MANUAL ||
      (sim.mode === OPERATING_MODES.HYBRID && r.id === sim.selectedRobotId)
    ) {
      r.assignedSectorLabel = 'MANUAL CTRL';
    } else {
      const slot = autoBots.findIndex((b) => b.id === r.id);
      if (slot !== -1) {
        r.assignedSectorLabel = `SECTOR ${slot + 1}/${autoBots.length}`;
      }
    }
  }
}

/**
 * Checks whether world point (x, z) falls within angular sector `slot / totalSlots`.
 */
function getAngularSectorSlot(x, z, totalSlots) {
  if (totalSlots <= 1) return 0;
  // Shifted by +0.55 rad so Sector 0 cleanly owns West Collapsed Residence A
  let angle = Math.atan2(z, x) + 0.55;
  if (angle > Math.PI) angle -= 2 * Math.PI;
  const normalized = (angle + Math.PI) / (2 * Math.PI);
  return Math.min(totalSlots - 1, Math.floor(normalized * totalSlots));
}

/**
 * Selects the best unexplored frontier target for an autonomous robot using:
 * - Dynamic Voronoi/angular sector assignment
 * - Multi-robot target deconfliction (avoids sending 2 robots to same pocket)
 * - Frontier boundary preference & distance cost
 */
function selectFrontierTarget(sim, robot, autoBots) {
  const slot = autoBots.findIndex((b) => b.id === robot.id);
  const totalSlots = autoBots.length;

  const peerTargets = autoBots
    .filter((b) => b.id !== robot.id && b.target)
    .map((b) => b.target);

  let bestInSector = null;
  let bestInSectorScore = Infinity;
  let bestGlobal = null;
  let bestGlobalScore = Infinity;

  // Step by 4 cells (2m stride on 0.5m grid) for fast frontier evaluation
  for (let gz = 2; gz < GRID_DIM - 2; gz += 4) {
    for (let gx = 2; gx < GRID_DIM - 2; gx += 4) {
      const idx = gz * GRID_DIM + gx;
      if (sim.coverageGrid[idx] !== 0) continue;
      if (sim.unreachableGrid && sim.unreachableGrid[idx] !== 0) continue;
      if (!Number.isFinite(sim.navGrid[idx]) || sim.navGrid[idx] > 2.0) continue;

      const world = gridToWorld(gx, gz);
      const distToRobot = Math.hypot(world.x - robot.x, world.z - robot.z);

      // Avoid picking targets right under the robot
      if (distToRobot < 2.0) continue;

      // Deconfliction: penalize targets near another robot's target or current position
      let conflictPenalty = 0;
      for (const pt of peerTargets) {
        const dPeer = Math.hypot(world.x - pt.x, world.z - pt.z);
        if (dPeer < 9.0) {
          conflictPenalty += (9.0 - dPeer) * 3.5;
        }
      }
      for (const peer of autoBots) {
        if (peer.id === robot.id) continue;
        const dPos = Math.hypot(world.x - peer.x, world.z - peer.z);
        if (dPos < 6.0) {
          conflictPenalty += (6.0 - dPos) * 2.5;
        }
      }

      // Check if cell borders already-explored space (frontier expansion smoothness)
      let isFrontier = false;
      if (
        sim.coverageGrid[idx - 1] > 0 ||
        sim.coverageGrid[idx + 1] > 0 ||
        sim.coverageGrid[idx - GRID_DIM] > 0 ||
        sim.coverageGrid[idx + GRID_DIM] > 0
      ) {
        isFrontier = true;
      }

      const score = distToRobot + conflictPenalty - (isFrontier ? 2.5 : 0);
      const cellSlot = getAngularSectorSlot(world.x, world.z, totalSlots);

      if (cellSlot === slot && score < bestInSectorScore) {
        bestInSectorScore = score;
        bestInSector = world;
      }
      if (score < bestGlobalScore) {
        bestGlobalScore = score;
        bestGlobal = world;
      }
    }
  }

  // Fallback fine scan if coarse scan found nothing (e.g., >95% coverage)
  if (!bestInSector && !bestGlobal) {
    for (let gz = 2; gz < GRID_DIM - 2; gz += 2) {
      for (let gx = 2; gx < GRID_DIM - 2; gx += 2) {
        const idx = gz * GRID_DIM + gx;
        if (sim.coverageGrid[idx] !== 0) continue;
        if (sim.unreachableGrid && sim.unreachableGrid[idx] !== 0) continue;
        if (!Number.isFinite(sim.navGrid[idx])) continue;
        const world = gridToWorld(gx, gz);
        const d = Math.hypot(world.x - robot.x, world.z - robot.z);
        if (d < bestGlobalScore) {
          bestGlobalScore = d;
          bestGlobal = world;
        }
      }
    }
  }

  return bestInSector || bestGlobal;
}

function planRobotPath(sim, robot, goalWorld) {
  if (!goalWorld) {
    robot.target = null;
    robot.path = [];
    return;
  }
  const path = findPathAStar(sim.navGrid, { x: robot.x, z: robot.z }, goalWorld);
  if (path.length === 0) {
    // Mark unreachable pocket so robot doesn't retry every frame
    if (sim.unreachableGrid) {
      const g = worldToGrid(goalWorld.x, goalWorld.z);
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = g.gx + dx;
          const nz = g.gz + dz;
          if (nx >= 0 && nx < GRID_DIM && nz >= 0 && nz < GRID_DIM) {
            sim.unreachableGrid[nz * GRID_DIM + nx] = 1;
          }
        }
      }
    }
    robot.target = null;
    robot.path = [];
    return;
  }
  robot.target = goalWorld;
  robot.path = path;
}

function replanAllAutonomousRobots(sim) {
  const autoBots = getAutonomousRobots(sim);
  computeSectorLabels(sim);
  for (const bot of autoBots) {
    if (bot.priorityWaypoints && bot.priorityWaypoints.length > 0) {
      planRobotPath(sim, bot, bot.priorityWaypoints[0]);
    } else {
      const target = selectFrontierTarget(sim, bot, autoBots);
      planRobotPath(sim, bot, target);
    }
    bot.replanTimer = 1.6;
  }
}

export function setOperatingMode(sim, newMode) {
  if (!Object.values(OPERATING_MODES).includes(newMode) || sim.mode === newMode) {
    return;
  }
  sim.mode = newMode;
  for (const r of sim.robots) {
    if (!r.failed) {
      r.manualTarget = null;
      r.priorityWaypoints = [];
      r.path = [];
      r.target = null;
    }
  }
  computeSectorLabels(sim);
  replanAllAutonomousRobots(sim);
  appendLog(
    sim,
    'MODE',
    `Operating mode switched to ${newMode}${
      newMode === OPERATING_MODES.HYBRID ? ` (Manual: ${sim.selectedRobotId})` : ''
    }.`,
    'COMMAND'
  );
}

export function selectRobot(sim, robotId) {
  const exists = sim.robots.some((r) => r.id === robotId);
  if (!exists || sim.selectedRobotId === robotId) return;
  sim.selectedRobotId = robotId;
  if (sim.mode === OPERATING_MODES.HYBRID) {
    computeSectorLabels(sim);
    replanAllAutonomousRobots(sim);
    appendLog(
      sim,
      'MODE',
      `Hybrid control focus transferred to ${robotId}; remaining robots repartitioned.`,
      'COMMAND'
    );
  }
}

export function setManualNavigationTarget(sim, robotId, x, z) {
  const robot = sim.robots.find((r) => r.id === robotId);
  if (!robot || robot.failed || robot.battery <= 0) return;

  const isManualBot =
    sim.mode === OPERATING_MODES.MANUAL ||
    (sim.mode === OPERATING_MODES.HYBRID && robot.id === sim.selectedRobotId);
  if (!isManualBot) return;

  const clampedX = clamp(x, -ARENA_HALF_SIZE + 1.0, ARENA_HALF_SIZE - 1.0);
  const clampedZ = clamp(z, -ARENA_HALF_SIZE + 1.0, ARENA_HALF_SIZE - 1.0);
  robot.manualTarget = { x: clampedX, z: clampedZ };
  robot.path = findPathAStar(
    sim.navGrid,
    { x: robot.x, z: robot.z },
    robot.manualTarget
  );
  appendLog(
    sim,
    'MODE',
    `${robot.id} manual waypoint set to (${clampedX.toFixed(1)}, ${clampedZ.toFixed(1)}).`,
    robot.id
  );
}

export function injectRobotFailure(sim, robotId, reason = 'Drive actuator & telemetry fault') {
  const robot = sim.robots.find((r) => r.id === robotId);
  if (!robot || robot.failed) return;

  robot.failed = true;
  robot.state = ROBOT_STATES.FAILED;
  robot.vx = 0;
  robot.vz = 0;
  robot.speed = 0;
  robot.path = [];
  robot.target = null;
  robot.manualTarget = null;

  appendLog(sim, 'FAULT', `${robot.id} OFFLINE — ${reason}.`, robot.id);

  const remaining = getAutonomousRobots(sim);
  if (remaining.length > 0) {
    const names = remaining.map((r) => r.id).join(' & ');
    appendLog(
      sim,
      'MESH',
      `Swarm heartbeat lost from ${robot.id}. Reallocating search sectors across ${names}.`,
      'SWARM'
    );
    emitMeshPulse(sim, remaining[0].id, '#f59e0b');
    replanAllAutonomousRobots(sim);
  } else {
    computeSectorLabels(sim);
  }
}

export function recoverRobot(sim, robotId) {
  const robot = sim.robots.find((r) => r.id === robotId);
  if (!robot || !robot.failed) return;

  robot.failed = false;
  if (robot.battery < 15) robot.battery = 65;
  robot.lowBatteryWarned = false;
  robot.state = ROBOT_STATES.STANDBY;
  appendLog(
    sim,
    'SYSTEM',
    `${robot.id} restored online. Rejoining swarm sector allocation.`,
    robot.id
  );
  emitMeshPulse(sim, robot.id, '#10b981');
  replanAllAutonomousRobots(sim);
}

function scanSensorsForRobot(sim, robot) {
  let newHazardDetected = false;

  // 0. Check overhead clearance & forward obstacle raycasts (for under-slab passages & camera HUD)
  const clearance = inspectOverheadClearance(robot.x, robot.z, sim.obstacles);
  robot.underSlab = clearance.underSlab;
  robot.overheadClearance = clearance.minClearance;
  if (clearance.underSlab && robot.lastLoggedSlab !== clearance.slabLabel) {
    robot.lastLoggedSlab = clearance.slabLabel;
    appendLog(
      sim,
      'SYSTEM',
      `${robot.id} verified vertical clearance (${clearance.minClearance.toFixed(
        2
      )}m >= ${ROBOT_HEIGHT_CLEARANCE.toFixed(2)}m req) — entering passage beneath ${
        clearance.slabLabel
      }.`,
      robot.id
    );
  }

  const h = robot.heading || 0;
  robot.sensorRays = {
    left: raycastNavGridDistance(sim.navGrid, robot.x, robot.z, h + 0.44, 12),
    center: raycastNavGridDistance(sim.navGrid, robot.x, robot.z, h, 12),
    right: raycastNavGridDistance(sim.navGrid, robot.x, robot.z, h - 0.44, 12),
  };

  // 1. Scan Hazards
  for (const hazard of sim.hazards) {
    if (hazard.detected) continue;
    const dist = Math.hypot(hazard.x - robot.x, hazard.z - robot.z);
    if (dist <= ROBOT_HAZARD_RANGE + hazard.radius * 0.45) {
      hazard.detected = true;
      hazard.detectedBy = robot.id;
      hazard.detectedAt = sim.elapsedTime;
      robot.hazardsDetected += 1;
      newHazardDetected = true;

      appendLog(
        sim,
        'ALERT',
        `${robot.id} detected ${hazard.label} (${hazard.id}) at (${hazard.x.toFixed(
          1
        )}, ${hazard.z.toFixed(1)}).`,
        robot.id
      );
      appendLog(
        sim,
        'MESH',
        `${robot.id} -> SWARM: Shared ${hazard.id} exclusion zone; rerouting active paths.`,
        robot.id
      );
      emitMeshPulse(sim, robot.id, '#ef4444');
    }
  }

  if (newHazardDetected) {
    sim.navGrid = buildNavigationGrid(sim.obstacles, sim.hazards);
    recomputeCoverageStats(sim);
    // Replan autonomous robots & any manual path-following robot immediately
    replanAllAutonomousRobots(sim);
    for (const r of sim.robots) {
      if (r.manualTarget && !r.failed) {
        r.path = findPathAStar(sim.navGrid, { x: r.x, z: r.z }, r.manualTarget);
      }
    }
  }

  // 2. Scan Survivors (under-slab concrete shields signals until close/inside < 3.8m)
  for (const survivor of sim.survivors) {
    if (survivor.detected) continue;
    const dist = Math.hypot(survivor.x - robot.x, survivor.z - robot.z);
    const effectiveRange = survivor.underSlab ? 3.8 : ROBOT_SENSOR_RANGE;
    if (dist <= effectiveRange) {
      survivor.detected = true;
      survivor.detectedBy = robot.id;
      survivor.detectedAt = sim.elapsedTime;
      robot.survivorsFound += 1;

      appendLog(
        sim,
        'SURVIVOR',
        `${robot.id} LOCATED ${survivor.id} at (${survivor.x.toFixed(1)}, ${survivor.z.toFixed(
          1
        )}) — Vitals: ${survivor.vitals}.`,
        robot.id
      );
      appendLog(
        sim,
        'MESH',
        `${robot.id} -> BASE & SWARM: Transmitted ${survivor.id} coordinates (${survivor.x.toFixed(
          1
        )}, ${survivor.z.toFixed(1)}).`,
        robot.id
      );
      emitMeshPulse(sim, robot.id, '#10b981');

      // Update peer robots' task allocations based on newly shared survivor intelligence
      const autoBots = getAutonomousRobots(sim);
      const updatedPeers = [];
      for (const peer of autoBots) {
        if (peer.id === robot.id) continue;
        const nextTarget = selectFrontierTarget(sim, peer, autoBots);
        if (nextTarget) {
          planRobotPath(sim, peer, nextTarget);
          peer.replanTimer = 2.0;
          updatedPeers.push(`${peer.id}->(${nextTarget.x.toFixed(0)},${nextTarget.z.toFixed(0)})`);
        }
      }
      if (updatedPeers.length > 0) {
        appendLog(
          sim,
          'MESH',
          `SWARM TASK UPDATE: Peers acknowledged ${survivor.id} & reprioritized sectors [${updatedPeers.join(
            ', '
          )}].`,
          'SWARM'
        );
      }
    }
  }

  // 3. Mark terrain coverage (throttled every 0.14s for speed)
  robot.coverageCooldown -= 0.05;
  if (robot.coverageCooldown <= 0) {
    robot.coverageCooldown = 0.14;
    markSensorCoverage(sim, robot);
  }
}

/**
 * Computes reactive repulsion vector from detected hazards & peer robots.
 */
function computeAvoidanceSteering(sim, robot, isManualDirect) {
  let steerX = 0;
  let steerZ = 0;
  let avoiding = false;

  // Repel from peer robots
  for (const peer of sim.robots) {
    if (peer.id === robot.id) continue;
    const dx = robot.x - peer.x;
    const dz = robot.z - peer.z;
    const dist = Math.hypot(dx, dz);
    const minSep = ROBOT_RADIUS * 2.8;
    if (dist < minSep && dist > 1e-4) {
      const strength = ((minSep - dist) / minSep) * 3.5;
      steerX += (dx / dist) * strength;
      steerZ += (dz / dist) * strength;
      avoiding = true;
    }
  }

  // Repel from detected hazards (autonomous bots strictly avoid; manual bots get gentle perimeter push unless forced)
  if (!isManualDirect) {
    for (const haz of sim.hazards) {
      if (!haz.detected) continue;
      const dx = robot.x - haz.x;
      const dz = robot.z - haz.z;
      const dist = Math.hypot(dx, dz);
      const safeDist = haz.radius + 1.15;
      if (dist < safeDist && dist > 1e-4) {
        const strength = ((safeDist - dist) / safeDist) * 6.5;
        steerX += (dx / dist) * strength;
        steerZ += (dz / dist) * strength;
        avoiding = true;
      }
    }
  }

  return { steerX, steerZ, avoiding };
}

/**
 * Advances the entire swarm simulation by `dt` seconds.
 * `manualInput`: { forward, backward, left, right } booleans from WASD / Arrow keys.
 */
export function stepSimulation(sim, rawDt, manualInput = {}) {
  if (sim.status !== SIM_STATUS.RUNNING) return sim;

  const dt = Math.min(rawDt, 0.05);
  sim.elapsedTime += dt;

  // Decay visual comms link pulses
  if (sim.commsLinks.length > 0) {
    sim.commsLinks = sim.commsLinks
      .map((l) => ({ ...l, ttl: l.ttl - dt }))
      .filter((l) => l.ttl > 0);
  }

  // Scenario 3: Scheduled robot failure trigger
  if (
    sim.scenarioId === 'ROBOT_FAILURE' &&
    !sim.scenarioFailureTriggered &&
    sim.elapsedTime >= SCENARIOS.ROBOT_FAILURE.failureTriggerTime
  ) {
    sim.scenarioFailureTriggered = true;
    injectRobotFailure(
      sim,
      SCENARIOS.ROBOT_FAILURE.failureRobotId,
      'Simulated wheel-drive motor & radio fault'
    );
  }

  const autoBots = getAutonomousRobots(sim);
  computeSectorLabels(sim);

  // Update each robot
  for (const robot of sim.robots) {
    if (robot.failed || robot.battery <= 0) {
      robot.vx = 0;
      robot.vz = 0;
      robot.speed = 0;
      robot.linearSpeed = 0;
      robot.angularVel = 0;
      robot.braking = false;
      robot.state = ROBOT_STATES.FAILED;
      continue;
    }

    const isManualControlled =
      sim.mode === OPERATING_MODES.MANUAL ||
      (sim.mode === OPERATING_MODES.HYBRID && robot.id === sim.selectedRobotId);

    let throttle = 0; // [-1..1] for manual
    let turnCmd = 0; // [-1..1] (+1 = turn left, -1 = turn right)
    let targetSpeed = null; // non-null for autonomous / waypoint autopilot
    let braking = false;
    let isManualDirect = false;

    const steerTowardWaypoint = (wp, maxCruiseSpeed) => {
      // Gentle angular avoidance bias from nearby peer robots & detected hazards
      const { steerX, steerZ, avoiding } = computeAvoidanceSteering(sim, robot, false);
      const dx = wp.x - robot.x + steerX * 0.45;
      const dz = wp.z - robot.z + steerZ * 0.45;
      const desiredHeading = Math.atan2(dx, dz);
      const headingErr = wrapAngle(desiredHeading - robot.heading);
      const absErr = Math.abs(headingErr);

      turnCmd = clamp(headingErr / 0.52, -1, 1);

      // Slow down on sharp turns so turning radius stays physically realistic
      if (absErr > 1.3) {
        targetSpeed = 0.55;
      } else {
        targetSpeed = maxCruiseSpeed * Math.max(0.32, Math.cos(absErr * 0.55));
      }
      return avoiding;
    };

    if (isManualControlled) {
      const activeSelected = robot.id === sim.selectedRobotId;
      const hasDriveInput =
        activeSelected &&
        (manualInput.forward ||
          manualInput.backward ||
          manualInput.left ||
          manualInput.right ||
          manualInput.brake);

      if (hasDriveInput) {
        robot.manualTarget = null;
        robot.path = [];
        isManualDirect = true;

        if (manualInput.brake) {
          braking = true;
          throttle = 0;
        } else {
          throttle = (manualInput.forward ? 1 : 0) - (manualInput.backward ? 1 : 0);
        }
        turnCmd = (manualInput.left ? 1 : 0) - (manualInput.right ? 1 : 0);
        robot.state = ROBOT_STATES.MANUAL;
      } else if (robot.manualTarget) {
        if (robot.path.length === 0) {
          const distGoal = Math.hypot(
            robot.manualTarget.x - robot.x,
            robot.manualTarget.z - robot.z
          );
          if (distGoal < 0.75) {
            robot.manualTarget = null;
          } else {
            robot.path = findPathAStar(
              sim.navGrid,
              { x: robot.x, z: robot.z },
              robot.manualTarget
            );
          }
        }
        if (robot.path.length > 0) {
          while (
            robot.path.length > 1 &&
            Math.hypot(robot.path[0].x - robot.x, robot.path[0].z - robot.z) < 0.85
          ) {
            robot.path.shift();
          }
          const wp = robot.path[0];
          const dist = Math.hypot(wp.x - robot.x, wp.z - robot.z);
          if (dist < 0.7) {
            robot.path.shift();
            if (robot.path.length === 0) {
              robot.manualTarget = null;
              targetSpeed = 0;
            }
          } else {
            steerTowardWaypoint(wp, ROBOT_MANUAL_SPEED);
          }
        }
        robot.state = ROBOT_STATES.MANUAL;
      } else {
        targetSpeed = null;
        throttle = 0;
        robot.state = ROBOT_STATES.MANUAL;
      }
    } else {
      // Autonomous swarm navigation using identical vehicle steering & turning radius
      robot.replanTimer -= dt;

      if (robot.reverseEscapeTimer > 0) {
        robot.reverseEscapeTimer = Math.max(0, robot.reverseEscapeTimer - dt);
        targetSpeed = -1.55;
        turnCmd = robot.reverseEscapeTurn * 0.9;
        robot.state = ROBOT_STATES.AVOIDING;
      } else {
        if (robot.priorityWaypoints && robot.priorityWaypoints.length > 0) {
          const pri = robot.priorityWaypoints[0];
          const distPri = Math.hypot(pri.x - robot.x, pri.z - robot.z);
          if (distPri < 1.15) {
            robot.priorityWaypoints.shift();
            robot.target = null;
            robot.path = [];
          } else if (!robot.target || robot.path.length === 0 || robot.replanTimer <= 0) {
            planRobotPath(sim, robot, pri);
            robot.replanTimer = 1.4;
          }
        } else {
          const targetReached =
            robot.target &&
            Math.hypot(robot.target.x - robot.x, robot.target.z - robot.z) < 1.25;

          if (targetReached) {
            robot.target = null;
            robot.path = [];
            robot.replanTimer = 0;
          }

          const targetExplored =
            robot.target &&
            (() => {
              const g = worldToGrid(robot.target.x, robot.target.z);
              return sim.coverageGrid[g.gz * GRID_DIM + g.gx] > 0;
            })();

          if (robot.replanTimer <= 0 || targetExplored) {
            if (!robot.target || targetExplored || robot.path.length === 0) {
              const nextTarget = selectFrontierTarget(sim, robot, autoBots);
              planRobotPath(sim, robot, nextTarget);
            } else {
              planRobotPath(sim, robot, robot.target);
            }
            robot.replanTimer = robot.path.length > 0 ? 1.8 : 0.45;
          }
        }

        if (robot.path.length > 0) {
          while (
            robot.path.length > 1 &&
            Math.hypot(robot.path[0].x - robot.x, robot.path[0].z - robot.z) < 0.9
          ) {
            robot.path.shift();
          }
          const wp = robot.path[0];
          const dist = Math.hypot(wp.x - robot.x, wp.z - robot.z);
          if (dist < 0.72) {
            robot.path.shift();
          }
          if (robot.path.length > 0) {
            const avoiding = steerTowardWaypoint(robot.path[0], ROBOT_MAX_SPEED);
            robot.state = avoiding
              ? ROBOT_STATES.AVOIDING
              : robot.underSlab
              ? ROBOT_STATES.UNDER_SLAB
              : ROBOT_STATES.SEARCHING;
          } else {
            targetSpeed = 0;
            robot.state = ROBOT_STATES.STANDBY;
          }
        } else {
          targetSpeed = 0;
          robot.state = ROBOT_STATES.STANDBY;
        }
      }
    }

    // Integrate vehicle linear speed (smooth acceleration, braking, reverse)
    const prevLinearSpeed = robot.linearSpeed;
    robot.braking = braking;
    if (braking) {
      if (robot.linearSpeed > 0) {
        robot.linearSpeed = Math.max(0, robot.linearSpeed - ROBOT_BRAKE_DECEL * dt);
      } else {
        robot.linearSpeed = Math.min(0, robot.linearSpeed + ROBOT_BRAKE_DECEL * dt);
      }
    } else if (targetSpeed !== null) {
      const diff = targetSpeed - robot.linearSpeed;
      const maxStep = (Math.abs(targetSpeed) < Math.abs(robot.linearSpeed) ? ROBOT_BRAKE_DECEL : ROBOT_ACCEL) * dt;
      if (Math.abs(diff) <= maxStep) {
        robot.linearSpeed = targetSpeed;
      } else {
        robot.linearSpeed += Math.sign(diff) * maxStep;
      }
    } else if (throttle > 0) {
      const accel = robot.linearSpeed < 0 ? ROBOT_BRAKE_DECEL : ROBOT_ACCEL;
      robot.linearSpeed = Math.min(ROBOT_MANUAL_SPEED, robot.linearSpeed + accel * dt);
    } else if (throttle < 0) {
      const accel = robot.linearSpeed > 0 ? ROBOT_BRAKE_DECEL : ROBOT_ACCEL;
      robot.linearSpeed = Math.max(-ROBOT_MAX_REVERSE_SPEED, robot.linearSpeed - accel * dt);
    } else {
      // Natural rolling drag
      if (Math.abs(robot.linearSpeed) <= ROBOT_DRAG_DECEL * dt) {
        robot.linearSpeed = 0;
      } else {
        robot.linearSpeed -= Math.sign(robot.linearSpeed) * ROBOT_DRAG_DECEL * dt;
      }
    }

    // Integrate gradual vehicle turning (respecting turning radius; no instant rotation)
    const speedRatio = Math.min(1, Math.abs(robot.linearSpeed) / 1.4);
    const turnAuthority = 0.68 + 0.32 * speedRatio;
    const desiredAngVel = turnCmd * ROBOT_MAX_TURN_RATE * turnAuthority;
    const angDiff = desiredAngVel - robot.angularVel;
    const maxAngStep = ROBOT_TURN_ACCEL * dt;
    if (Math.abs(angDiff) <= maxAngStep) {
      robot.angularVel = desiredAngVel;
    } else {
      robot.angularVel += Math.sign(angDiff) * maxAngStep;
    }
    robot.heading = wrapAngle(robot.heading + robot.angularVel * dt);

    // Strictly vehicle-relative forward/reverse velocity (no sideways sliding)
    robot.vx = Math.sin(robot.heading) * robot.linearSpeed;
    robot.vz = Math.cos(robot.heading) * robot.linearSpeed;

    const prevX = robot.x;
    const prevZ = robot.z;
    let nextX = clamp(
      robot.x + robot.vx * dt,
      -ARENA_HALF_SIZE + ROBOT_RADIUS + 0.1,
      ARENA_HALF_SIZE - ROBOT_RADIUS - 0.1
    );
    let nextZ = clamp(
      robot.z + robot.vz * dt,
      -ARENA_HALF_SIZE + ROBOT_RADIUS + 0.1,
      ARENA_HALF_SIZE - ROBOT_RADIUS - 0.1
    );

    // Resolve 3D clearance-aware collisions against collapsed structures & debris
    let hitObstacle = false;
    for (let i = 0; i < sim.obstacles.length; i++) {
      const res = resolveObstacleCollision(
        nextX,
        nextZ,
        ROBOT_RADIUS + 0.08,
        sim.obstacles[i]
      );
      if (res.collided) {
        nextX = res.x;
        nextZ = res.z;
        hitObstacle = true;
      }
    }

    // Resolve inter-robot physical separation
    for (const peer of sim.robots) {
      if (peer.id === robot.id) continue;
      const dx = nextX - peer.x;
      const dz = nextZ - peer.z;
      const dist = Math.hypot(dx, dz);
      const minDist = ROBOT_RADIUS * 2.02;
      if (dist < minDist && dist > 1e-4) {
        const push = (minDist - dist) * 0.5;
        nextX += (dx / dist) * push;
        nextZ += (dz / dist) * push;
      }
    }

    const moveDx = nextX - prevX;
    const moveDz = nextZ - prevZ;
    const movedDist = Math.hypot(moveDx, moveDz);

    // Damp linearSpeed if collision blocked forward/reverse progress
    if (hitObstacle && Math.abs(robot.linearSpeed) > 0.2) {
      const fwdDot =
        (moveDx * Math.sin(robot.heading) + moveDz * Math.cos(robot.heading)) /
        Math.max(dt, 1e-4);
      if (Math.sign(fwdDot) === Math.sign(robot.linearSpeed)) {
        robot.linearSpeed = fwdDot * 0.65;
      } else {
        robot.linearSpeed *= 0.25;
      }
      if (!isManualControlled) {
        robot.state = ROBOT_STATES.AVOIDING;
      }
    }

    robot.x = nextX;
    robot.z = nextZ;
    robot.speed = movedDist / Math.max(dt, 1e-4);
    robot.distanceTraveled += movedDist;

    // Physically accurate spherical rolling rotation from ground displacement
    if (movedDist > 0.0008) {
      robot.rollQuat = applyRollingRotation(
        robot.rollQuat,
        moveDx,
        moveDz,
        ROBOT_RADIUS
      );
    }

    // Pendulum-stabilized camera mount dynamics (counteracts shell rolling, damped within mechanical limits)
    const linAccel = (robot.linearSpeed - prevLinearSpeed) / Math.max(dt, 1e-4);
    const latAccel = robot.linearSpeed * robot.angularVel;
    const pitchTarget = clamp(
      -linAccel * 0.022,
      -PENDULUM_PITCH_LIMIT,
      PENDULUM_PITCH_LIMIT
    );
    const rollTarget = clamp(
      latAccel * 0.016,
      -PENDULUM_ROLL_LIMIT,
      PENDULUM_ROLL_LIMIT
    );
    robot.pendulumPitchVel += ((pitchTarget - robot.pendulumPitch) * 32 - robot.pendulumPitchVel * 9.0) * dt;
    robot.pendulumPitch = clamp(
      robot.pendulumPitch + robot.pendulumPitchVel * dt,
      -PENDULUM_PITCH_LIMIT,
      PENDULUM_PITCH_LIMIT
    );
    robot.pendulumRollVel += ((rollTarget - robot.pendulumRoll) * 30 - robot.pendulumRollVel * 9.0) * dt;
    robot.pendulumRoll = clamp(
      robot.pendulumRoll + robot.pendulumRollVel * dt,
      -PENDULUM_ROLL_LIMIT,
      PENDULUM_ROLL_LIMIT
    );

    // Stall detector for autonomous robots: execute realistic reverse + turn maneuver
    if (!isManualControlled && robot.target && robot.reverseEscapeTimer <= 0) {
      const progress = Math.hypot(
        robot.x - robot.lastProgressX,
        robot.z - robot.lastProgressZ
      );
      if (progress > 0.45) {
        robot.lastProgressX = robot.x;
        robot.lastProgressZ = robot.z;
        robot.stallTimer = 0;
      } else {
        robot.stallTimer += dt;
        if (robot.stallTimer > 1.35) {
          robot.stallTimer = 0;
          robot.reverseEscapeTimer = 0.85;
          robot.reverseEscapeTurn = (robot.index % 2 === 0 ? 1 : -1);
          robot.target = null;
          robot.path = [];
          const altTarget = selectFrontierTarget(sim, robot, autoBots);
          planRobotPath(sim, robot, altTarget);
        }
      }
    }

    // Record movement trail breadcrumbs
    robot.trailTimer += dt;
    if (robot.trailTimer >= 0.35 && movedDist > 0.02) {
      robot.trailTimer = 0;
      robot.trail.push({ x: robot.x, z: robot.z });
      if (robot.trail.length > 90) {
        robot.trail.shift();
      }
    }

    // Battery consumption based on movement, terrain slope, and idle electronics
    const slope = getTerrainSlope(robot.x, robot.z);
    const drain =
      BATTERY_IDLE_DRAIN_PER_SEC * dt +
      movedDist * BATTERY_MOVE_DRAIN_PER_METER * (1 + slope * BATTERY_TERRAIN_FACTOR);
    robot.battery = Math.max(0, robot.battery - drain);

    if (!robot.lowBatteryWarned && robot.battery <= 20 && robot.battery > 0) {
      robot.lowBatteryWarned = true;
      appendLog(
        sim,
        'ALERT',
        `${robot.id} battery critical (${robot.battery.toFixed(0)}%).`,
        robot.id
      );
    }

    if (robot.battery <= 0) {
      injectRobotFailure(sim, robot.id, 'Battery depleted (0%)');
      continue;
    }

    // Sensor scans (survivors, hazards, area coverage)
    scanSensorsForRobot(sim, robot);
  }

  // Check mission completion
  const allSurvivorsFound = sim.survivors.every((s) => s.detected);
  if (
    !sim.missionCompletedLogged &&
    allSurvivorsFound &&
    sim.coveragePercent >= 90
  ) {
    sim.missionCompletedLogged = true;
    sim.status = SIM_STATUS.COMPLETED;
    appendLog(
      sim,
      'SYSTEM',
      `MISSION COMPLETE — All ${sim.survivors.length} survivors located (${sim.coveragePercent.toFixed(
        1
      )}% sector coverage) in ${formatTime(sim.elapsedTime)}.`,
      'COMMAND'
    );
  }

  return sim;
}
