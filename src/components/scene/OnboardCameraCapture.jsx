import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { ROBOT_RADIUS, ROBOT_SENSOR_RANGE } from '../../simulation/constants';
import { getTerrainHeight } from '../../simulation/environmentData';

export const ONBOARD_CAM_W = 560;
export const ONBOARD_CAM_H = 336;

export function OnboardCameraCapture({
  simRef,
  activeCameraRobotId,
  onCameraFrame,
}) {
  const { gl, scene } = useThree();
  const timerRef = useRef(0);

  const renderTarget = useMemo(
    () =>
      new THREE.WebGLRenderTarget(ONBOARD_CAM_W, ONBOARD_CAM_H, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
      }),
    []
  );

  const onboardCam = useMemo(
    () => new THREE.PerspectiveCamera(68, ONBOARD_CAM_W / ONBOARD_CAM_H, 0.08, 72),
    []
  );

  const pixelBuffer = useMemo(
    () => new Uint8Array(ONBOARD_CAM_W * ONBOARD_CAM_H * 4),
    []
  );

  const projVec = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    return () => {
      renderTarget.dispose();
    };
  }, [renderTarget]);

  useFrame((_, delta) => {
    const sim = simRef?.current;
    if (!sim || !onCameraFrame) return;

    timerRef.current += delta;
    if (timerRef.current < 0.042) return; // ~24 fps smooth live feed
    timerRef.current = 0;

    const robot = sim.robots.find((r) => r.id === activeCameraRobotId) || sim.robots[0];
    if (!robot) return;

    if (robot.failed) {
      onCameraFrame({
        robotId: robot.id,
        failed: true,
        pixels: null,
        width: ONBOARD_CAM_W,
        height: ONBOARD_CAM_H,
        markers: [],
        telemetry: {
          headingDeg: 0,
          speed: 0,
          linearSpeed: 0,
          pendulumPitch: 0,
          pendulumRoll: 0,
          underSlab: false,
          overheadClearance: null,
          sensorRays: { left: 0, center: 0, right: 0 },
          x: robot.x,
          z: robot.z,
        },
      });
      return;
    }

    const h = robot.heading || 0;
    const pPitch = robot.pendulumPitch || 0;
    const pRoll = robot.pendulumRoll || 0;
    const dirX = Math.sin(h);
    const dirZ = Math.cos(h);
    const gy = getTerrainHeight(robot.x, robot.z);

    // Mounted on the stabilized front pendulum pod just ahead of the sapphire lens
    const eyeX = robot.x + dirX * (ROBOT_RADIUS + 0.11);
    const eyeY = gy + ROBOT_RADIUS + 0.10;
    const eyeZ = robot.z + dirZ * (ROBOT_RADIUS + 0.11);

    // Camera stays forward-facing (reversing does NOT flip view backward) and reflects damped pendulum pitch/roll
    const lookX = eyeX + dirX * 8.0;
    const lookY = eyeY - 0.38 - Math.sin(pPitch) * 6.0;
    const lookZ = eyeZ + dirZ * 8.0;

    // Lateral right vector for pendulum roll banking
    const rightX = -dirZ;
    const rightZ = dirX;
    const sinR = Math.sin(pRoll);
    const cosR = Math.cos(pRoll);
    onboardCam.up.set(rightX * sinR, cosR, rightZ * sinR);
    onboardCam.position.set(eyeX, eyeY, eyeZ);
    onboardCam.lookAt(lookX, lookY, lookZ);
    onboardCam.updateMatrixWorld();

    const prevTarget = gl.getRenderTarget();
    gl.setRenderTarget(renderTarget);
    gl.clear();
    gl.render(scene, onboardCam);
    gl.readRenderTargetPixels(
      renderTarget,
      0,
      0,
      ONBOARD_CAM_W,
      ONBOARD_CAM_H,
      pixelBuffer
    );
    gl.setRenderTarget(prevTarget);

    // Project nearby/detected survivors & hazards into pendulum camera screen space
    const markers = [];
    for (const s of sim.survivors) {
      const dist = Math.hypot(s.x - robot.x, s.z - robot.z);
      if (!s.detected && dist > ROBOT_SENSOR_RANGE + 1.5) continue;
      if (dist > 18) continue;
      const sy = getTerrainHeight(s.x, s.z) + 0.35;
      projVec.set(s.x, sy, s.z).project(onboardCam);
      if (projVec.z > -1 && projVec.z < 1) {
        const u = (projVec.x * 0.5 + 0.5) * ONBOARD_CAM_W;
        const v = (-projVec.y * 0.5 + 0.5) * ONBOARD_CAM_H;
        if (u >= -20 && u <= ONBOARD_CAM_W + 20 && v >= -20 && v <= ONBOARD_CAM_H + 20) {
          markers.push({
            kind: 'SURVIVOR',
            id: s.id,
            detected: s.detected,
            dist,
            u,
            v,
            label: s.detected ? `${s.id} CONFIRMED` : `${s.id} THERMAL`,
          });
        }
      }
    }

    for (const haz of sim.hazards) {
      const dist = Math.hypot(haz.x - robot.x, haz.z - robot.z);
      if (!haz.detected && dist > ROBOT_SENSOR_RANGE + 1.0) continue;
      if (dist > 18) continue;
      const hy = getTerrainHeight(haz.x, haz.z) + 0.55;
      projVec.set(haz.x, hy, haz.z).project(onboardCam);
      if (projVec.z > -1 && projVec.z < 1) {
        const u = (projVec.x * 0.5 + 0.5) * ONBOARD_CAM_W;
        const v = (-projVec.y * 0.5 + 0.5) * ONBOARD_CAM_H;
        if (u >= -20 && u <= ONBOARD_CAM_W + 20 && v >= -20 && v <= ONBOARD_CAM_H + 20) {
          markers.push({
            kind: 'HAZARD',
            id: haz.id,
            detected: haz.detected,
            dist,
            u,
            v,
            label: `${haz.id} ${haz.type.split('_')[0]}`,
          });
        }
      }
    }

    const headingDeg = ((Math.atan2(dirX, -dirZ) * 180) / Math.PI + 360) % 360;

    onCameraFrame({
      robotId: robot.id,
      failed: false,
      pixels: pixelBuffer,
      width: ONBOARD_CAM_W,
      height: ONBOARD_CAM_H,
      markers,
      telemetry: {
        headingDeg: Math.round(headingDeg),
        speed: robot.speed,
        linearSpeed: robot.linearSpeed,
        pendulumPitch: pPitch,
        pendulumRoll: pRoll,
        underSlab: robot.underSlab,
        overheadClearance: robot.overheadClearance,
        sensorRays: robot.sensorRays || { left: 12, center: 12, right: 12 },
        x: robot.x,
        z: robot.z,
      },
    });
  });

  return null;
}
