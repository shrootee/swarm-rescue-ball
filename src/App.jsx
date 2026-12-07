import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SimulationCanvas } from './components/scene/SimulationCanvas';
import { CommandBar } from './components/ui/CommandBar';
import { RobotPanel } from './components/ui/RobotPanel';
import { OnboardCameraPanel } from './components/ui/OnboardCameraPanel';
import { TelemetryPanel } from './components/ui/TelemetryPanel';
import { OPERATING_MODES, SCENARIOS, SIM_STATUS } from './simulation/constants';
import {
  appendLog,
  createSimulationState,
  injectRobotFailure,
  recoverRobot,
  selectRobot,
  setManualNavigationTarget,
  setOperatingMode,
} from './simulation/swarmEngine';

function buildHudSnapshot(sim) {
  return {
    scenarioId: sim.scenarioId,
    mode: sim.mode,
    selectedRobotId: sim.selectedRobotId,
    status: sim.status,
    elapsedTime: sim.elapsedTime,
    obstacles: sim.obstacles,
    hazards: sim.hazards.map((h) => ({ ...h })),
    survivors: sim.survivors.map((s) => ({ ...s })),
    coverageGrid: sim.coverageGrid,
    coveragePercent: sim.coveragePercent,
    commsLinks: sim.commsLinks.map((l) => ({ ...l })),
    logs: [...sim.logs],
    robots: sim.robots.map((r) => ({
      ...r,
      path: r.path ? [...r.path] : [],
      trail: r.trail ? [...r.trail] : [],
    })),
  };
}

const EMPTY_INPUT = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  brake: false,
};

export default function App() {
  const simRef = useRef(null);
  if (!simRef.current) {
    simRef.current = createSimulationState('UNDER_SLAB_RESCUE');
  }

  const [hudState, setHudState] = useState(() => buildHudSnapshot(simRef.current));
  const [activeCameraRobotId, setActiveCameraRobotId] = useState('RB-01');
  const [cameraFrame, setCameraFrame] = useState(null);

  const [centerView, setCenterView] = useState('CAMERA'); // 'CAMERA' | 'SITE_3D'
  const [expandedCamera, setExpandedCamera] = useState(false);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);

  const [showSensorRanges, setShowSensorRanges] = useState(true);
  const [showPaths, setShowPaths] = useState(true);
  const [showCoverage, setShowCoverage] = useState(false);
  const [followSelected, setFollowSelected] = useState(false);
  const [cameraPreset, setCameraPreset] = useState('OVERVIEW');

  const manualInputRef = useRef({ ...EMPTY_INPUT });
  const [manualInputUi, setManualInputUi] = useState({ ...EMPTY_INPUT });

  const syncHud = useCallback(() => {
    if (simRef.current) {
      setHudState(buildHudSnapshot(simRef.current));
    }
  }, []);

  // Keyboard vehicle controls: W/S (forward/reverse), A/D (turn left/right), Space (brake)
  useEffect(() => {
    const mapKey = (e) => {
      if (e.code === 'Space') return 'brake';
      switch (e.key.toLowerCase()) {
        case 'w':
        case 'arrowup':
          return 'forward';
        case 's':
        case 'arrowdown':
          return 'backward';
        case 'a':
        case 'arrowleft':
          return 'left';
        case 'd':
        case 'arrowright':
          return 'right';
        default:
          return null;
      }
    };

    const handleKeyDown = (e) => {
      if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) {
        return;
      }
      const dir = mapKey(e);
      if (!dir) return;
      if (e.code === 'Space' || e.key.startsWith('Arrow')) {
        e.preventDefault();
      }
      if (!manualInputRef.current[dir]) {
        manualInputRef.current[dir] = true;
        setManualInputUi({ ...manualInputRef.current });
      }
    };

    const handleKeyUp = (e) => {
      const dir = mapKey(e);
      if (!dir) return;
      if (manualInputRef.current[dir]) {
        manualInputRef.current[dir] = false;
        setManualInputUi({ ...manualInputRef.current });
      }
    };

    const handleBlur = () => {
      manualInputRef.current = { ...EMPTY_INPUT };
      setManualInputUi({ ...EMPTY_INPUT });
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  const handleVirtualKey = useCallback((dir, pressed) => {
    manualInputRef.current[dir] = pressed;
    setManualInputUi({ ...manualInputRef.current });
  }, []);

  const handleStart = useCallback(() => {
    const sim = simRef.current;
    if (sim.status === SIM_STATUS.COMPLETED) {
      simRef.current = createSimulationState(sim.scenarioId);
      simRef.current.status = SIM_STATUS.RUNNING;
      appendLog(simRef.current, 'SYSTEM', 'Mission restarted.', 'COMMAND');
    } else {
      sim.status = SIM_STATUS.RUNNING;
      appendLog(sim, 'SYSTEM', 'Swarm deployment started.', 'COMMAND');
    }
    syncHud();
  }, [syncHud]);

  const handlePauseResume = useCallback(() => {
    const sim = simRef.current;
    if (sim.status === SIM_STATUS.RUNNING) {
      sim.status = SIM_STATUS.PAUSED;
      appendLog(sim, 'SYSTEM', 'Simulation paused by operator.', 'COMMAND');
    } else if (sim.status === SIM_STATUS.PAUSED) {
      sim.status = SIM_STATUS.RUNNING;
      appendLog(sim, 'SYSTEM', 'Simulation resumed.', 'COMMAND');
    }
    syncHud();
  }, [syncHud]);

  const handleReset = useCallback(() => {
    const currentScenario = simRef.current.scenarioId;
    simRef.current = createSimulationState(currentScenario);
    const camBot = SCENARIOS[currentScenario]?.defaultCameraRobotId || 'RB-01';
    setActiveCameraRobotId(camBot);
    syncHud();
  }, [syncHud]);

  const handleChangeMode = useCallback(
    (newMode) => {
      setOperatingMode(simRef.current, newMode);
      syncHud();
    },
    [syncHud]
  );

  const handleSelectScenario = useCallback(
    (scenarioId) => {
      const nextSim = createSimulationState(scenarioId);
      const spec = SCENARIOS[scenarioId];
      if (spec?.autoStart) {
        nextSim.status = SIM_STATUS.RUNNING;
        appendLog(nextSim, 'SYSTEM', `Deployed scenario: ${spec.label}.`, 'COMMAND');
      }
      simRef.current = nextSim;
      setActiveCameraRobotId(spec?.defaultCameraRobotId || 'RB-01');
      syncHud();
    },
    [syncHud]
  );

  // Switching robots updates both camera feed and telemetry without resetting simulation state
  const handleSelectRobot = useCallback(
    (robotId) => {
      selectRobot(simRef.current, robotId);
      setActiveCameraRobotId(robotId);
      syncHud();
    },
    [syncHud]
  );

  const handleSetManualTarget = useCallback(
    (robotId, x, z) => {
      setManualNavigationTarget(simRef.current, robotId, x, z);
      syncHud();
    },
    [syncHud]
  );

  const handleInjectFailure = useCallback(
    (robotId) => {
      injectRobotFailure(simRef.current, robotId);
      syncHud();
    },
    [syncHud]
  );

  const handleRecoverRobot = useCallback(
    (robotId) => {
      recoverRobot(simRef.current, robotId);
      syncHud();
    },
    [syncHud]
  );

  const handleToggleExpandCamera = useCallback(() => {
    setExpandedCamera((prev) => {
      const next = !prev;
      if (next) {
        setCenterView('CAMERA');
      }
      return next;
    });
  }, []);

  const isManualOrHybrid =
    hudState.mode === OPERATING_MODES.MANUAL || hudState.mode === OPERATING_MODES.HYBRID;

  return (
    <div className="w-screen h-screen flex flex-col bg-[#0b0d11] text-neutral-100 overflow-hidden">
      <CommandBar
        status={hudState.status}
        elapsedTime={hudState.elapsedTime}
        activeRobotId={activeCameraRobotId}
        centerView={centerView}
        onChangeCenterView={(view) => {
          setCenterView(view);
          if (view === 'SITE_3D') setExpandedCamera(false);
        }}
        expandedCamera={expandedCamera}
        onToggleExpandCamera={handleToggleExpandCamera}
        leftCollapsed={leftCollapsed}
        onToggleLeft={() => {
          setExpandedCamera(false);
          setLeftCollapsed((v) => !v);
        }}
        rightCollapsed={rightCollapsed}
        onToggleRight={() => {
          setExpandedCamera(false);
          setRightCollapsed((v) => !v);
        }}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Collapsible Left Sidebar: Units & Mission Controls */}
        <RobotPanel
          collapsed={leftCollapsed || expandedCamera}
          robots={hudState.robots}
          selectedRobotId={hudState.selectedRobotId}
          mode={hudState.mode}
          status={hudState.status}
          scenarioId={hudState.scenarioId}
          manualInput={manualInputUi}
          showSensorRanges={showSensorRanges}
          showPaths={showPaths}
          showCoverage={showCoverage}
          followSelected={followSelected}
          onSelectRobot={handleSelectRobot}
          onInjectFailure={handleInjectFailure}
          onRecoverRobot={handleRecoverRobot}
          onStart={handleStart}
          onPauseResume={handlePauseResume}
          onReset={handleReset}
          onChangeMode={handleChangeMode}
          onSelectScenario={handleSelectScenario}
          onToggleSensorRanges={() => setShowSensorRanges((v) => !v)}
          onTogglePaths={() => setShowPaths((v) => !v)}
          onToggleCoverage={() => setShowCoverage((v) => !v)}
          onToggleFollow={() => setFollowSelected((v) => !v)}
          onVirtualKey={handleVirtualKey}
        />

        {/* Centerpiece: Large Live Onboard Camera Feed + Persistent 3D Site Canvas */}
        <main className="flex-1 relative min-w-0 bg-[#090b0f] overflow-hidden">
          {centerView === 'CAMERA' && (
            <OnboardCameraPanel
              robots={hudState.robots}
              activeCameraRobotId={activeCameraRobotId}
              onSelectCameraRobot={handleSelectRobot}
              frameData={cameraFrame}
              expandedCamera={expandedCamera}
              onToggleExpandCamera={handleToggleExpandCamera}
            />
          )}

          {/* Persistent 3D Canvas: full center when SITE_3D, sleek bottom-right inset when CAMERA, hidden offscreen when expanded */}
          <div
            className={
              centerView === 'SITE_3D'
                ? 'absolute inset-0 z-10'
                : expandedCamera
                ? 'absolute bottom-0 right-0 w-px h-px opacity-0 pointer-events-none overflow-hidden'
                : 'hidden sm:block absolute bottom-6 right-6 w-72 h-44 rounded border border-[#283040] bg-[#0b0d11] overflow-hidden z-20'
            }
          >
            <SimulationCanvas
              simState={hudState}
              simRef={simRef}
              manualInputRef={manualInputRef}
              onHudSync={syncHud}
              activeCameraRobotId={activeCameraRobotId}
              onCameraFrame={setCameraFrame}
              selectedRobotId={hudState.selectedRobotId}
              onSelectRobot={handleSelectRobot}
              onSetManualTarget={handleSetManualTarget}
              showSensorRanges={showSensorRanges}
              showPaths={showPaths}
              showCoverage={showCoverage}
              followSelected={followSelected}
              cameraPreset={cameraPreset}
            />

            {/* Inset Header Overlay when in CAMERA mode */}
            {centerView === 'CAMERA' && !expandedCamera && (
              <div className="absolute top-1.5 left-1.5 right-1.5 flex items-center justify-between pointer-events-none">
                <span className="px-1.5 py-0.5 rounded bg-[#090b0f]/80 border border-[#283040] text-[9px] font-mono text-neutral-300">
                  3D SITE TACTICAL
                </span>
                <button
                  onClick={() => setCenterView('SITE_3D')}
                  className="pointer-events-auto px-1.5 py-0.5 rounded bg-[#090b0f]/85 hover:bg-[#161c26] border border-[#283040] text-[9px] font-mono text-cyan-300 cursor-pointer"
                >
                  Open Full 3D
                </button>
              </div>
            )}

            {/* 3D Site Controls Overlay when in SITE_3D mode */}
            {centerView === 'SITE_3D' && (
              <>
                <div className="absolute top-3 right-3 flex items-center gap-2 z-20">
                  <button
                    onClick={() =>
                      setCameraPreset((p) => (p === 'OVERVIEW' ? 'TOPDOWN' : 'OVERVIEW'))
                    }
                    className="px-2.5 py-1 rounded bg-[#0f1218]/90 border border-[#283040] text-[11px] font-mono text-neutral-200 hover:border-neutral-600 cursor-pointer"
                  >
                    View: {cameraPreset === 'OVERVIEW' ? '3D Perspective' : 'Top-Down'}
                  </button>
                  <button
                    onClick={() => setCenterView('CAMERA')}
                    className="px-2.5 py-1 rounded bg-[#161c26]/95 border border-cyan-500/40 text-[11px] font-mono text-cyan-200 cursor-pointer"
                  >
                    Return to Camera Feed
                  </button>
                </div>

                <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded bg-[#0f1218]/85 border border-[#283040] text-[11px] font-mono text-neutral-400 pointer-events-none">
                  Orbit: Drag · Zoom: Scroll · Pan: Right-Drag
                  {isManualOrHybrid ? ' · Click Terrain: Waypoint' : ''}
                </div>
              </>
            )}
          </div>

          {/* Minimal Idle Start Banner */}
          {hudState.status === SIM_STATUS.IDLE && (
            <div className="absolute top-14 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded bg-[#101319]/95 border border-[#283040] text-xs text-neutral-200 flex items-center gap-3 z-30">
              <span>Swarm standing by at SAR Staging Base.</span>
              <button
                onClick={handleStart}
                className="px-2.5 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/50 text-cyan-200 font-medium cursor-pointer"
              >
                Start Mission
              </button>
            </div>
          )}
        </main>

        {/* Collapsible Right Sidebar: Selected Robot Telemetry & Alerts */}
        <TelemetryPanel
          collapsed={rightCollapsed || expandedCamera}
          simState={hudState}
          selectedRobotId={activeCameraRobotId}
        />
      </div>
    </div>
  );
}
