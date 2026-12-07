import { describe, expect, it } from 'vitest';
import {
  OPERATING_MODES,
  ROBOT_STATES,
  SIM_STATUS,
} from './constants.js';
import {
  createSimulationState,
  getAutonomousRobots,
  injectRobotFailure,
  recoverRobot,
  selectRobot,
  setManualNavigationTarget,
  setOperatingMode,
  stepSimulation,
} from './swarmEngine.js';

function runSteps(sim, seconds, stepDt = 0.05, manualInput = {}) {
  const count = Math.round(seconds / stepDt);
  for (let i = 0; i < count; i++) {
    stepSimulation(sim, stepDt, manualInput);
  }
}

describe('Swarm Rescue Ball Simulation Engine', () => {
  it('initializes exactly three unique robots at rescue base', () => {
    const sim = createSimulationState('COLLABORATIVE_SEARCH');
    expect(sim.robots).toHaveLength(3);
    expect(sim.robots.map((r) => r.id)).toEqual(['RB-01', 'RB-02', 'RB-03']);
    expect(sim.coveragePercent).toBeGreaterThan(0);
  });

  it('navigates autonomously, increases coverage, consumes battery, and locates survivors', () => {
    const sim = createSimulationState('COLLABORATIVE_SEARCH');
    const initialCoverage = sim.coveragePercent;
    sim.status = SIM_STATUS.RUNNING;

    runSteps(sim, 18);

    expect(sim.coveragePercent).toBeGreaterThan(initialCoverage + 20);
    for (const r of sim.robots) {
      expect(r.distanceTraveled).toBeGreaterThan(12);
      expect(r.battery).toBeLessThan(100);
      expect(r.rollQuat).not.toEqual({ x: 0, y: 0, z: 0, w: 1 });
    }
    const detectedSurvivors = sim.survivors.filter((s) => s.detected);
    expect(detectedSurvivors.length).toBeGreaterThanOrEqual(1);
  });

  it('detects hazards and dynamically reroutes around hazard cores', () => {
    const sim = createSimulationState('HAZARD_AVOIDANCE');
    sim.status = SIM_STATUS.RUNNING;

    runSteps(sim, 22);

    const detectedHazards = sim.hazards.filter((h) => h.detected);
    expect(detectedHazards.length).toBeGreaterThanOrEqual(1);
    const alertLogs = sim.logs.filter((l) => l.type === 'ALERT');
    expect(alertLogs.length).toBeGreaterThanOrEqual(1);

    // Ensure navGrid marks detected hazards as impassable at their center
    for (const haz of detectedHazards) {
      const hasMeshLog = sim.logs.some(
        (l) => l.type === 'MESH' && l.message.includes(haz.id)
      );
      expect(hasMeshLog).toBe(true);
    }
  });

  it('redistributes search sectors immediately when a robot fails and supports recovery', () => {
    const sim = createSimulationState('ROBOT_FAILURE');
    sim.status = SIM_STATUS.RUNNING;

    // Run past failure trigger time (10s)
    runSteps(sim, 12);

    const rb02 = sim.robots.find((r) => r.id === 'RB-02');
    expect(rb02.failed).toBe(true);
    expect(rb02.state).toBe(ROBOT_STATES.FAILED);

    const autoBots = getAutonomousRobots(sim);
    expect(autoBots.map((r) => r.id)).toEqual(['RB-01', 'RB-03']);
    expect(autoBots[0].assignedSectorLabel).toBe('SECTOR 1/2');
    expect(autoBots[1].assignedSectorLabel).toBe('SECTOR 2/2');

    const covAfterFail = sim.coveragePercent;
    runSteps(sim, 8);
    expect(sim.coveragePercent).toBeGreaterThan(covAfterFail);

    // Verify recovery restores 3-sector allocation
    recoverRobot(sim, 'RB-02');
    expect(rb02.failed).toBe(false);
    expect(getAutonomousRobots(sim)).toHaveLength(3);
  });

  it('supports vehicle-relative WASD + Space brake controls and Hybrid peer coordination', () => {
    const sim = createSimulationState('HYBRID_CONTROL');
    expect(sim.mode).toBe(OPERATING_MODES.HYBRID);
    sim.status = SIM_STATUS.RUNNING;

    const rb01 = sim.robots.find((r) => r.id === 'RB-01');
    const rb02 = sim.robots.find((r) => r.id === 'RB-02');
    const rb03 = sim.robots.find((r) => r.id === 'RB-03');
    const startX = rb01.x;
    const startZ = rb01.z;
    const initialHeading = rb01.heading;

    // 1. Drive forward (W) along current heading (+X, +Z for PI/4)
    runSteps(sim, 1.4, 0.05, { forward: true });
    expect(rb01.x).toBeGreaterThan(startX + 1.5);
    expect(rb01.z).toBeGreaterThan(startZ + 1.5);
    expect(rb01.linearSpeed).toBeGreaterThan(2.0);
    expect(rb01.state).toBe(ROBOT_STATES.MANUAL);

    // 2. Reverse (S) WITHOUT rotating heading backward (pendulum camera keeps looking forward!)
    const headingBeforeReverse = rb01.heading;
    const xBeforeReverse = rb01.x;
    runSteps(sim, 1.5, 0.05, { backward: true });
    expect(rb01.linearSpeed).toBeLessThan(-0.5);
    expect(rb01.x).toBeLessThan(xBeforeReverse);
    expect(Math.abs(rb01.heading - headingBeforeReverse)).toBeLessThan(0.05);

    // 3. Brake (Space) brings speed rapidly to 0
    runSteps(sim, 0.5, 0.05, { brake: true });
    expect(Math.abs(rb01.linearSpeed)).toBeLessThan(0.1);

    // 4. Turn left (A) gradually rotates heading without instant snapping
    runSteps(sim, 0.8, 0.05, { left: true });
    expect(rb01.heading).toBeGreaterThan(initialHeading + 0.4);
    expect(Math.abs(rb01.pendulumPitch)).toBeLessThanOrEqual(0.27);

    // Meanwhile RB-02 and RB-03 operate autonomously in 2 sectors
    expect(rb02.distanceTraveled).toBeGreaterThan(2.0);
    expect(rb03.distanceTraveled).toBeGreaterThan(2.0);
    expect(rb02.assignedSectorLabel).toBe('SECTOR 1/2');
    expect(rb03.assignedSectorLabel).toBe('SECTOR 2/2');

    // Switch to MANUAL mode and verify click-to-navigate target works on selected robot
    setOperatingMode(sim, OPERATING_MODES.MANUAL);
    selectRobot(sim, 'RB-03');
    const rb02DistBefore = rb02.distanceTraveled;
    setManualNavigationTarget(sim, 'RB-03', -10, -10);
    runSteps(sim, 2.5);
    expect(rb03.distanceTraveled).toBeGreaterThan(3.0);
    // RB-02 brakes smoothly to a halt and remains stationary in MANUAL mode
    expect(rb02.distanceTraveled - rb02DistBefore).toBeLessThan(1.5);
    expect(rb02.speed).toBeLessThan(0.2);

    // Direct manual fault injection check
    injectRobotFailure(sim, 'RB-01', 'Test fault');
    expect(rb01.failed).toBe(true);
  });

  it('completes Main Demo under-slab passage navigation, survivor detection, and swarm task update', () => {
    const sim = createSimulationState('UNDER_SLAB_RESCUE');
    sim.status = SIM_STATUS.RUNNING;

    let rb01EnteredUnderSlab = false;
    for (let i = 0; i < 400; i++) {
      stepSimulation(sim, 0.05);
      const rb01 = sim.robots[0];
      if (rb01.underSlab) rb01EnteredUnderSlab = true;
    }

    expect(rb01EnteredUnderSlab).toBe(true);
    const surv01 = sim.survivors.find((s) => s.id === 'SURV-01');
    expect(surv01.detected).toBe(true);
    expect(surv01.detectedBy).toBe('RB-01');

    const clearanceLog = sim.logs.some((l) => l.message.includes('verified vertical clearance'));
    expect(clearanceLog).toBe(true);

    const taskUpdateLog = sim.logs.some((l) => l.message.includes('SWARM TASK UPDATE'));
    expect(taskUpdateLog).toBe(true);

    // Verify obstacle raycast distances are populated on robots
    const rb01 = sim.robots[0];
    expect(rb01.sensorRays.center).toBeGreaterThan(0);
    expect(rb01.sensorRays.center).toBeLessThanOrEqual(12);
  });

  it('completes collaborative search across all sectors without getting stuck', () => {
    const sim = createSimulationState('COLLABORATIVE_SEARCH');
    sim.status = SIM_STATUS.RUNNING;

    runSteps(sim, 95);

    const foundCount = sim.survivors.filter((s) => s.detected).length;
    expect(foundCount).toBe(sim.survivors.length);
    expect(sim.coveragePercent).toBeGreaterThanOrEqual(85);
  });
});
