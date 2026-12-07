import React from 'react';
import {
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { SIM_STATUS } from '../../simulation/constants';

export function CommandBar({
  status,
  elapsedTime,
  activeRobotId,
  centerView,
  onChangeCenterView,
  expandedCamera,
  onToggleExpandCamera,
  leftCollapsed,
  onToggleLeft,
  rightCollapsed,
  onToggleRight,
}) {
  const mins = String(Math.floor(elapsedTime / 60)).padStart(2, '0');
  const secs = String(Math.floor(elapsedTime % 60)).padStart(2, '0');

  const statusDot = {
    [SIM_STATUS.IDLE]: 'bg-neutral-500',
    [SIM_STATUS.RUNNING]: 'bg-cyan-400',
    [SIM_STATUS.PAUSED]: 'bg-amber-400',
    [SIM_STATUS.COMPLETED]: 'bg-emerald-400',
  }[status];

  return (
    <header className="h-11 px-3 bg-[#101319] border-b border-[#222733] flex items-center justify-between gap-4 shrink-0 select-none">
      {/* Left: Sidebar Toggle + System Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onToggleLeft}
          title={leftCollapsed ? 'Show Fleet & Mission Sidebar' : 'Hide Fleet & Mission Sidebar'}
          className="p-1.5 rounded text-neutral-400 hover:text-neutral-100 hover:bg-[#1a1f29] transition-colors cursor-pointer"
        >
          {leftCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>

        <div className="flex items-baseline gap-2.5 truncate">
          <span className="text-xs font-semibold tracking-[0.12em] text-neutral-100 uppercase">
            Swarm Rescue Ball
          </span>
          <span className="hidden sm:inline text-[11px] font-mono text-neutral-500">
            SAR TELEOPERATION &amp; AUTONOMOUS COMMAND
          </span>
        </div>
      </div>

      {/* Center: Primary Viewport Switcher */}
      <div className="flex items-center gap-2">
        <div className="flex items-center bg-[#0b0d11] p-0.5 rounded border border-[#222733]">
          <button
            onClick={() => onChangeCenterView('CAMERA')}
            className={`px-3 py-1 rounded-sm text-[11px] font-medium tracking-wide transition-colors cursor-pointer ${
              centerView === 'CAMERA'
                ? 'bg-[#1c222d] text-cyan-300 border border-cyan-500/30'
                : 'text-neutral-400 hover:text-neutral-200 border border-transparent'
            }`}
          >
            Onboard Camera ({activeRobotId})
          </button>
          <button
            onClick={() => onChangeCenterView('SITE_3D')}
            className={`px-3 py-1 rounded-sm text-[11px] font-medium tracking-wide transition-colors cursor-pointer ${
              centerView === 'SITE_3D'
                ? 'bg-[#1c222d] text-cyan-300 border border-cyan-500/30'
                : 'text-neutral-400 hover:text-neutral-200 border border-transparent'
            }`}
          >
            3D Disaster Site
          </button>
        </div>

        <button
          onClick={onToggleExpandCamera}
          title={expandedCamera ? 'Restore Workspace Panels' : 'Expand Center Feed'}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#222733] bg-[#0b0d11] hover:border-neutral-600 text-[11px] text-neutral-300 transition-colors cursor-pointer"
        >
          {expandedCamera ? (
            <>
              <Minimize2 className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden md:inline">Restore</span>
            </>
          ) : (
            <>
              <Maximize2 className="w-3.5 h-3.5 text-neutral-400" />
              <span className="hidden md:inline">Expand</span>
            </>
          )}
        </button>
      </div>

      {/* Right: Mission Status, Clock, Telemetry Sidebar Toggle */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 text-[11px] font-mono text-neutral-300">
          <span className={`w-1.5 h-1.5 rounded-full ${statusDot}`} />
          <span className="tracking-wider">{status}</span>
          <span className="text-neutral-600">|</span>
          <span className="tabular-nums text-neutral-400">
            T+{mins}:{secs}
          </span>
        </div>

        <button
          onClick={onToggleRight}
          title={rightCollapsed ? 'Show Telemetry Sidebar' : 'Hide Telemetry Sidebar'}
          className="p-1.5 rounded text-neutral-400 hover:text-neutral-100 hover:bg-[#1a1f29] transition-colors cursor-pointer"
        >
          {rightCollapsed ? (
            <PanelRightOpen className="w-4 h-4" />
          ) : (
            <PanelRightClose className="w-4 h-4" />
          )}
        </button>
      </div>
    </header>
  );
}
