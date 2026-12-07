import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import {
  ROBOT_RADIUS,
  ROBOT_SENSOR_RANGE,
  ROBOT_STATES,
} from '../../simulation/constants';
import { getTerrainHeight } from '../../simulation/environmentData';
import { getBrushedMetalTexture } from './proceduralMaterials';

function getStatusLedColor(robot) {
  if (robot.failed || robot.state === ROBOT_STATES.FAILED) return '#ef4444';
  if (robot.state === ROBOT_STATES.MANUAL) return '#22d3ee';
  if (robot.state === ROBOT_STATES.AVOIDING) return '#f59e0b';
  if (robot.battery < 20) return '#fb923c';
  if (robot.state === ROBOT_STATES.STANDBY) return '#94a3b8';
  return '#10b981';
}

export function RescueRobot({
  robot,
  simRef,
  robotGroupRefs,
  isSelected,
  showSensorRanges,
  showPaths,
  onSelect,
}) {
  const rootGroupRef = useRef();
  const rollGroupRef = useRef();
  const pendulumYawRef = useRef();
  const pendulumGimbalRef = useRef();
  const headlampRef = useRef();
  const metalTex = useMemo(() => getBrushedMetalTexture(robot.shellTint), [robot.shellTint]);

  const groundY = getTerrainHeight(robot.x, robot.z);
  const centerY = groundY + ROBOT_RADIUS;
  const ledColor = getStatusLedColor(robot);

  useFrame(() => {
    const live = simRef?.current?.robots?.[robot.index] || robot;
    if (rootGroupRef.current) {
      if (robotGroupRefs?.current) {
        robotGroupRefs.current[robot.id] = rootGroupRef.current;
      }
      const gy = getTerrainHeight(live.x, live.z);
      rootGroupRef.current.position.set(live.x, gy + ROBOT_RADIUS, live.z);
    }
    if (rollGroupRef.current && live.rollQuat) {
      rollGroupRef.current.quaternion.set(
        live.rollQuat.x,
        live.rollQuat.y,
        live.rollQuat.z,
        live.rollQuat.w
      );
    }
    if (pendulumYawRef.current) {
      pendulumYawRef.current.rotation.y = live.heading || 0;
    }
    if (pendulumGimbalRef.current) {
      pendulumGimbalRef.current.rotation.set(
        live.pendulumPitch || 0,
        0,
        -(live.pendulumRoll || 0)
      );
    }
    if (headlampRef.current) {
      const h = live.heading || 0;
      headlampRef.current.position.set(Math.sin(h) * 0.78, 0.14, Math.cos(h) * 0.78);
    }
  });

  const plannedPoints = useMemo(() => {
    if (!showPaths || robot.failed || !robot.path || robot.path.length === 0) return null;
    const pts = [[robot.x, groundY + 0.16, robot.z]];
    for (const wp of robot.path) {
      pts.push([wp.x, getTerrainHeight(wp.x, wp.z) + 0.16, wp.z]);
    }
    return pts;
  }, [showPaths, robot.failed, robot.path, robot.x, robot.z, groundY]);

  const trailPoints = useMemo(() => {
    if (!showPaths || !robot.trail || robot.trail.length < 2) return null;
    return robot.trail.map((p) => [p.x, getTerrainHeight(p.x, p.z) + 0.09, p.z]);
  }, [showPaths, robot.trail]);

  return (
    <group>
      {trailPoints && (
        <Line
          points={trailPoints}
          color={robot.accentColor}
          lineWidth={1.4}
          transparent
          opacity={0.4}
        />
      )}

      {plannedPoints && plannedPoints.length >= 2 && (
        <Line
          points={plannedPoints}
          color={robot.accentColor}
          lineWidth={1.8}
          dashed
          dashSize={0.45}
          gapSize={0.25}
        />
      )}

      <group
        ref={rootGroupRef}
        position={[robot.x, centerY, robot.z]}
        onClick={(e) => {
          e.stopPropagation();
          if (onSelect) onSelect(robot.id);
        }}
      >
        {/* Forward Onboard LED Headlamp Illumination */}
        {!robot.failed && (
          <pointLight
            ref={headlampRef}
            position={[0, 0.14, 0.78]}
            color="#f1f5f9"
            intensity={robot.underSlab ? 3.1 : 1.1}
            distance={10.5}
            decay={1.8}
          />
        )}

        {/* Rolling Outer Metallic Spherical Shell */}
        <group ref={rollGroupRef}>
          <mesh castShadow receiveShadow>
            <sphereGeometry args={[ROBOT_RADIUS, 32, 24]} />
            <meshStandardMaterial
              map={metalTex}
              metalness={0.8}
              roughness={0.34}
            />
          </mesh>

          {/* Equatorial Drive Seam */}
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <torusGeometry args={[ROBOT_RADIUS - 0.008, 0.036, 12, 36]} />
            <meshStandardMaterial color="#181c24" metalness={0.65} roughness={0.45} />
          </mesh>

          {/* Polymer Traction Treads (clearly visualizes spherical rolling forward/reverse) */}
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[ROBOT_RADIUS - 0.01, 0.03, 10, 36]} />
            <meshStandardMaterial color="#11141b" metalness={0.25} roughness={0.82} />
          </mesh>
          <mesh>
            <torusGeometry args={[ROBOT_RADIUS - 0.012, 0.024, 10, 36]} />
            <meshStandardMaterial color={robot.accentColor} metalness={0.45} roughness={0.45} />
          </mesh>

          {/* Lateral Pendulum Axle Drive Hubs */}
          {[1, -1].map((side) => (
            <group key={side} position={[side * (ROBOT_RADIUS - 0.015), 0, 0]}>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.11, 0.12, 0.06, 16]} />
                <meshStandardMaterial color="#1e2430" metalness={0.85} roughness={0.3} />
              </mesh>
              <mesh position={[side * 0.032, 0, 0]}>
                <sphereGeometry args={[0.038, 10, 10]} />
                <meshStandardMaterial
                  color={ledColor}
                  emissive={ledColor}
                  emissiveIntensity={robot.failed ? 0.5 : 1.5}
                />
              </mesh>
            </group>
          ))}
        </group>

        {/* Front-Mounted Pendulum-Stabilized Camera & Headlight Assembly (does NOT roll with shell) */}
        <group ref={pendulumYawRef} rotation={[0, robot.heading || 0, 0]}>
          <group ref={pendulumGimbalRef}>
            {/* Pendulum Stabilizer Yoke Collar */}
            <mesh position={[0, 0.06, ROBOT_RADIUS * 0.52]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[ROBOT_RADIUS + 0.028, 0.018, 8, 24, Math.PI]} />
              <meshStandardMaterial color="#242934" metalness={0.85} roughness={0.32} />
            </mesh>

            {/* Front Armored Optical Camera Pod */}
            <group position={[0, 0.10, ROBOT_RADIUS + 0.03]}>
              <mesh castShadow>
                <boxGeometry args={[0.28, 0.14, 0.11]} />
                <meshStandardMaterial color="#161a23" metalness={0.82} roughness={0.28} />
              </mesh>
              {/* Primary Sapphire Camera Lens */}
              <mesh position={[0, 0, 0.048]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.048, 0.052, 0.035, 16]} />
                <meshStandardMaterial color="#0f172a" metalness={0.9} roughness={0.18} />
              </mesh>
              <mesh position={[0, 0, 0.06]}>
                <sphereGeometry args={[0.038, 14, 14]} />
                <meshStandardMaterial
                  color="#06283d"
                  metalness={0.95}
                  roughness={0.06}
                  emissive={robot.failed ? '#000000' : '#22d3ee'}
                  emissiveIntensity={0.22}
                />
              </mesh>
              {/* Twin Vehicle-Style Front LED Headlights */}
              {[-0.095, 0.095].map((lx, idx) => (
                <mesh key={idx} position={[lx, 0, 0.056]}>
                  <sphereGeometry args={[0.024, 10, 10]} />
                  <meshStandardMaterial
                    color={robot.failed ? '#334155' : '#f8fafc'}
                    emissive={robot.failed ? '#000000' : '#e2e8f0'}
                    emissiveIntensity={robot.failed ? 0 : 1.6}
                  />
                </mesh>
              ))}
              {/* Top Gimbal Status LED */}
              <mesh position={[0, 0.08, 0]}>
                <sphereGeometry args={[0.022, 8, 8]} />
                <meshStandardMaterial
                  color={ledColor}
                  emissive={ledColor}
                  emissiveIntensity={1.6}
                />
              </mesh>
            </group>
          </group>

          {/* Ground-Level Heading Tick & Selection Ring */}
          <group position={[0, -ROBOT_RADIUS + 0.05, 0]}>
            <mesh position={[0, 0.01, ROBOT_RADIUS + 0.34]} rotation={[-Math.PI / 2, 0, 0]}>
              <coneGeometry args={[0.13, 0.26, 3]} />
              <meshBasicMaterial color={robot.accentColor} transparent opacity={0.8} />
            </mesh>
          </group>
        </group>

        {/* Ground Selection & Sensor Range Rings */}
        <group position={[0, -ROBOT_RADIUS + 0.05, 0]}>
          {isSelected && (
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[ROBOT_RADIUS + 0.18, ROBOT_RADIUS + 0.28, 36]} />
              <meshBasicMaterial color="#22d3ee" transparent opacity={0.85} />
            </mesh>
          )}

          {showSensorRanges && !robot.failed && (
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[ROBOT_SENSOR_RANGE - 0.06, ROBOT_SENSOR_RANGE, 48]} />
              <meshBasicMaterial color={robot.accentColor} transparent opacity={0.28} />
            </mesh>
          )}
        </group>

        <Html position={[0, ROBOT_RADIUS + 0.62, 0]} center distanceFactor={26}>
          <div
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-medium whitespace-nowrap border select-none pointer-events-none ${
              robot.failed
                ? 'bg-neutral-950/90 border-red-500/70 text-red-300'
                : isSelected
                ? 'bg-neutral-950/95 border-cyan-400/80 text-cyan-200'
                : 'bg-neutral-950/85 border-neutral-700 text-neutral-300'
            }`}
          >
            {robot.id}
            {robot.failed ? ' [FAULT]' : ''}
          </div>
        </Html>
      </group>
    </group>
  );
}
