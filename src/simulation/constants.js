export const ARENA_HALF_SIZE = 24;
export const ARENA_SIZE = ARENA_HALF_SIZE * 2; // 48m x 48m
export const GRID_CELL_SIZE = 0.5; // 0.5m x 0.5m cells -> 96 x 96 = 9216 cells for narrow passages
export const GRID_DIM = Math.round(ARENA_SIZE / GRID_CELL_SIZE);

export const ROBOT_RADIUS = 0.52;
export const ROBOT_DIAMETER = ROBOT_RADIUS * 2; // 1.04m physical diameter
export const ROBOT_HEIGHT_CLEARANCE = 1.18; // Minimum vertical clearance (m) to pass under fallen slabs
export const ROBOT_MAX_SPEED = 3.8; // m/s forward
export const ROBOT_MAX_REVERSE_SPEED = 2.1; // m/s reverse
export const ROBOT_MANUAL_SPEED = 4.0; // m/s manual forward
export const ROBOT_ACCEL = 4.8; // m/s^2
export const ROBOT_BRAKE_DECEL = 9.8; // m/s^2 (Space brake)
export const ROBOT_DRAG_DECEL = 3.0; // m/s^2 coasting drag
export const ROBOT_MAX_TURN_RATE = 1.95; // rad/s (~112 deg/s)
export const ROBOT_TURN_ACCEL = 7.0; // rad/s^2
export const PENDULUM_PITCH_LIMIT = 0.26; // ~15 deg mechanical limit
export const PENDULUM_ROLL_LIMIT = 0.14; // ~8 deg mechanical limit
export const ROBOT_SENSOR_RANGE = 6.5; // Survivor & area coverage sensor radius (m)
export const ROBOT_HAZARD_RANGE = 5.5; // Hazard spectrometer / thermal detection radius (m)
export const ROBOT_COMM_RANGE = 36.0; // Mesh radio range (m)
export const ROBOT_CLEARANCE = 0.58; // Horizontal navigation clearance from solid walls/rubble

export const BATTERY_IDLE_DRAIN_PER_SEC = 0.04; // % per second
export const BATTERY_MOVE_DRAIN_PER_METER = 0.14; // % per meter rolled
export const BATTERY_TERRAIN_FACTOR = 0.08;

export const OPERATING_MODES = {
  AUTONOMOUS: 'AUTONOMOUS',
  MANUAL: 'MANUAL',
  HYBRID: 'HYBRID',
};

export const SIM_STATUS = {
  IDLE: 'IDLE',
  RUNNING: 'RUNNING',
  PAUSED: 'PAUSED',
  COMPLETED: 'COMPLETED',
};

export const ROBOT_STATES = {
  STANDBY: 'STANDBY',
  SEARCHING: 'SEARCHING',
  NAVIGATING: 'NAVIGATING',
  UNDER_SLAB: 'UNDER_SLAB',
  AVOIDING: 'AVOIDING',
  MANUAL: 'MANUAL',
  INVESTIGATING: 'INVESTIGATING',
  FAILED: 'FAILED',
};

export const ROBOT_SPECS = [
  {
    id: 'RB-01',
    callsign: 'ALPHA',
    accentColor: '#38bdf8', // Sky cyan
    shellTint: '#64748b',
    sectorIndex: 0,
    spawnPos: { x: -18.8, z: -16.8 },
  },
  {
    id: 'RB-02',
    callsign: 'BRAVO',
    accentColor: '#34d399', // Emerald
    shellTint: '#525e70',
    sectorIndex: 1,
    spawnPos: { x: -16.4, z: -18.8 },
  },
  {
    id: 'RB-03',
    callsign: 'CHARLIE',
    accentColor: '#f59e0b', // Amber
    shellTint: '#5b6472',
    sectorIndex: 2,
    spawnPos: { x: -16.0, z: -15.8 },
  },
];

export const RESCUE_BASE = {
  x: -17.8,
  z: -17.6,
  radius: 3.8,
};

export const SCENARIOS = {
  UNDER_SLAB_RESCUE: {
    id: 'UNDER_SLAB_RESCUE',
    label: 'Main Demo: Under-Slab Passage & Rescue',
    description:
      'RB-01 approaches the collapsed residential wing, checks vertical clearance beneath a fallen roof slab, enters the dark passage, locates a trapped survivor, and updates RB-02 & RB-03.',
    initialMode: OPERATING_MODES.AUTONOMOUS,
    defaultCameraRobotId: 'RB-01',
    autoStart: true,
  },
  COLLABORATIVE_SEARCH: {
    id: 'COLLABORATIVE_SEARCH',
    label: '1. Collaborative Survivor Search',
    description:
      'All three robots deploy from staging base in Autonomous Mode, navigating broken doorways and rubble to locate all survivors with minimal overlap.',
    initialMode: OPERATING_MODES.AUTONOMOUS,
    defaultCameraRobotId: 'RB-01',
    autoStart: true,
  },
  HAZARD_AVOIDANCE: {
    id: 'HAZARD_AVOIDANCE',
    label: '2. Hazard Detection & Avoidance',
    description:
      'Active chemical, thermal, and electrical hazards block primary corridors. Robots detect hazards on approach, alert the swarm, and dynamically reroute.',
    initialMode: OPERATING_MODES.AUTONOMOUS,
    defaultCameraRobotId: 'RB-02',
    autoStart: true,
  },
  ROBOT_FAILURE: {
    id: 'ROBOT_FAILURE',
    label: '3. Robot Failure & Redistribution',
    description:
      'RB-02 suffers a simulated powertrain/comms failure mid-mission. RB-01 and RB-03 immediately repartition the search sectors and absorb its area.',
    initialMode: OPERATING_MODES.AUTONOMOUS,
    defaultCameraRobotId: 'RB-01',
    autoStart: true,
    failureTriggerTime: 10,
    failureRobotId: 'RB-02',
  },
  HYBRID_CONTROL: {
    id: 'HYBRID_CONTROL',
    label: '4. Hybrid Manual + Autonomous Swarm',
    description:
      'You manually pilot RB-01 using WASD/Arrow keys (or click-to-navigate) while watching its live onboard camera, as RB-02 and RB-03 search autonomously.',
    initialMode: OPERATING_MODES.HYBRID,
    selectedRobotId: 'RB-01',
    defaultCameraRobotId: 'RB-01',
    autoStart: true,
  },
};
