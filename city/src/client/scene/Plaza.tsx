import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PLAZA_ELEVATION, PLAZA_RADIUS } from "../../shared/cityLayout";
import { createPlazaStoneTexture } from "./textures";

const PLAZA_TREES: [number, number][] = [
  [-7.8, -7.8],
  [7.8, -7.8],
  [-7.8, 7.8],
  [7.8, 7.8],
];

const PLAZA_BENCHES: { x: number; z: number; rotY: number }[] = [
  { x: -4.2, z: -7.8, rotY: 0 },
  { x: 4.2, z: -7.8, rotY: 0 },
  { x: -4.2, z: 7.8, rotY: Math.PI },
  { x: 4.2, z: 7.8, rotY: Math.PI },
  { x: -7.8, z: -4.2, rotY: Math.PI / 2 },
  { x: 7.8, z: 4.2, rotY: -Math.PI / 2 },
];

export function Plaza() {
  const stoneTex = useMemo(() => createPlazaStoneTexture(), []);
  const ringARef = useRef<THREE.Mesh>(null);
  const ringBRef = useRef<THREE.Mesh>(null);
  const ringCRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    const dt = Math.min(0.1, delta);
    if (ringARef.current) ringARef.current.rotation.y += dt * 0.48;
    if (ringBRef.current) ringBRef.current.rotation.y -= dt * 0.36;
    if (ringCRef.current) ringCRef.current.rotation.z += dt * 0.28;
  });

  return (
    <group>
      {/* Lower stepped stone rim */}
      <mesh position={[0, PLAZA_ELEVATION * 0.45, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[PLAZA_RADIUS + 0.55, PLAZA_RADIUS + 0.9, PLAZA_ELEVATION * 0.9, 16]} />
        <meshStandardMaterial color="#b4aea2" roughness={0.82} />
      </mesh>

      {/* Main Central Plaza stone deck */}
      <mesh position={[0, PLAZA_ELEVATION * 0.5, 0]} receiveShadow>
        <cylinderGeometry args={[PLAZA_RADIUS, PLAZA_RADIUS + 0.15, PLAZA_ELEVATION, 24]} />
        <meshStandardMaterial map={stoneTex} color="#e8e3d9" roughness={0.76} />
      </mesh>

      {/* Four cardinal stone approach ramps connecting roads to the plaza */}
      {[
        { x: 0, z: -PLAZA_RADIUS - 0.1, w: 5.2, d: 2.2 },
        { x: 0, z: PLAZA_RADIUS + 0.1, w: 5.2, d: 2.2 },
        { x: -PLAZA_RADIUS - 0.1, z: 0, w: 2.2, d: 5.2 },
        { x: PLAZA_RADIUS + 0.1, z: 0, w: 2.2, d: 5.2 },
      ].map((step, i) => (
        <mesh
          key={`plaza-step-${i}`}
          position={[step.x, PLAZA_ELEVATION * 0.42, step.z]}
          receiveShadow
        >
          <boxGeometry args={[step.w, PLAZA_ELEVATION * 0.82, step.d]} />
          <meshStandardMaterial color="#cbc5b9" roughness={0.8} />
        </mesh>
      ))}

      {/* Solana architectural floor inlay rings */}
      <mesh position={[0, PLAZA_ELEVATION + 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <ringGeometry args={[8.4, 8.75, 48]} />
        <meshStandardMaterial
          color="#334155"
          roughness={0.55}
          metalness={0.25}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>
      <mesh position={[0, PLAZA_ELEVATION + 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[4.4, 4.72, 48]} />
        <meshStandardMaterial
          color="#14f195"
          emissive="#14f195"
          emissiveIntensity={0.35}
          roughness={0.35}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </mesh>
      <mesh position={[0, PLAZA_ELEVATION + 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[3.7, 3.96, 48]} />
        <meshStandardMaterial
          color="#9945ff"
          emissive="#9945ff"
          emissiveIntensity={0.35}
          roughness={0.35}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </mesh>

      {/* Central Solana Monument Sculpture */}
      <group position={[0, PLAZA_ELEVATION, 0]}>
        <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[2.1, 2.5, 0.56, 8]} />
          <meshStandardMaterial color="#334155" roughness={0.55} metalness={0.25} />
        </mesh>
        <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.45, 1.75, 0.34, 8]} />
          <meshStandardMaterial color="#1e293b" roughness={0.42} metalness={0.55} />
        </mesh>

        {/* Tapered brushed-titanium obelisk core */}
        <mesh position={[0, 3.05, 0]} castShadow>
          <cylinderGeometry args={[0.32, 0.72, 4.3, 4]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.25} metalness={0.82} />
        </mesh>

        {/* Emerald + Cyan + Violet kinetic Solana rings */}
        <mesh ref={ringARef} position={[0, 3.2, 0]} rotation={[0.45, 0, 0.3]}>
          <torusGeometry args={[1.55, 0.075, 12, 48]} />
          <meshStandardMaterial
            color="#14f195"
            emissive="#14f195"
            emissiveIntensity={0.45}
            roughness={0.22}
            metalness={0.75}
          />
        </mesh>
        <mesh ref={ringBRef} position={[0, 3.2, 0]} rotation={[-0.5, 0.6, -0.3]}>
          <torusGeometry args={[1.9, 0.065, 12, 48]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#38bdf8"
            emissiveIntensity={0.4}
            roughness={0.24}
            metalness={0.78}
          />
        </mesh>
        <mesh ref={ringCRef} position={[0, 3.2, 0]} rotation={[Math.PI / 2.6, 0.2, 0.6]}>
          <torusGeometry args={[2.22, 0.055, 12, 48]} />
          <meshStandardMaterial
            color="#9945ff"
            emissive="#9945ff"
            emissiveIntensity={0.45}
            roughness={0.24}
            metalness={0.75}
          />
        </mesh>
      </group>

      {/* Plaza Corner Planters & Stylized Trees */}
      {PLAZA_TREES.map(([tx, tz], i) => (
        <group key={`ptree-${i}`} position={[tx, PLAZA_ELEVATION, tz]}>
          <mesh position={[0, 0.26, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.9, 0.52, 1.9]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.53, 0]}>
            <boxGeometry args={[1.5, 0.06, 1.5]} />
            <meshStandardMaterial color="#4b3f35" roughness={0.95} />
          </mesh>
          <mesh position={[0, 1.25, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.24, 1.5, 8]} />
            <meshStandardMaterial color="#6e4e37" roughness={0.9} />
          </mesh>
          <mesh position={[0, 2.35, 0]} castShadow>
            <icosahedronGeometry args={[1.05, 1]} />
            <meshStandardMaterial color="#3c8754" roughness={0.78} />
          </mesh>
          <mesh position={[0.42, 2.65, -0.25]} castShadow>
            <icosahedronGeometry args={[0.68, 1]} />
            <meshStandardMaterial color="#4da065" roughness={0.78} />
          </mesh>
        </group>
      ))}

      {/* Plaza Architectural Benches */}
      {PLAZA_BENCHES.map((b, i) => (
        <group key={`bench-${i}`} position={[b.x, PLAZA_ELEVATION, b.z]} rotation={[0, b.rotY, 0]}>
          <mesh position={[-0.75, 0.22, 0]} castShadow>
            <boxGeometry args={[0.18, 0.44, 0.6]} />
            <meshStandardMaterial color="#475569" roughness={0.5} metalness={0.5} />
          </mesh>
          <mesh position={[0.75, 0.22, 0]} castShadow>
            <boxGeometry args={[0.18, 0.44, 0.6]} />
            <meshStandardMaterial color="#475569" roughness={0.5} metalness={0.5} />
          </mesh>
          <mesh position={[0, 0.46, 0]} castShadow>
            <boxGeometry args={[1.9, 0.12, 0.66]} />
            <meshStandardMaterial color="#b07d4f" roughness={0.72} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
