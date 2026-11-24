import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PLAZA_ELEVATION } from "../../shared/cityLayout";
import type { ConfettiBurstEvent } from "../../shared/types";

interface PartyAtmosphereProps {
  partyMode: boolean;
  confettiBurstsRef: React.MutableRefObject<ConfettiBurstEvent[]>;
}

const STRING_LIGHT_SPANS: [number, number, number, number][] = [
  [-7.8, -7.8, 7.8, -7.8],
  [7.8, -7.8, 7.8, 7.8],
  [7.8, 7.8, -7.8, 7.8],
  [-7.8, 7.8, -7.8, -7.8],
];

const FESTIVE_COLORS = [
  "#14f195",
  "#9945ff",
  "#38bdf8",
  "#fb7185",
  "#facc15",
  "#22d3ee",
];

const BALLOON_ANCHORS: { x: number; y: number; z: number }[] = [
  { x: -8.9, y: PLAZA_ELEVATION + 0.55, z: -8.9 },
  { x: 8.9, y: PLAZA_ELEVATION + 0.55, z: -8.9 },
  { x: -8.9, y: PLAZA_ELEVATION + 0.55, z: 8.9 },
  { x: 8.9, y: PLAZA_ELEVATION + 0.55, z: 8.9 },
];

const MAX_CONFETTI = 240;
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export function PartyAtmosphere({
  partyMode,
  confettiBurstsRef,
}: PartyAtmosphereProps) {
  const discoGroupRef = useRef<THREE.Group>(null);
  const discoMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const eqBarRefs = useRef<(THREE.Mesh | null)[]>([]);
  const balloonClusterRefs = useRef<(THREE.Group | null)[]>([]);
  const bulbMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);

  const confettiMeshRef = useRef<THREE.InstancedMesh>(null);
  const confettiData = useMemo(
    () => ({
      active: new Uint8Array(MAX_CONFETTI),
      px: new Float32Array(MAX_CONFETTI),
      py: new Float32Array(MAX_CONFETTI),
      pz: new Float32Array(MAX_CONFETTI),
      vx: new Float32Array(MAX_CONFETTI),
      vy: new Float32Array(MAX_CONFETTI),
      vz: new Float32Array(MAX_CONFETTI),
      rx: new Float32Array(MAX_CONFETTI),
      ry: new Float32Array(MAX_CONFETTI),
      rz: new Float32Array(MAX_CONFETTI),
      life: new Float32Array(MAX_CONFETTI),
      maxLife: new Float32Array(MAX_CONFETTI),
      cursor: 0,
    }),
    [],
  );

  // Build catenary string light bulb positions around Central Plaza perimeter
  const stringBulbs = useMemo(() => {
    const list: { x: number; y: number; z: number; color: string }[] = [];
    const stepsPerSpan = 8;
    STRING_LIGHT_SPANS.forEach(([x1, z1, x2, z2], spanIdx) => {
      for (let i = 1; i < stepsPerSpan; i++) {
        const t = i / stepsPerSpan;
        const sag = Math.sin(t * Math.PI) * 0.85;
        list.push({
          x: x1 + (x2 - x1) * t,
          y: PLAZA_ELEVATION + 4.35 - sag,
          z: z1 + (z2 - z1) * t,
          color: FESTIVE_COLORS[(spanIdx * 3 + i) % FESTIVE_COLORS.length],
        });
      }
    });
    return list;
  }, []);

  // Hide all confetti instances at t=0 until bursts occur
  useEffect(() => {
    const mesh = confettiMeshRef.current;
    if (!mesh) return;
    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();
    for (let i = 0; i < MAX_CONFETTI; i++) {
      mesh.setMatrixAt(i, _dummy.matrix);
      _color.set(FESTIVE_COLORS[i % FESTIVE_COLORS.length]);
      mesh.setColorAt(i, _color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(0.1, delta);
    const t = state.clock.elapsedTime;

    // 1. Floating Plaza Disco Sphere + Orbiting Star Jewels
    if (discoGroupRef.current) {
      discoGroupRef.current.rotation.y += dt * (partyMode ? 2.4 : 0.75);
      discoGroupRef.current.position.y =
        PLAZA_ELEVATION + 6.25 + Math.sin(t * 2.1) * 0.14;
    }
    if (discoMatRef.current) {
      if (partyMode) {
        const hue = (t * 0.32) % 1;
        _color.setHSL(hue, 0.88, 0.6);
        discoMatRef.current.emissive.copy(_color);
        discoMatRef.current.emissiveIntensity = 0.85;
      } else {
        discoMatRef.current.emissive.set("#38bdf8");
        discoMatRef.current.emissiveIntensity = 0.28;
      }
    }

    // 2. Plaza DJ Booth Equalizer Bars
    eqBarRefs.current.forEach((bar, idx) => {
      if (!bar) return;
      const speed = partyMode ? 9.5 : 4.2;
      const amp = partyMode ? 0.85 : 0.42;
      const level = 0.28 + Math.abs(Math.sin(t * speed + idx * 1.15)) * amp;
      bar.scale.set(1, level, 1);
      bar.position.y = 0.92 + level * 0.38;
    });

    // 3. Gently swaying Balloon Clusters
    balloonClusterRefs.current.forEach((cluster, idx) => {
      if (!cluster) return;
      const swayX = Math.sin(t * 1.4 + idx * 1.7) * 0.12;
      const swayZ = Math.cos(t * 1.15 + idx * 1.3) * 0.12;
      const bob = Math.sin(t * 1.9 + idx * 0.9) * 0.08;
      cluster.rotation.set(swayZ, 0, swayX);
      cluster.position.y = BALLOON_ANCHORS[idx].y + bob;
    });

    // 4. Twinkle Plaza String Light Bulbs in Party Mode
    bulbMatRefs.current.forEach((mat, idx) => {
      if (!mat) return;
      if (partyMode) {
        const pulse = 0.65 + 0.95 * Math.max(0, Math.sin(t * 6.5 + idx * 0.7));
        mat.emissiveIntensity = pulse;
      } else {
        mat.emissiveIntensity = 0.65 + 0.2 * Math.sin(t * 2 + idx);
      }
    });

    // 5. Instanced 3D Confetti Cannon Physics
    const mesh = confettiMeshRef.current;
    if (!mesh) return;

    let colorDirty = false;
    while (confettiBurstsRef.current.length > 0) {
      const burst = confettiBurstsRef.current.shift()!;
      const count = 80;
      for (let j = 0; j < count; j++) {
        const slot = confettiData.cursor;
        confettiData.cursor = (confettiData.cursor + 1) % MAX_CONFETTI;

        const angle = Math.random() * Math.PI * 2;
        const speed = 2.8 + Math.random() * 6.4;
        confettiData.active[slot] = 1;
        confettiData.px[slot] = burst.origin.x + (Math.random() - 0.5) * 0.8;
        confettiData.py[slot] = burst.origin.y + 0.4 + Math.random() * 0.8;
        confettiData.pz[slot] = burst.origin.z + (Math.random() - 0.5) * 0.8;
        confettiData.vx[slot] = Math.cos(angle) * speed;
        confettiData.vy[slot] = 8.5 + Math.random() * 7.5;
        confettiData.vz[slot] = Math.sin(angle) * speed;
        confettiData.rx[slot] = Math.random() * Math.PI;
        confettiData.ry[slot] = Math.random() * Math.PI;
        confettiData.rz[slot] = Math.random() * Math.PI;
        confettiData.life[slot] = 0;
        confettiData.maxLife[slot] = 2.8 + Math.random() * 1.6;

        const cHex =
          j % 5 === 0
            ? burst.accentColor
            : FESTIVE_COLORS[(slot + j) % FESTIVE_COLORS.length];
        _color.set(cHex);
        mesh.setColorAt(slot, _color);
        colorDirty = true;
      }
    }

    let matrixDirty = false;
    for (let i = 0; i < MAX_CONFETTI; i++) {
      if (confettiData.active[i] === 0) continue;
      matrixDirty = true;

      confettiData.life[i] += dt;
      const lifeRatio = confettiData.life[i] / confettiData.maxLife[i];
      if (lifeRatio >= 1) {
        confettiData.active[i] = 0;
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      // Gravity + gentle air flutter drag
      confettiData.vy[i] -= 11.5 * dt;
      confettiData.vx[i] *= Math.exp(-0.9 * dt);
      confettiData.vz[i] *= Math.exp(-0.9 * dt);

      confettiData.px[i] += confettiData.vx[i] * dt + Math.sin(t * 5 + i) * 0.55 * dt;
      confettiData.py[i] += confettiData.vy[i] * dt;
      confettiData.pz[i] += confettiData.vz[i] * dt + Math.cos(t * 4.5 + i) * 0.55 * dt;

      if (confettiData.py[i] < 0.08) {
        confettiData.py[i] = 0.08;
        confettiData.vy[i] *= -0.25;
        confettiData.vx[i] *= 0.6;
        confettiData.vz[i] *= 0.6;
      }

      confettiData.rx[i] += dt * (4 + (i % 5));
      confettiData.ry[i] += dt * (5 + (i % 4));
      confettiData.rz[i] += dt * 3;

      const s = lifeRatio > 0.78 ? Math.max(0, (1 - lifeRatio) / 0.22) : 1;
      _dummy.position.set(
        confettiData.px[i],
        confettiData.py[i],
        confettiData.pz[i],
      );
      _dummy.rotation.set(confettiData.rx[i], confettiData.ry[i], confettiData.rz[i]);
      _dummy.scale.set(0.24 * s, 0.14 * s, 0.03 * s);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }

    if (matrixDirty) mesh.instanceMatrix.needsUpdate = true;
    if (colorDirty && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      {/* Floating Disco Ball & Orbiting Party Jewels above Central Plaza Obelisk */}
      <group ref={discoGroupRef} position={[0, PLAZA_ELEVATION + 6.25, 0]}>
        <mesh castShadow>
          <icosahedronGeometry args={[0.72, 1]} />
          <meshStandardMaterial
            ref={discoMatRef}
            color="#e2e8f0"
            emissive="#38bdf8"
            emissiveIntensity={0.28}
            metalness={0.92}
            roughness={0.14}
            flatShading
          />
        </mesh>
        {[0, 1, 2, 3].map((i) => {
          const ang = (i / 4) * Math.PI * 2;
          return (
            <mesh
              key={`disco-star-${i}`}
              position={[Math.cos(ang) * 1.35, (i % 2 === 0 ? 1 : -1) * 0.2, Math.sin(ang) * 1.35]}
            >
              <octahedronGeometry args={[0.16, 0]} />
              <meshStandardMaterial
                color={FESTIVE_COLORS[i]}
                emissive={FESTIVE_COLORS[i]}
                emissiveIntensity={partyMode ? 1.5 : 0.75}
              />
            </mesh>
          );
        })}
      </group>

      {/* Festive String Light Poles & Multi-Colored Bulb Garlands around Central Plaza */}
      {[
        [-7.8, -7.8],
        [7.8, -7.8],
        [-7.8, 7.8],
        [7.8, 7.8],
      ].map(([px, pz], idx) => (
        <mesh
          key={`festoon-pole-${idx}`}
          position={[px, PLAZA_ELEVATION + 2.25, pz]}
          castShadow
        >
          <cylinderGeometry args={[0.06, 0.08, 4.5, 8]} />
          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
        </mesh>
      ))}

      {stringBulbs.map((bulb, idx) => (
        <mesh key={`festoon-bulb-${idx}`} position={[bulb.x, bulb.y, bulb.z]}>
          <sphereGeometry args={[0.13, 8, 8]} />
          <meshStandardMaterial
            ref={(el) => {
              bulbMatRefs.current[idx] = el;
            }}
            color={bulb.color}
            emissive={bulb.color}
            emissiveIntensity={0.75}
            roughness={0.2}
          />
        </mesh>
      ))}

      {/* Plaza Mini DJ Stage & Equalizer Pillars (SW plaza clear zone) */}
      <group
        position={[-5.9, PLAZA_ELEVATION, 5.9]}
        rotation={[0, (3 * Math.PI) / 4, 0]}
      >
        {/* Stage deck */}
        <mesh position={[0, 0.12, 0]} receiveShadow castShadow>
          <boxGeometry args={[2.5, 0.24, 1.4]} />
          <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.45} />
        </mesh>
        {/* DJ Console table */}
        <mesh position={[0, 0.56, 0.15]} castShadow>
          <boxGeometry args={[1.65, 0.64, 0.62]} />
          <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.6} />
        </mesh>
        {/* Glowing Turntable Platter discs */}
        {[-0.42, 0.42].map((dx, i) => (
          <mesh key={`turntable-${i}`} position={[dx, 0.9, 0.15]}>
            <cylinderGeometry args={[0.24, 0.24, 0.04, 16]} />
            <meshStandardMaterial
              color={i === 0 ? "#14f195" : "#fb7185"}
              emissive={i === 0 ? "#14f195" : "#fb7185"}
              emissiveIntensity={partyMode ? 1.15 : 0.55}
            />
          </mesh>
        ))}
        {/* 5 Animated Neon Equalizer Bars behind the booth */}
        {[-0.72, -0.36, 0, 0.36, 0.72].map((bx, i) => (
          <mesh
            key={`eq-bar-${i}`}
            ref={(el) => {
              eqBarRefs.current[i] = el;
            }}
            position={[bx, 1.25, -0.45]}
          >
            <boxGeometry args={[0.22, 0.85, 0.14]} />
            <meshStandardMaterial
              color={FESTIVE_COLORS[i]}
              emissive={FESTIVE_COLORS[i]}
              emissiveIntensity={partyMode ? 1.35 : 0.7}
              roughness={0.25}
            />
          </mesh>
        ))}
      </group>

      {/* Bouncy Tethered Party Balloon Clusters on Plaza Corners */}
      {BALLOON_ANCHORS.map((anchor, idx) => (
        <group
          key={`balloon-cluster-${idx}`}
          ref={(el) => {
            balloonClusterRefs.current[idx] = el;
          }}
          position={[anchor.x, anchor.y, anchor.z]}
        >
          {[
            { ox: 0, oy: 2.35, oz: 0, c: FESTIVE_COLORS[(idx * 2) % FESTIVE_COLORS.length] },
            {
              ox: 0.28,
              oy: 2.05,
              oz: 0.18,
              c: FESTIVE_COLORS[(idx * 2 + 1) % FESTIVE_COLORS.length],
            },
            {
              ox: -0.26,
              oy: 2.15,
              oz: -0.15,
              c: FESTIVE_COLORS[(idx * 2 + 3) % FESTIVE_COLORS.length],
            },
          ].map((b, bIdx) => (
            <group key={`b-${bIdx}`}>
              <mesh position={[b.ox * 0.5, b.oy * 0.5, b.oz * 0.5]}>
                <cylinderGeometry args={[0.01, 0.01, b.oy, 4]} />
                <meshBasicMaterial color="#cbd5e1" />
              </mesh>
              <mesh position={[b.ox, b.oy, b.oz]} scale={[0.92, 1.12, 0.92]} castShadow>
                <sphereGeometry args={[0.26, 12, 12]} />
                <meshStandardMaterial
                  color={b.c}
                  emissive={b.c}
                  emissiveIntensity={0.22}
                  roughness={0.2}
                  metalness={0.1}
                />
              </mesh>
            </group>
          ))}
        </group>
      ))}

      {/* Zero-GC Instanced 3D Confetti Cannon */}
      <instancedMesh
        ref={confettiMeshRef}
        args={[undefined, undefined, MAX_CONFETTI]}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          color="#ffffff"
          roughness={0.35}
          metalness={0.15}
        />
      </instancedMesh>
    </group>
  );
}
