import React, { useState } from 'react';

const LOG_TYPE_COLOR = {
  SYSTEM: 'text-neutral-300',
  MESH: 'text-cyan-300',
  SURVIVOR: 'text-emerald-300',
  ALERT: 'text-amber-300',
  FAULT: 'text-red-400',
  MODE: 'text-neutral-300',
};

function headingDegFromRad(rad) {
  const dirX = Math.sin(rad || 0);
  const dirZ = Math.cos(rad || 0);
  return Math.round(((Math.atan2(dirX, -dirZ) * 180) / Math.PI + 360) % 360);
}

export function TelemetryPanel({ collapsed, simState, selectedRobotId }) {
  const [activeTab, setActiveTab] = useState('COMM'); // 'ALERTS' | 'COMM'

  if (collapsed) return null;

  const robot =
    simState.robots.find((r) => r.id === selectedRobotId) || simState.robots[0];
  const detectedSurvivors = simState.survivors.filter((s) => s.detected);
  const detectedHazards = simState.hazards.filter((h) => h.detected);

  const missionProgress = Math.min(
    100,
    Math.round(
      simState.coveragePercent * 0.45 +
        (detectedSurvivors.length / Math.max(1, simState.survivors.length)) * 55
    )
  );

  const hdg = headingDegFromRad(robot.heading);
  const rays = robot.sensorRays || { left: 12, center: 12, right: 12 };
  const pitchDeg = (((robot.pendulumPitch || 0) * 180) / Math.PI).toFixed(1);
  const rollDeg = (((robot.pendulumRoll || 0) * 180) / Math.PI).toFixed(1);
  const totalAlerts = detectedSurvivors.length + detectedHazards.length;

  return (
    <aside className="w-80 bg-[#101319] border-l border-[#222733] flex flex-col shrink-0 overflow-hidden select-none">
      {/* Selected Robot Live Telemetry */}
      <div className="p-3.5 border-b border-[#222733] shrink-0">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-400">
            Unit Telemetry · {robot.id}
          </span>
          <span
            className={`text-[10px] font-mono font-medium ${
              robot.failed ? 'text-red-400' : 'text-cyan-300'
            }`}
          >
            {robot.state}
          </span>
        </div>

        {/* Battery Bar */}
        <div className="mb-3">
          <div className="flex justify-between text-[11px] font-mono mb-1 tabular-nums">
            <span className="text-neutral-400">BATTERY</span>
            <span className="text-neutral-200">{robot.battery.toFixed(1)}%</span>
          </div>
          <div className="w-full h-1.5 bg-[#1a1f29] rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-150 ${
                robot.failed
                  ? 'bg-red-500/70'
                  : robot.battery > 25
                  ? 'bg-cyan-400'
                  : 'bg-amber-400'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, robot.battery))}%` }}
            />
          </div>
        </div>

        {/* Clean 2-Column Engineering Readout */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px] font-mono bg-[#0b0d11] border border-[#1f2430] rounded p-2.5 tabular-nums">
          <div>
            <span className="text-[9px] text-neutral-500 block">COORDINATES</span>
            <span className="text-neutral-200">
              {robot.x.toFixed(2)}, {robot.z.toFixed(2)}
            </span>
          </div>
          <div>
            <span className="text-[9px] text-neutral-500 block">HEADING / TURN</span>
            <span className="text-neutral-200">
              {String(hdg).padStart(3, '0')}° · {(robot.angularVel || 0).toFixed(1)}r/s
            </span>
          </div>
          <div>
            <span className="text-[9px] text-neutral-500 block">LINEAR SPEED</span>
            <span className="text-neutral-200">
              {(robot.linearSpeed || 0) >= 0 ? '+' : ''}
              {(robot.linearSpeed || 0).toFixed(2)} m/s
            </span>
          </div>
          <div>
            <span className="text-[9px] text-neutral-500 block">ODOMETRY</span>
            <span className="text-neutral-200">{robot.distanceTraveled.toFixed(1)} m</span>
          </div>
          <div>
            <span className="text-[9px] text-neutral-500 block">PENDULUM P / R</span>
            <span className="text-neutral-200">
              {pitchDeg}° / {rollDeg}°
            </span>
          </div>
          <div>
            <span className="text-[9px] text-neutral-500 block">OVERHEAD CLR</span>
            <span className={robot.underSlab ? 'text-cyan-300' : 'text-neutral-300'}>
              {robot.underSlab
                ? `${robot.overheadClearance?.toFixed(2)}m SLAB`
                : 'OPEN SKY'}
            </span>
          </div>
          <div className="col-span-2 pt-1 border-t border-[#1a1f29] flex items-center justify-between">
            <span className="text-[9px] text-neutral-500">RANGEFINDER L / C / R</span>
            <span className="text-neutral-200">
              {rays.left.toFixed(1)}m · {rays.center.toFixed(1)}m · {rays.right.toFixed(1)}m
            </span>
          </div>
        </div>
      </div>

      {/* Swarm Mission Overview */}
      <div className="p-3.5 border-b border-[#222733] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-400">
            Mission Progress
          </span>
          <span className="text-[11px] font-mono text-cyan-300 tabular-nums">
            {missionProgress}%
          </span>
        </div>

        <div>
          <div className="flex justify-between text-[11px] font-mono mb-1 tabular-nums">
            <span className="text-neutral-400">SEARCH COVERAGE</span>
            <span className="text-neutral-200">{simState.coveragePercent.toFixed(1)}%</span>
          </div>
          <div className="w-full h-1.5 bg-[#1a1f29] rounded-full overflow-hidden">
            <div
              className="h-full bg-cyan-400/90 transition-all duration-200"
              style={{ width: `${Math.min(100, simState.coveragePercent)}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
          <div className="bg-[#0b0d11] border border-[#1f2430] rounded px-2.5 py-1.5 flex items-center justify-between">
            <span className="text-neutral-500 text-[10px]">SURVIVORS</span>
            <span className="text-emerald-400 font-semibold">
              {detectedSurvivors.length}/{simState.survivors.length}
            </span>
          </div>
          <div className="bg-[#0b0d11] border border-[#1f2430] rounded px-2.5 py-1.5 flex items-center justify-between">
            <span className="text-neutral-500 text-[10px]">HAZARDS</span>
            <span className="text-amber-400 font-semibold">
              {detectedHazards.length}/{simState.hazards.length}
            </span>
          </div>
        </div>
      </div>

      {/* Tabs: Comm Log & Alerts */}
      <div className="px-3.5 pt-2.5 border-b border-[#222733] flex items-center gap-4 shrink-0">
        <button
          onClick={() => setActiveTab('COMM')}
          className={`pb-2 text-[11px] font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'COMM'
              ? 'border-cyan-400 text-neutral-100'
              : 'border-transparent text-neutral-500 hover:text-neutral-300'
          }`}
        >
          Comm &amp; Event Log ({simState.logs.length})
        </button>
        <button
          onClick={() => setActiveTab('ALERTS')}
          className={`pb-2 text-[11px] font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'ALERTS'
              ? 'border-cyan-400 text-neutral-100'
              : 'border-transparent text-neutral-500 hover:text-neutral-300'
          }`}
        >
          Alerts ({totalAlerts})
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-1.5 font-mono text-[11px]">
        {activeTab === 'COMM' ? (
          simState.logs.map((entry) => (
            <div
              key={entry.id}
              className="py-1.5 px-2 rounded bg-[#0b0d11] border border-[#1a1f28]"
            >
              <div className="flex items-center justify-between text-[9px] text-neutral-500 mb-0.5">
                <span className={LOG_TYPE_COLOR[entry.type] || 'text-neutral-400'}>
                  {entry.type} · {entry.source}
                </span>
                <span>{entry.time}</span>
              </div>
              <div className="text-neutral-300 leading-snug">{entry.message}</div>
            </div>
          ))
        ) : totalAlerts === 0 ? (
          <div className="text-neutral-500 text-center py-6">
            No survivor or hazard alerts recorded yet.
          </div>
        ) : (
          <>
            {detectedSurvivors.map((s) => (
              <div
                key={s.id}
                className="p-2 rounded bg-[#0c1614] border border-emerald-900/60"
              >
                <div className="flex justify-between text-emerald-300 font-semibold">
                  <span>
                    {s.id} · {s.detectedBy}
                  </span>
                  <span>
                    ({s.x.toFixed(1)}, {s.z.toFixed(1)})
                  </span>
                </div>
                <div className="text-[10px] text-emerald-400/80 mt-0.5">
                  {s.vitals}
                </div>
              </div>
            ))}
            {detectedHazards.map((h) => (
              <div
                key={h.id}
                className="p-2 rounded bg-[#18130c] border border-amber-900/60"
              >
                <div className="flex justify-between text-amber-300 font-semibold">
                  <span>
                    {h.id} · {h.severity}
                  </span>
                  <span>
                    ({h.x.toFixed(1)}, {h.z.toFixed(1)})
                  </span>
                </div>
                <div className="text-[10px] text-neutral-300 mt-0.5">
                  {h.label} ({h.detectedBy})
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </aside>
  );
}
