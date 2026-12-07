import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import {
  ARENA_SIZE,
  GRID_CELL_SIZE,
  GRID_DIM,
  RESCUE_BASE,
} from '../../simulation/constants';
import { DAMAGED_ROADS, getTerrainHeight } from '../../simulation/environmentData';
import {
  getAsphaltTexture,
  getBrickTexture,
  getConcreteTexture,
  getHazardStripeTexture,
  getTimberTexture,
} from './proceduralMaterials';

const HAZARD_COLORS = {
  CHEMICAL_LEAK: '#84cc16',
  ELECTRICAL_ARC: '#38bdf8',
  THERMAL_FIRE: '#f97316',
  UNSTABLE_COLLAPSE: '#eab308',
};

const TerrainMesh = React.memo(function TerrainMesh() {
  const geometry = useMemo(() => {
    const segs = 84;
    const geo = new THREE.PlaneGeometry(ARENA_SIZE, ARENA_SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const lowColor = new THREE.Color('#322c24');
    const midColor = new THREE.Color('#4d4438');
    const highColor = new THREE.Color('#696054');
    const ashColor = new THREE.Color('#3f3d3b');
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      const t = Math.min(1, Math.max(0, (y + 0.38) / 0.95));
      if (t < 0.5) {
        c.lerpColors(lowColor, midColor, t * 2);
      } else {
        c.lerpColors(midColor, highColor, (t - 0.5) * 2);
      }
      // Subtle ash mottling near collapsed structures
      const ashMix = Math.max(0, Math.sin(x * 0.45) * Math.cos(z * 0.42)) * 0.35;
      c.lerp(ashColor, ashMix);

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, []);

  return (
    <mesh geometry={geometry} receiveShadow name="terrain">
      <meshStandardMaterial vertexColors roughness={0.96} metalness={0.03} />
    </mesh>
  );
});

const DamagedRoads = React.memo(function DamagedRoads() {
  const asphaltTex = useMemo(() => getAsphaltTexture(), []);
  return (
    <group>
      {DAMAGED_ROADS.map((road) => {
        const y = getTerrainHeight(road.x, road.z) + 0.04;
        const isVert = road.depth > road.width;
        return (
          <group
            key={road.id}
            position={[road.x, y, road.z]}
            rotation={[0, road.rotationY || 0, 0]}
          >
            <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[road.width, road.depth]} />
              <meshStandardMaterial
                map={asphaltTex}
                roughness={0.92}
                metalness={0.04}
                polygonOffset
                polygonOffsetFactor={-1}
              />
            </mesh>
            {Array.from({ length: 6 }).map((_, idx) => {
              const offset = -road.width * 0.35 + idx * 3.2;
              return (
                <mesh
                  key={idx}
                  position={isVert ? [0, 0.015, offset] : [offset, 0.015, 0]}
                  rotation={[-Math.PI / 2, 0, isVert ? Math.PI / 2 : 0]}
                >
                  <planeGeometry args={[1.5, 0.13]} />
                  <meshStandardMaterial
                    color="#caa64b"
                    transparent
                    opacity={0.4}
                    roughness={0.9}
                  />
                </mesh>
              );
            })}
          </group>
        );
      })}
    </group>
  );
});

function RescueCommandBase() {
  const beaconRef = useRef();
  const baseY = getTerrainHeight(RESCUE_BASE.x, RESCUE_BASE.z);

  useFrame(({ clock }) => {
    if (beaconRef.current) {
      beaconRef.current.intensity = 0.8 + Math.sin(clock.elapsedTime * 3.2) * 0.6;
    }
  });

  return (
    <group position={[RESCUE_BASE.x, baseY, RESCUE_BASE.z]}>
      <mesh position={[0, 0.05, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[RESCUE_BASE.radius, RESCUE_BASE.radius + 0.35, 0.12, 32]} />
        <meshStandardMaterial color="#27303f" roughness={0.88} metalness={0.15} />
      </mesh>
      <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[3.1, 3.32, 48]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.7} />
      </mesh>
      <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.15, 1.32, 32]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.42} />
      </mesh>

      {/* Mobile Command Relay Container & Mast */}
      <group position={[-2.3, 0.1, -2.3]}>
        <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.6, 1.1, 1.3]} />
          <meshStandardMaterial color="#1e293b" roughness={0.55} metalness={0.55} />
        </mesh>
        <mesh position={[0, 1.22, 0]} rotation={[0.35, 0.4, 0]} castShadow>
          <boxGeometry args={[1.5, 0.06, 1.0]} />
          <meshStandardMaterial color="#0f2942" roughness={0.22} metalness={0.8} />
        </mesh>
        <mesh position={[0.6, 1.9, -0.4]} castShadow>
          <cylinderGeometry args={[0.04, 0.06, 2.8, 10]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
        </mesh>
        <mesh position={[0.6, 3.35, -0.4]}>
          <sphereGeometry args={[0.11, 12, 12]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#38bdf8"
            emissiveIntensity={2.0}
          />
        </mesh>
        <pointLight
          ref={beaconRef}
          position={[0.6, 3.5, -0.4]}
          color="#38bdf8"
          distance={12}
          intensity={1.2}
        />
      </group>

      <Html position={[0, 2.4, -3.2]} center distanceFactor={28}>
        <div className="px-2 py-0.5 rounded bg-slate-900/90 border border-sky-500/50 text-[10px] font-mono tracking-wider text-sky-300 whitespace-nowrap shadow">
          SAR STAGING BASE
        </div>
      </Html>
    </group>
  );
}

const ObstacleElement = React.memo(function ObstacleElement({
  el,
  concreteTex,
  brickTex,
  timberTex,
  stripeTex,
}) {
  const groundY = getTerrainHeight(el.x, el.z);
  const baseY = el.baseY || 0;
  const rotZ = Math.atan(el.tiltLocalX || 0);
  const rotX = -Math.atan(el.tiltLocalZ || 0);

  if (el.kind === 'fallen_slab' || el.kind === 'door_lintel') {
    const centerY = baseY + el.height * 0.5;
    return (
      <group position={[el.x, groundY, el.z]} rotation={[0, el.rotationY, 0]}>
        <group position={[0, centerY, 0]} rotation={[rotX, 0, rotZ]}>
          {/* Main fractured concrete slab */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[el.width, el.height, el.depth]} />
            <meshStandardMaterial
              map={concreteTex}
              color={el.kind === 'door_lintel' ? '#857f77' : '#73767d'}
              roughness={0.92}
              metalness={0.05}
            />
          </mesh>
          {/* Irregular broken concrete overhang edge chunks */}
          <mesh position={[el.width * 0.36, -0.05, el.depth * 0.34]} castShadow receiveShadow>
            <dodecahedronGeometry args={[0.38, 0]} />
            <meshStandardMaterial map={concreteTex} color="#63666c" roughness={0.95} />
          </mesh>
          <mesh position={[-el.width * 0.38, -0.04, -el.depth * 0.3]} castShadow receiveShadow>
            <dodecahedronGeometry args={[0.34, 0]} />
            <meshStandardMaterial map={concreteTex} color="#5b5e63" roughness={0.95} />
          </mesh>
          {/* Protruding twisted reinforcement bars (rebar) */}
          {el.hasRebar &&
            [-1.8, -0.5, 0.9, 2.1].map((offset, idx) => (
              <mesh
                key={idx}
                position={[
                  Math.max(-el.width * 0.42, Math.min(el.width * 0.42, offset)),
                  -el.height * 0.45,
                  (idx % 2 === 0 ? 1 : -1) * (el.depth * 0.46),
                ]}
                rotation={[0.55 + idx * 0.12, idx * 0.3, 0.25]}
                castShadow
              >
                <cylinderGeometry args={[0.025, 0.025, 1.15, 6]} />
                <meshStandardMaterial color="#593524" metalness={0.75} roughness={0.55} />
              </mesh>
            ))}
        </group>
      </group>
    );
  }

  if (el.kind === 'brick_wall') {
    return (
      <group position={[el.x, groundY, el.z]} rotation={[0, el.rotationY, 0]}>
        <mesh position={[0, baseY + el.height * 0.46, 0]} castShadow receiveShadow>
          <boxGeometry args={[el.width, el.height * 0.92, el.depth]} />
          <meshStandardMaterial map={brickTex} roughness={0.92} metalness={0.04} />
        </mesh>
        {/* Jagged fractured masonry crown & fallen bricks along base */}
        <mesh
          position={[-el.width * 0.22, baseY + el.height * 0.92, 0]}
          rotation={[0.08, 0.1, -0.18]}
          castShadow
        >
          <boxGeometry args={[el.width * 0.42, 0.28, el.depth * 0.92]} />
          <meshStandardMaterial map={brickTex} color="#8c5443" roughness={0.94} />
        </mesh>
        <mesh position={[el.width * 0.26, 0.16, el.depth * 0.72]} rotation={[0.2, 0.5, 0.1]} castShadow>
          <boxGeometry args={[0.45, 0.28, 0.32]} />
          <meshStandardMaterial map={brickTex} roughness={0.95} />
        </mesh>
      </group>
    );
  }

  if (el.kind === 'wooden_beam') {
    return (
      <group position={[el.x, groundY, el.z]} rotation={[0, el.rotationY, 0]}>
        <group position={[0, baseY + el.height * 0.5, 0]} rotation={[rotX, 0, rotZ]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[el.width, el.height, el.depth]} />
            <meshStandardMaterial map={timberTex} roughness={0.9} metalness={0.02} />
          </mesh>
          <mesh position={[0.3, el.height * 0.35, 0.12]} rotation={[0.08, 0.14, 0.06]} castShadow>
            <boxGeometry args={[el.width * 0.65, el.height * 0.7, el.depth * 0.8]} />
            <meshStandardMaterial map={timberTex} color="#63452c" roughness={0.92} />
          </mesh>
        </group>
      </group>
    );
  }

  if (el.kind === 'pipe') {
    const isLongZ = el.depth > el.width;
    const len = isLongZ ? el.depth : el.width;
    const rad = Math.min(el.width, el.depth) * 0.42;
    return (
      <group position={[el.x, groundY, el.z]} rotation={[0, el.rotationY, 0]}>
        <mesh
          position={[0, baseY + rad + 0.04, 0]}
          rotation={[isLongZ ? Math.PI / 2 : 0, 0, isLongZ ? 0 : Math.PI / 2]}
          castShadow
          receiveShadow
        >
          <cylinderGeometry args={[rad, rad * 1.05, len, 12]} />
          <meshStandardMaterial color="#4b5563" metalness={0.72} roughness={0.48} />
        </mesh>
        {/* Pipe flange collar */}
        <mesh
          position={[0, baseY + rad + 0.04, 0]}
          rotation={[isLongZ ? Math.PI / 2 : 0, 0, isLongZ ? 0 : Math.PI / 2]}
          castShadow
        >
          <cylinderGeometry args={[rad * 1.28, rad * 1.28, 0.14, 12]} />
          <meshStandardMaterial color="#78350f" metalness={0.6} roughness={0.6} />
        </mesh>
      </group>
    );
  }

  if (el.kind === 'rebar_cluster') {
    return (
      <group position={[el.x, groundY, el.z]} rotation={[0, el.rotationY, 0]}>
        <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
          <dodecahedronGeometry args={[0.68, 0]} />
          <meshStandardMaterial map={concreteTex} color="#656970" roughness={0.95} />
        </mesh>
        {[-0.4, -0.1, 0.2, 0.45].map((rx, idx) => (
          <mesh
            key={idx}
            position={[rx, 0.6, (idx - 1.5) * 0.18]}
            rotation={[0.4 + idx * 0.25, idx * 0.6, -0.5 + idx * 0.2]}
            castShadow
          >
            <cylinderGeometry args={[0.028, 0.028, 1.5, 6]} />
            <meshStandardMaterial color="#613724" metalness={0.8} roughness={0.5} />
          </mesh>
        ))}
      </group>
    );
  }

  if (el.kind === 'pillar') {
    return (
      <group position={[el.x, groundY, el.z]} rotation={[0, el.rotationY, 0]}>
        <mesh position={[0, baseY + el.height * 0.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[el.width, el.height, el.depth]} />
          <meshStandardMaterial map={concreteTex} color="#767a82" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.22, 0]} castShadow>
          <boxGeometry args={[el.width * 1.15, 0.25, el.depth * 1.15]} />
          <meshStandardMaterial map={stripeTex} roughness={0.78} />
        </mesh>
      </group>
    );
  }

  if (el.kind === 'rubble_mound') {
    const chunks = [
      { pos: [0, 0.38, 0], scale: [1.05, 0.68, 0.92], rot: [0.3, 0.5, 0.1] },
      { pos: [-el.width * 0.24, 0.28, 0.28], scale: [0.82, 0.52, 0.78], rot: [0.6, 1.1, 0.2] },
      { pos: [el.width * 0.24, 0.26, -0.22], scale: [0.88, 0.48, 0.72], rot: [0.1, 0.8, 0.5] },
      { pos: [0.12, 0.56, 0.1], scale: [0.58, 0.42, 0.58], rot: [0.9, 0.2, 0.4] },
    ];
    return (
      <group position={[el.x, groundY, el.z]} rotation={[0, el.rotationY, 0]}>
        {chunks.map((ch, idx) => (
          <mesh
            key={idx}
            position={ch.pos}
            scale={ch.scale}
            rotation={ch.rot}
            castShadow
            receiveShadow
          >
            <dodecahedronGeometry args={[Math.min(el.width, el.depth) * 0.32, 0]} />
            <meshStandardMaterial
              map={idx === 2 ? brickTex : concreteTex}
              color={idx % 2 === 0 ? '#686b72' : '#585b61'}
              roughness={0.95}
            />
          </mesh>
        ))}
      </group>
    );
  }

  // Default: concrete_wall
  return (
    <group position={[el.x, groundY, el.z]} rotation={[0, el.rotationY, 0]}>
      <mesh position={[0, baseY + el.height * 0.48, 0]} castShadow receiveShadow>
        <boxGeometry args={[el.width, el.height * 0.95, el.depth]} />
        <meshStandardMaterial map={concreteTex} color="#6d7178" roughness={0.91} />
      </mesh>
      <mesh
        position={[-el.width * 0.26, baseY + el.height * 0.95, 0]}
        rotation={[0, 0, -0.22]}
        castShadow
      >
        <boxGeometry args={[el.width * 0.36, 0.28, el.depth * 0.9]} />
        <meshStandardMaterial map={concreteTex} color="#5c6066" roughness={0.94} />
      </mesh>
    </group>
  );
});

function HazardZoneMarker({ hazard }) {
  const ringRef = useRef();
  const color = HAZARD_COLORS[hazard.type] || '#ef4444';
  const y = getTerrainHeight(hazard.x, hazard.z) + 0.08;

  useFrame(({ clock }) => {
    if (ringRef.current) {
      const s = 1 + Math.sin(clock.elapsedTime * (hazard.detected ? 4.5 : 2.0)) * 0.04;
      ringRef.current.scale.set(s, s, 1);
    }
  });

  return (
    <group position={[hazard.x, y, hazard.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[hazard.radius, 36]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={hazard.detected ? 0.24 : 0.09}
          depthWrite={false}
        />
      </mesh>

      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[hazard.radius - 0.14, hazard.radius, 40]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={hazard.detected ? 0.85 : 0.35}
        />
      </mesh>

      {/* Corroded Drum / Ruptured Conduit Emitter */}
      <mesh position={[0, 0.32, 0]} castShadow>
        <cylinderGeometry args={[0.26, 0.3, 0.64, 14]} />
        <meshStandardMaterial
          color={hazard.detected ? color : '#4b5563'}
          emissive={color}
          emissiveIntensity={hazard.detected ? 0.95 : 0.28}
          roughness={0.55}
          metalness={0.45}
        />
      </mesh>

      {hazard.detected && (
        <Html position={[0, 1.55, 0]} center distanceFactor={28}>
          <div className="px-2 py-0.5 rounded bg-red-950/90 border border-red-400/70 text-[10px] font-mono text-red-200 whitespace-nowrap shadow">
            ⚠ {hazard.id}: {hazard.type.replace('_', ' ')}
          </div>
        </Html>
      )}
    </group>
  );
}

function SurvivorMarker({ survivor }) {
  const ringRef = useRef();
  const y = getTerrainHeight(survivor.x, survivor.z) + 0.08;

  useFrame(({ clock }) => {
    if (ringRef.current && survivor.detected) {
      const pulse = 1 + (clock.elapsedTime % 1.4) * 0.55;
      ringRef.current.scale.set(pulse, pulse, 1);
      ringRef.current.material.opacity = Math.max(0, 0.85 - (clock.elapsedTime % 1.4) * 0.6);
    }
  });

  return (
    <group position={[survivor.x, y, survivor.z]}>
      {/* Simulated Trapped Casualty in High-Vis Rescue Vest + Helmet */}
      <group rotation={[Math.PI / 2 - 0.25, 0.4, 0.2]} position={[0, 0.18, 0]}>
        <mesh castShadow>
          <capsuleGeometry args={[0.17, 0.42, 6, 12]} />
          <meshStandardMaterial
            color={survivor.detected ? '#10b981' : '#d97706'}
            emissive={survivor.detected ? '#10b981' : '#b45309'}
            emissiveIntensity={survivor.detected ? 1.2 : 0.25}
            roughness={0.5}
          />
        </mesh>
        {/* Helmet / Head */}
        <mesh position={[0, 0.36, 0]} castShadow>
          <sphereGeometry args={[0.14, 12, 12]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.4} />
        </mesh>
      </group>

      {survivor.detected && (
        <>
          <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
            <ringGeometry args={[0.68, 0.84, 32]} />
            <meshBasicMaterial color="#10b981" transparent opacity={0.8} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
            <circleGeometry args={[0.72, 24]} />
            <meshBasicMaterial color="#10b981" transparent opacity={0.22} depthWrite={false} />
          </mesh>
          <Html position={[0, 1.45, 0]} center distanceFactor={28}>
            <div className="px-2 py-0.5 rounded bg-emerald-950/90 border border-emerald-400/70 text-[10px] font-mono text-emerald-200 whitespace-nowrap shadow">
              ✓ {survivor.id} ({survivor.detectedBy})
            </div>
          </Html>
        </>
      )}
    </group>
  );
}

function CoverageOverlay({ coverageGrid, visible }) {
  const texture = useMemo(() => {
    const data = new Uint8Array(GRID_DIM * GRID_DIM * 4);
    const tex = new THREE.DataTexture(data, GRID_DIM, GRID_DIM, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }, []);

  if (visible && coverageGrid) {
    const data = texture.image.data;
    for (let gz = 0; gz < GRID_DIM; gz++) {
      for (let gx = 0; gx < GRID_DIM; gx++) {
        const srcIdx = gz * GRID_DIM + gx;
        const dstIdx = (GRID_DIM - 1 - gz) * GRID_DIM + gx;
        const owner = coverageGrid[srcIdx];
        const p = dstIdx * 4;
        if (owner === 1) {
          data[p] = 34;
          data[p + 1] = 211;
          data[p + 2] = 238;
          data[p + 3] = 28;
        } else if (owner === 2) {
          data[p] = 52;
          data[p + 1] = 211;
          data[p + 2] = 153;
          data[p + 3] = 28;
        } else if (owner === 3) {
          data[p] = 245;
          data[p + 1] = 158;
          data[p + 2] = 11;
          data[p + 3] = 28;
        } else {
          data[p] = 0;
          data[p + 1] = 0;
          data[p + 2] = 0;
          data[p + 3] = 0;
        }
      }
    }
    texture.needsUpdate = true;
  }

  if (!visible) return null;

  return (
    <mesh position={[0, 0.34, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[GRID_DIM * GRID_CELL_SIZE, GRID_DIM * GRID_CELL_SIZE]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  );
}

export function DisasterEnvironment({
  obstacles,
  hazards,
  survivors,
  coverageGrid,
  showCoverage,
  onGroundClick,
}) {
  const concreteTex = useMemo(() => getConcreteTexture(), []);
  const brickTex = useMemo(() => getBrickTexture(), []);
  const timberTex = useMemo(() => getTimberTexture(), []);
  const stripeTex = useMemo(() => getHazardStripeTexture(), []);

  return (
    <group
      onClick={(e) => {
        if (onGroundClick) {
          e.stopPropagation();
          onGroundClick(e.point);
        }
      }}
    >
      <TerrainMesh />
      <DamagedRoads />
      <RescueCommandBase />

      {obstacles.map((el) => (
        <ObstacleElement
          key={el.id}
          el={el}
          concreteTex={concreteTex}
          brickTex={brickTex}
          timberTex={timberTex}
          stripeTex={stripeTex}
        />
      ))}

      {hazards.map((haz) => (
        <HazardZoneMarker key={haz.id} hazard={haz} />
      ))}

      {survivors.map((surv) => (
        <SurvivorMarker key={surv.id} survivor={surv} />
      ))}

      <CoverageOverlay coverageGrid={coverageGrid} visible={showCoverage} />
    </group>
  );
}
