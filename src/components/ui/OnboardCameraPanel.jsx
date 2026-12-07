import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, WifiOff } from 'lucide-react';
import {
  ONBOARD_CAM_H,
  ONBOARD_CAM_W,
} from '../scene/OnboardCameraCapture';
import { ROBOT_SENSOR_RANGE } from '../../simulation/constants';

const SRGB_LUT = (() => {
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    lut[i] = Math.min(255, Math.round(Math.pow(i / 255, 1 / 2.2) * 255));
  }
  return lut;
})();

const THERMAL_LUT = (() => {
  const lut = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let r = 0;
    let g = 0;
    let b = 0;
    if (t < 0.25) {
      const k = t / 0.25;
      r = Math.round(18 + k * 70);
      g = Math.round(12 + k * 14);
      b = Math.round(58 + k * 95);
    } else if (t < 0.55) {
      const k = (t - 0.25) / 0.3;
      r = Math.round(88 + k * 135);
      g = Math.round(26 + k * 42);
      b = Math.round(153 - k * 85);
    } else if (t < 0.82) {
      const k = (t - 0.55) / 0.27;
      r = Math.round(223 + k * 32);
      g = Math.round(68 + k * 128);
      b = Math.round(68 - k * 52);
    } else {
      const k = (t - 0.82) / 0.18;
      r = 255;
      g = Math.round(196 + k * 59);
      b = Math.round(16 + k * 215);
    }
    lut[i * 3] = r;
    lut[i * 3 + 1] = g;
    lut[i * 3 + 2] = b;
  }
  return lut;
})();

function headingToCompass(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

export function OnboardCameraPanel({
  robots,
  activeCameraRobotId,
  onSelectCameraRobot,
  frameData,
  expandedCamera,
  onToggleExpandCamera,
}) {
  const canvasRef = useRef(null);
  const imageDataRef = useRef(null);
  const [thermalMode, setThermalMode] = useState(false);
  const [showDistances, setShowDistances] = useState(true);
  const [showMarkers, setShowMarkers] = useState(true);
  const [showRadar, setShowRadar] = useState(true);

  const activeRobot = robots.find((r) => r.id === activeCameraRobotId) || robots[0];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frameData) return;
    const ctx = canvas.getContext('2d');

    if (frameData.failed || !frameData.pixels) {
      ctx.fillStyle = '#090b0f';
      ctx.fillRect(0, 0, ONBOARD_CAM_W, ONBOARD_CAM_H);
      return;
    }

    if (!imageDataRef.current) {
      imageDataRef.current = ctx.createImageData(ONBOARD_CAM_W, ONBOARD_CAM_H);
    }

    const src = frameData.pixels;
    const dst = imageDataRef.current.data;
    const W = ONBOARD_CAM_W;
    const H = ONBOARD_CAM_H;

    const hotspots = thermalMode
      ? frameData.markers.map((m) => ({
          u: m.u,
          v: m.v,
          radius: m.kind === 'SURVIVOR' ? 38 : 48,
          boost: m.kind === 'SURVIVOR' ? 145 : 130,
        }))
      : [];

    for (let y = 0; y < H; y++) {
      const srcRow = (H - 1 - y) * W * 4;
      const dstRow = y * W * 4;
      for (let x = 0; x < W; x++) {
        const sIdx = srcRow + x * 4;
        const dIdx = dstRow + x * 4;
        const r = src[sIdx];
        const g = src[sIdx + 1];
        const b = src[sIdx + 2];

        if (!thermalMode) {
          dst[dIdx] = SRGB_LUT[r];
          dst[dIdx + 1] = SRGB_LUT[g];
          dst[dIdx + 2] = SRGB_LUT[b];
          dst[dIdx + 3] = 255;
        } else {
          let lum = Math.min(255, Math.round((0.299 * r + 0.587 * g + 0.114 * b) * 0.72 + 18));
          for (let h = 0; h < hotspots.length; h++) {
            const hs = hotspots[h];
            const dist = Math.hypot(x - hs.u, y - hs.v);
            if (dist < hs.radius) {
              lum = Math.min(255, lum + Math.round((1 - dist / hs.radius) * hs.boost));
            }
          }
          const lutIdx = lum * 3;
          dst[dIdx] = THERMAL_LUT[lutIdx];
          dst[dIdx + 1] = THERMAL_LUT[lutIdx + 1];
          dst[dIdx + 2] = THERMAL_LUT[lutIdx + 2];
          dst[dIdx + 3] = 255;
        }
      }
    }

    ctx.putImageData(imageDataRef.current, 0, 0);
  }, [frameData, thermalMode]);

  const tel = frameData?.telemetry;
  const rays = tel?.sensorRays || { left: 12, center: 12, right: 12 };
  const pitchDeg = tel ? ((tel.pendulumPitch || 0) * 180) / Math.PI : 0;
  const rollDeg = tel ? ((tel.pendulumRoll || 0) * 180) / Math.PI : 0;

  return (
    <div className="w-full h-full flex flex-col bg-[#090b0f] select-none">
      {/* Camera Feed Header Strip */}
      <div className="h-10 px-3 bg-[#0f1218] border-b border-[#222733] flex items-center justify-between gap-3 shrink-0">
        {/* Robot Camera Switcher */}
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-neutral-400 hidden sm:inline">
            Pendulum Feed
          </span>
          <div className="flex items-center bg-[#090b0f] p-0.5 rounded border border-[#222733]">
            {robots.map((r) => (
              <button
                key={r.id}
                onClick={() => onSelectCameraRobot(r.id)}
                className={`px-2.5 py-0.5 rounded-sm text-[11px] font-mono font-medium transition-colors cursor-pointer ${
                  r.id === activeCameraRobotId
                    ? 'bg-[#1c2330] text-cyan-300 border border-cyan-500/40'
                    : r.failed
                    ? 'text-red-400/80 hover:text-red-300 border border-transparent'
                    : 'text-neutral-400 hover:text-neutral-200 border border-transparent'
                }`}
              >
                {r.id}
              </button>
            ))}
          </div>
        </div>

        {/* Thermal & Overlay Toggles */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setThermalMode((v) => !v)}
            className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
              thermalMode
                ? 'bg-amber-950/70 text-amber-200 border-amber-500/60'
                : 'bg-[#090b0f] text-neutral-300 border-[#222733] hover:border-neutral-600'
            }`}
          >
            {thermalMode ? 'Thermal IR (Sim)' : 'Optical RGB'}
          </button>

          <button
            onClick={() => setShowDistances((v) => !v)}
            className={`px-2 py-1 rounded text-[11px] border transition-colors cursor-pointer hidden md:inline-block ${
              showDistances
                ? 'bg-[#151c26] border-cyan-500/40 text-cyan-200'
                : 'bg-[#090b0f] border-[#222733] text-neutral-500 hover:text-neutral-300'
            }`}
          >
            Ranges
          </button>

          <button
            onClick={() => setShowMarkers((v) => !v)}
            className={`px-2 py-1 rounded text-[11px] border transition-colors cursor-pointer hidden md:inline-block ${
              showMarkers
                ? 'bg-[#151c26] border-cyan-500/40 text-cyan-200'
                : 'bg-[#090b0f] border-[#222733] text-neutral-500 hover:text-neutral-300'
            }`}
          >
            Detections
          </button>

          <button
            onClick={() => setShowRadar((v) => !v)}
            className={`px-2 py-1 rounded text-[11px] border transition-colors cursor-pointer hidden md:inline-block ${
              showRadar
                ? 'bg-[#151c26] border-cyan-500/40 text-cyan-200'
                : 'bg-[#090b0f] border-[#222733] text-neutral-500 hover:text-neutral-300'
            }`}
          >
            Radar
          </button>

          {onToggleExpandCamera && (
            <button
              onClick={onToggleExpandCamera}
              title={expandedCamera ? 'Exit Expanded View' : 'Expand Camera View'}
              className="ml-1 p-1.5 rounded border border-[#222733] bg-[#090b0f] hover:border-neutral-600 text-neutral-300 cursor-pointer"
            >
              {expandedCamera ? (
                <Minimize2 className="w-3.5 h-3.5 text-cyan-400" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Main Camera Viewport Container (centered 5:3 live WebGL feed with 1:1 aligned overlays) */}
      <div className="flex-1 min-h-0 p-3 flex items-center justify-center bg-[#090b0f]">
        <div className="relative w-full h-full max-w-full max-h-full flex items-center justify-center">
          <div className="relative aspect-[5/3] max-h-full max-w-full w-full border border-[#222733] rounded bg-black overflow-hidden">
            <canvas
              ref={canvasRef}
              width={ONBOARD_CAM_W}
              height={ONBOARD_CAM_H}
              className="w-full h-full block"
            />

            {/* Offline / Link Lost State */}
            {activeRobot?.failed && (
              <div className="absolute inset-0 bg-[#090b0f]/90 flex flex-col items-center justify-center text-red-400 gap-1.5">
                <WifiOff className="w-6 h-6" />
                <span className="text-xs font-mono font-semibold tracking-wider">
                  {activeRobot.id} VIDEO FEED UNAVAILABLE
                </span>
                <span className="text-[11px] text-neutral-500 font-mono">
                  UNIT OFFLINE — SELECT ANOTHER UNIT ABOVE
                </span>
              </div>
            )}

            {/* Live HUD Overlays */}
            {!activeRobot?.failed && tel && (
              <div className="absolute inset-0 pointer-events-none font-mono">
                {/* Top-Left Telemetry Strip */}
                <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-[#090b0f]/80 border border-[#283040] text-neutral-200 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                    {activeRobot.id}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#090b0f]/80 border border-[#283040] text-neutral-300 tabular-nums">
                    HDG {String(tel.headingDeg).padStart(3, '0')}° {headingToCompass(tel.headingDeg)}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#090b0f]/80 border border-[#283040] text-neutral-300 tabular-nums">
                    {tel.linearSpeed < -0.1
                      ? `REV ${tel.linearSpeed.toFixed(1)} m/s`
                      : `FWD +${Math.max(0, tel.linearSpeed || 0).toFixed(1)} m/s`}
                  </span>
                </div>

                {/* Top-Right Clearance & Mode Readout */}
                <div className="absolute top-3 right-3 flex flex-col items-end gap-1.5 text-[11px]">
                  {tel.underSlab ? (
                    <span className="px-2 py-0.5 rounded bg-[#0c1a22]/90 border border-cyan-500/60 text-cyan-200 font-medium">
                      UNDER SLAB · CLR {tel.overheadClearance?.toFixed(2)}m
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-[#090b0f]/80 border border-[#283040] text-neutral-400">
                      CLR OPEN
                    </span>
                  )}
                  {thermalMode && (
                    <span className="px-2 py-0.5 rounded bg-amber-950/85 border border-amber-500/60 text-amber-200 text-[10px]">
                      SIMULATED THERMAL SENSOR DATA
                    </span>
                  )}
                </div>

                {/* Pendulum Horizon Reticle */}
                <div className="absolute inset-0 flex items-center justify-center">
                  <div
                    className="relative flex items-center justify-center opacity-55 transition-transform duration-75"
                    style={{
                      transform: `translateY(${-pitchDeg * 1.4}px) rotate(${rollDeg}deg)`,
                    }}
                  >
                    <div className="w-12 h-px bg-cyan-300/60" />
                    <div className="w-3 h-3 rounded-full border border-cyan-300/70 mx-2" />
                    <div className="w-12 h-px bg-cyan-300/60" />
                  </div>
                </div>

                {/* Projected Survivor & Hazard Markers */}
                {showMarkers &&
                  frameData?.markers?.map((m) => {
                    const leftPct = (m.u / ONBOARD_CAM_W) * 100;
                    const topPct = (m.v / ONBOARD_CAM_H) * 100;
                    const isSurv = m.kind === 'SURVIVOR';
                    return (
                      <div
                        key={`${m.kind}-${m.id}`}
                        style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                        className="absolute -translate-x-1/2 -translate-y-1/2"
                      >
                        <div
                          className={`w-8 h-8 border ${
                            isSurv ? 'border-emerald-400' : 'border-amber-400'
                          }`}
                        />
                        <div
                          className={`mt-1 px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap ${
                            isSurv
                              ? 'bg-[#091814]/90 text-emerald-300 border border-emerald-500/40'
                              : 'bg-[#1a1308]/90 text-amber-300 border border-amber-500/40'
                          }`}
                        >
                          {m.label} · {m.dist.toFixed(1)}m
                        </div>
                      </div>
                    );
                  })}

                {/* Obstacle Distance Indicators (Bottom-Left) */}
                {showDistances && (
                  <div className="absolute bottom-3 left-3 px-2.5 py-1.5 rounded bg-[#090b0f]/85 border border-[#283040] text-[11px] text-neutral-300 tabular-nums">
                    <div className="text-[9px] text-neutral-500 mb-0.5">
                      OBSTACLE CLEARANCE
                    </div>
                    <div className="flex items-center gap-3">
                      <span>
                        L{' '}
                        <span className={rays.left < 1.8 ? 'text-amber-300' : 'text-cyan-300'}>
                          {rays.left.toFixed(1)}m
                        </span>
                      </span>
                      <span>
                        C{' '}
                        <span className={rays.center < 1.8 ? 'text-red-400' : 'text-emerald-300'}>
                          {rays.center.toFixed(1)}m
                        </span>
                      </span>
                      <span>
                        R{' '}
                        <span className={rays.right < 1.8 ? 'text-amber-300' : 'text-cyan-300'}>
                          {rays.right.toFixed(1)}m
                        </span>
                      </span>
                    </div>
                  </div>
                )}

                {/* Sensor Radius Mini-Radar (Bottom-Right, shifted left if 3D inset visible) */}
                {showRadar && (
                  <div
                    className={`absolute bottom-3 ${
                      expandedCamera ? 'right-3' : 'right-3 sm:right-[304px]'
                    } w-14 h-14 rounded-full bg-[#090b0f]/85 border border-[#2a3344] flex items-center justify-center`}
                  >
                    <div className="w-8 h-8 rounded-full border border-cyan-500/25" />
                    <div className="absolute top-1.5 w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[12px] border-t-cyan-400/35" />
                    <div className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                    <span className="absolute -bottom-1 text-[8px] text-neutral-400 bg-[#090b0f] px-1">
                      {ROBOT_SENSOR_RANGE}m
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
