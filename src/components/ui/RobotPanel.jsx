import React from 'react';
import {
  OPERATING_MODES,
  ROBOT_STATES,
  SCENARIOS,
  SIM_STATUS,
} from '../../simulation/constants';

const STATE_LABEL_COLOR = {
  [ROBOT_STATES.STANDBY]: 'text-neutral-400',
  [ROBOT_STATES.SEARCHING]: 'text-emerald-400',
  [ROBOT_STATES.NAVIGATING]: 'text-cyan-300',
  [ROBOT_STATES.UNDER_SLAB]: 'text-cyan-400',
  [ROBOT_STATES.AVOIDING]: 'text-amber-400',
  [ROBOT_STATES.MANUAL]: 'text-cyan-300',
  [ROBOT_STATES.INVESTIGATING]: 'text-cyan-300',
  [ROBOT_STATES.FAILED]: 'text-red-400',
};

export function RobotPanel({
  collapsed,
  robots,
  selectedRobotId,
  mode,
  status,
  scenarioId,
  manualInput,
  showSensorRanges,
  showPaths,
  showCoverage,
  followSelected,
  onSelectRobot,
  onInjectFailure,
  onRecoverRobot,
  onStart,
  onPauseResume,
  onReset,
  onChangeMode,
  onSelectScenario,
  onToggleSensorRanges,
  onTogglePaths,
  onToggleCoverage,
  onToggleFollow,
  onVirtualKey,
}) {
  if (collapsed) return null;

  const showVehiclePad =
    mode === OPERATING_MODES.MANUAL || mode === OPERATING_MODES.HYBRID;
  const selectedRobot = robots.find((r) => r.id === selectedRobotId) || robots[0];
  const scenario = SCENARIOS[scenarioId];

  return (
    <aside className="w-72 bg-[#101319] border-r border-[#222733] flex flex-col shrink-0 overflow-y-auto select-none">
      {/* Section 1: Fleet Selection */}
      <div className="p-3.5 border-b border-[#222733]">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-400">
            Swarm Units
          </span>
          <span className="text-[11px] font-mono text-neutral-500 tabular-nums">
            {robots.filter((r) => !r.failed).length}/3 ONLINE
          </span>
        </div>

        <div className="space-y-1.5">
          {robots.map((robot) => {
            const isSelected = robot.id === selectedRobotId;
            return (
              <div
                key={robot.id}
                onClick={() => onSelectRobot(robot.id)}
                className={`px-3 py-2.5 rounded border transition-colors cursor-pointer ${
                  robot.failed
                    ? isSelected
                      ? 'bg-[#191316] border-red-500/60'
                      : 'bg-[#141114] border-red-900/50 hover:border-red-700/60'
                    : isSelected
                    ? 'bg-[#161c26] border-cyan-500/60'
                    : 'bg-[#0d1016] border-[#1f2430] hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        robot.failed
                          ? 'bg-red-500'
                          : isSelected
                          ? 'bg-cyan-400'
                          : 'bg-emerald-400'
                      }`}
                    />
                    <span className="text-xs font-mono font-semibold text-neutral-100">
                      {robot.id}
                    </span>
                    <span className="text-[10px] font-mono text-neutral-500">
                      {robot.callsign}
                    </span>
                  </div>
                  <span
                    className={`text-[10px] font-mono font-medium ${
                      STATE_LABEL_COLOR[robot.state] || 'text-neutral-400'
                    }`}
                  >
                    {robot.state}
                  </span>
                </div>

                {/* Minimal battery & speed strip */}
                <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400 mb-1.5 tabular-nums">
                  <span>BAT {robot.battery.toFixed(0)}%</span>
                  <span>
                    {robot.linearSpeed >= 0 ? '+' : ''}
                    {robot.linearSpeed?.toFixed(1) ?? robot.speed.toFixed(1)} m/s
                  </span>
                  <span className="text-neutral-500">
                    {robot.underSlab ? 'UNDER SLAB' : robot.assignedSectorLabel}
                  </span>
                </div>

                <div className="w-full h-1 bg-[#1e2430] rounded-full overflow-hidden mb-2">
                  <div
                    className={`h-full transition-all duration-150 ${
                      robot.failed
                        ? 'bg-red-500/60'
                        : robot.battery > 25
                        ? 'bg-cyan-400/80'
                        : 'bg-amber-400'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, robot.battery))}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-mono text-neutral-500 tabular-nums">
                    ({robot.x.toFixed(1)}, {robot.z.toFixed(1)})
                  </span>
                  {!robot.failed ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onInjectFailure(robot.id);
                      }}
                      className="px-1.5 py-0.5 rounded border border-[#2a2f3c] text-neutral-400 hover:text-red-300 hover:border-red-800/70 transition-colors cursor-pointer"
                    >
                      Simulate Fault
                    </button>
                  ) : (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onRecoverRobot(robot.id);
                      }}
                      className="px-1.5 py-0.5 rounded border border-emerald-800/70 text-emerald-300 hover:bg-emerald-950/40 transition-colors cursor-pointer"
                    >
                      Restore
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 2: Mission & Operating Mode Controls */}
      <div className="p-3.5 border-b border-[#222733] space-y-3">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-400 block">
          Mission Controls
        </span>

        {/* Start / Pause / Reset */}
        <div className="grid grid-cols-2 gap-2">
          {status === SIM_STATUS.IDLE || status === SIM_STATUS.COMPLETED ? (
            <button
              onClick={onStart}
              className="py-1.5 px-3 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/50 text-cyan-200 text-xs font-medium transition-colors cursor-pointer"
            >
              {status === SIM_STATUS.COMPLETED ? 'Restart' : 'Start Mission'}
            </button>
          ) : (
            <button
              onClick={onPauseResume}
              className="py-1.5 px-3 rounded bg-[#181d26] hover:bg-[#1f2633] border border-[#2d3444] text-neutral-200 text-xs font-medium transition-colors cursor-pointer"
            >
              {status === SIM_STATUS.RUNNING ? 'Pause' : 'Resume'}
            </button>
          )}
          <button
            onClick={onReset}
            className="py-1.5 px-3 rounded bg-[#0d1016] hover:bg-[#171b24] border border-[#222733] text-neutral-300 text-xs font-medium transition-colors cursor-pointer"
          >
            Reset
          </button>
        </div>

        {/* Operating Mode */}
        <div>
          <label className="text-[10px] font-mono text-neutral-500 block mb-1">
            OPERATING MODE
          </label>
          <div className="grid grid-cols-3 bg-[#0b0d11] p-0.5 rounded border border-[#222733]">
            {[
              { id: OPERATING_MODES.AUTONOMOUS, label: 'Auto' },
              { id: OPERATING_MODES.MANUAL, label: 'Manual' },
              { id: OPERATING_MODES.HYBRID, label: 'Hybrid' },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => onChangeMode(m.id)}
                className={`py-1 rounded-sm text-[11px] font-medium transition-colors cursor-pointer ${
                  mode === m.id
                    ? 'bg-[#1c2330] text-cyan-300 border border-cyan-500/35'
                    : 'text-neutral-400 hover:text-neutral-200 border border-transparent'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scenario Selector */}
        <div>
          <label className="text-[10px] font-mono text-neutral-500 block mb-1">
            DEMONSTRATION SCENARIO
          </label>
          <select
            aria-label="Demonstration Scenario"
            value={scenarioId}
            onChange={(e) => onSelectScenario(e.target.value)}
            className="w-full bg-[#0b0d11] border border-[#222733] focus:border-cyan-500/60 text-neutral-200 text-xs rounded px-2.5 py-1.5 focus:outline-none cursor-pointer"
          >
            {Object.values(SCENARIOS).map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.label}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-[11px] text-neutral-400 leading-relaxed">
            {scenario?.description}
          </p>
        </div>

        {/* 3D Site Tactical Layers */}
        <div>
          <label className="text-[10px] font-mono text-neutral-500 block mb-1.5">
            3D SITE LAYERS
          </label>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            {[
              { label: 'Sensor Rings', active: showSensorRanges, onClick: onToggleSensorRanges },
              { label: 'Paths', active: showPaths, onClick: onTogglePaths },
              { label: 'Coverage Tint', active: showCoverage, onClick: onToggleCoverage },
              { label: 'Follow Unit', active: followSelected, onClick: onToggleFollow },
            ].map((item) => (
              <button
                key={item.label}
                onClick={item.onClick}
                className={`px-2 py-1 rounded border text-left transition-colors cursor-pointer ${
                  item.active
                    ? 'bg-[#151c26] border-cyan-500/40 text-cyan-200'
                    : 'bg-[#0b0d11] border-[#1e232e] text-neutral-500 hover:text-neutral-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Section 3: Vehicle Steering Controls (Manual / Hybrid) */}
      {showVehiclePad && (
        <div className="p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-300">
              Vehicle Drive · {selectedRobot?.id}
            </span>
            <span className="text-[10px] font-mono text-neutral-500">WASD / SPACE</span>
          </div>

          <div className="grid grid-cols-3 gap-1.5 w-36 mx-auto">
            <div />
            <button
              onPointerDown={() => onVirtualKey('forward', true)}
              onPointerUp={() => onVirtualKey('forward', false)}
              onPointerLeave={() => onVirtualKey('forward', false)}
              className={`h-8 rounded border font-mono text-xs cursor-pointer ${
                manualInput.forward
                  ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                  : 'bg-[#0b0d11] border-[#222733] text-neutral-300 hover:border-neutral-600'
              }`}
            >
              W
            </button>
            <div />
            <button
              onPointerDown={() => onVirtualKey('left', true)}
              onPointerUp={() => onVirtualKey('left', false)}
              onPointerLeave={() => onVirtualKey('left', false)}
              className={`h-8 rounded border font-mono text-xs cursor-pointer ${
                manualInput.left
                  ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                  : 'bg-[#0b0d11] border-[#222733] text-neutral-300 hover:border-neutral-600'
              }`}
            >
              A
            </button>
            <button
              onPointerDown={() => onVirtualKey('backward', true)}
              onPointerUp={() => onVirtualKey('backward', false)}
              onPointerLeave={() => onVirtualKey('backward', false)}
              className={`h-8 rounded border font-mono text-xs cursor-pointer ${
                manualInput.backward
                  ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                  : 'bg-[#0b0d11] border-[#222733] text-neutral-300 hover:border-neutral-600'
              }`}
            >
              S
            </button>
            <button
              onPointerDown={() => onVirtualKey('right', true)}
              onPointerUp={() => onVirtualKey('right', false)}
              onPointerLeave={() => onVirtualKey('right', false)}
              className={`h-8 rounded border font-mono text-xs cursor-pointer ${
                manualInput.right
                  ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                  : 'bg-[#0b0d11] border-[#222733] text-neutral-300 hover:border-neutral-600'
              }`}
            >
              D
            </button>
          </div>

          <button
            onPointerDown={() => onVirtualKey('brake', true)}
            onPointerUp={() => onVirtualKey('brake', false)}
            onPointerLeave={() => onVirtualKey('brake', false)}
            className={`w-full py-1.5 rounded border font-mono text-[11px] tracking-wider cursor-pointer ${
              manualInput.brake
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-[#0b0d11] border-[#222733] text-neutral-300 hover:border-neutral-600'
            }`}
          >
            SPACE — BRAKE
          </button>

          <p className="text-[10px] text-neutral-500 leading-snug">
            W/S drives forward &amp; reverse along heading; A/D steers; pendulum camera stays forward-facing. Click 3D site map for waypoint.
          </p>
        </div>
      )}
    </aside>
  );
}
