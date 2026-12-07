import React, { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import { DisasterEnvironment } from './DisasterEnvironment';
import { RescueRobot } from './RescueRobot';
import { OnboardCameraCapture } from './OnboardCameraCapture';
import { getTerrainHeight } from '../../simulation/environmentData';
import { OPERATING_MODES, ROBOT_RADIUS, SIM_STATUS } from '../../simulation/constants';
import { stepSimulation } from '../../simulation/swarmEngine';

function SimulationDriver({ simRef, manualInputRef, onHudSync }) {
  const syncAccRef = useRef(0);

  useFrame((_, delta) => {
    const sim = simRef?.current;
    if (!sim || sim.status !== SIM_STATUS.RUNNING) return;

    stepSimulation(sim, delta, manualInputRef.current);
    syncAccRef.current += delta;
    if (syncAccRef.current >= 0.085) {
      syncAccRef.current = 0;
      onHudSync();
    }
  });

  return null;
}

function CameraController({ simRef, followSelected, selectedRobotId, cameraPreset, controlsRef }) {
  const { camera } = useThree();
  const prevTargetRef = useRef(null);

  useEffect(() => {
    if (!controlsRef.current) return;
    if (cameraPreset === 'OVERVIEW') {
      camera.position.set(-4, 34, 36);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    } else if (cameraPreset === 'TOPDOWN') {
      camera.position.set(0, 52, 0.1);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [cameraPreset, camera, controlsRef]);

  useFrame(() => {
    const liveBot =
      followSelected && simRef?.current
        ? simRef.current.robots.find((r) => r.id === selectedRobotId)
        : null;

    if (liveBot && controlsRef.current) {
      const targetY = getTerrainHeight(liveBot.x, liveBot.z) + ROBOT_RADIUS;
      const desired = { x: liveBot.x, y: targetY, z: liveBot.z };
      if (prevTargetRef.current) {
        const dx = desired.x - prevTargetRef.current.x;
        const dy = desired.y - prevTargetRef.current.y;
        const dz = desired.z - prevTargetRef.current.z;
        camera.position.x += dx;
        camera.position.y += dy;
        camera.position.z += dz;
      }
      controlsRef.current.target.set(desired.x, desired.y, desired.z);
      controlsRef.current.update();
      prevTargetRef.current = desired;
    } else {
      prevTargetRef.current = null;
    }
  });

  return null;
}

function CommsLinks({ commsLinks, robots }) {
  if (!commsLinks || commsLinks.length === 0) return null;

  return (
    <group>
      {commsLinks.map((link) => {
        const fromBot = robots.find((r) => r.id === link.from);
        const toBot = robots.find((r) => r.id === link.to);
        if (!fromBot || !toBot) return null;
        const y1 = getTerrainHeight(fromBot.x, fromBot.z) + ROBOT_RADIUS + 0.3;
        const y2 = getTerrainHeight(toBot.x, toBot.z) + ROBOT_RADIUS + 0.3;
        return (
          <Line
            key={link.id}
            points={[
              [fromBot.x, y1, fromBot.z],
              [toBot.x, y2, toBot.z],
            ]}
            color={link.color || '#38bdf8'}
            lineWidth={2}
            transparent
            opacity={Math.max(0.15, Math.min(0.9, link.ttl / 1.5))}
          />
        );
      })}
    </group>
  );
}

function ManualTargetBeacon({ robot }) {
  if (!robot || !robot.manualTarget) return null;
  const { x, z } = robot.manualTarget;
  const y = getTerrainHeight(x, z) + 0.14;
  return (
    <group position={[x, y, z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.42, 0.58, 28]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.9} />
      </mesh>
      <mesh position={[0, 0.45, 0]}>
        <coneGeometry args={[0.14, 0.4, 8]} />
        <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={1.2} />
      </mesh>
    </group>
  );
}

export function SimulationCanvas({
  simState,
  simRef,
  manualInputRef,
  onHudSync,
  activeCameraRobotId,
  onCameraFrame,
  selectedRobotId,
  onSelectRobot,
  onSetManualTarget,
  showSensorRanges,
  showPaths,
  showCoverage,
  followSelected,
  cameraPreset,
}) {
  const controlsRef = useRef();
  const robotGroupRefs = useRef({});
  const selectedRobot = simState.robots.find((r) => r.id === selectedRobotId) || null;

  const canClickToMove =
    simState.mode === OPERATING_MODES.MANUAL || simState.mode === OPERATING_MODES.HYBRID;

  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      camera={{ position: [-4, 34, 36], fov: 46, near: 0.2, far: 180 }}
      className="w-full h-full bg-[#0b0d11]"
    >
      <color attach="background" args={['#10141c']} />
      <fog attach="fog" args={['#10141c', 52, 110]} />

      <SimulationDriver
        simRef={simRef}
        manualInputRef={manualInputRef}
        onHudSync={onHudSync}
      />

      <OnboardCameraCapture
        simRef={simRef}
        activeCameraRobotId={activeCameraRobotId}
        onCameraFrame={onCameraFrame}
      />

      {/* Realistic Atmospheric & Tactical Disaster Lighting */}
      <hemisphereLight args={['#93c5fd', '#292524', 0.72]} />
      <directionalLight
        position={[24, 38, 18]}
        intensity={1.75}
        color="#fff7ed"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-30}
        shadow-camera-right={30}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
        shadow-camera-near={2}
        shadow-camera-far={95}
        shadow-bias={-0.0005}
      />
      <directionalLight position={[-20, 14, -18]} intensity={0.45} color="#60a5fa" />

      <DisasterEnvironment
        obstacles={simState.obstacles}
        hazards={simState.hazards}
        survivors={simState.survivors}
        coverageGrid={simState.coverageGrid}
        showCoverage={showCoverage}
        onGroundClick={(pt) => {
          if (canClickToMove && onSetManualTarget) {
            onSetManualTarget(selectedRobotId, pt.x, pt.z);
          }
        }}
      />

      {simState.robots.map((robot) => (
        <RescueRobot
          key={robot.id}
          robot={robot}
          simRef={simRef}
          robotGroupRefs={robotGroupRefs}
          isSelected={robot.id === selectedRobotId}
          showSensorRanges={showSensorRanges}
          showPaths={showPaths}
          onSelect={onSelectRobot}
        />
      ))}

      <ManualTargetBeacon robot={canClickToMove ? selectedRobot : null} />
      <CommsLinks commsLinks={simState.commsLinks} robots={simState.robots} />

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI / 2 - 0.06}
        minDistance={6}
        maxDistance={72}
      />

      <CameraController
        simRef={simRef}
        followSelected={followSelected}
        selectedRobotId={selectedRobotId}
        cameraPreset={cameraPreset}
        controlsRef={controlsRef}
      />
    </Canvas>
  );
}
