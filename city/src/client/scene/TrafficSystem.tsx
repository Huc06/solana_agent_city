import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { ROAD_ELEVATION } from "../../shared/cityLayout";

interface TrafficSystemProps {
  timeOfDayRef: React.MutableRefObject<number>;
}

type SignalColor = "green" | "yellow" | "red";
type RoadAxis = "x" | "z";
type VehicleKind = "taxi" | "sedan" | "bus" | "van" | "scooter";

interface RoadNode {
  id: string;
  x: number;
  z: number;
  neighbors: string[];
  signalPhaseOffset?: number;
}

const ROAD_TOP_Y = ROAD_ELEVATION + 0.012;
const LANE_OFFSET = 1.0;
const CYCLE_SECONDS = 14.0;
const TURN_HALF_SPAN = 2.6;
const STOP_BUFFER = 4.05;

const ROAD_NODES: Record<string, RoadNode> = {
  // 8 Signalized Inner Loop & Plaza Promenade Intersections
  nw_inner: {
    id: "nw_inner",
    x: -15,
    z: -15,
    neighbors: ["n_prom", "w_prom", "n_nw", "w_nw"],
    signalPhaseOffset: 0.0,
  },
  n_prom: {
    id: "n_prom",
    x: 0,
    z: -15,
    neighbors: ["nw_inner", "ne_inner", "n_mid"],
    signalPhaseOffset: 3.5,
  },
  ne_inner: {
    id: "ne_inner",
    x: 15,
    z: -15,
    neighbors: ["n_prom", "e_prom", "n_ne", "e_ne"],
    signalPhaseOffset: 7.0,
  },
  e_prom: {
    id: "e_prom",
    x: 15,
    z: 0,
    neighbors: ["ne_inner", "se_inner", "e_mid"],
    signalPhaseOffset: 3.5,
  },
  se_inner: {
    id: "se_inner",
    x: 15,
    z: 15,
    neighbors: ["s_prom", "e_prom", "s_se", "e_se"],
    signalPhaseOffset: 0.0,
  },
  s_prom: {
    id: "s_prom",
    x: 0,
    z: 15,
    neighbors: ["sw_inner", "se_inner", "s_mid"],
    signalPhaseOffset: 3.5,
  },
  sw_inner: {
    id: "sw_inner",
    x: -15,
    z: 15,
    neighbors: ["s_prom", "w_prom", "s_sw", "w_sw"],
    signalPhaseOffset: 7.0,
  },
  w_prom: {
    id: "w_prom",
    x: -15,
    z: 0,
    neighbors: ["nw_inner", "sw_inner", "w_mid"],
    signalPhaseOffset: 3.5,
  },

  // Outer Boulevard Loop Connectors
  n_nw: { id: "n_nw", x: -15, z: -31, neighbors: ["nw_inner", "n_mid"] },
  n_mid: { id: "n_mid", x: 0, z: -31, neighbors: ["n_nw", "n_ne", "n_prom"] },
  n_ne: { id: "n_ne", x: 15, z: -31, neighbors: ["ne_inner", "n_mid"] },

  s_sw: { id: "s_sw", x: -15, z: 31, neighbors: ["sw_inner", "s_mid"] },
  s_mid: { id: "s_mid", x: 0, z: 31, neighbors: ["s_sw", "s_se", "s_prom"] },
  s_se: { id: "s_se", x: 15, z: 31, neighbors: ["se_inner", "s_mid"] },

  w_nw: { id: "w_nw", x: -31, z: -15, neighbors: ["nw_inner", "w_mid"] },
  w_mid: { id: "w_mid", x: -31, z: 0, neighbors: ["w_nw", "w_sw", "w_prom"] },
  w_sw: { id: "w_sw", x: -31, z: 15, neighbors: ["sw_inner", "w_mid"] },

  e_ne: { id: "e_ne", x: 31, z: -15, neighbors: ["ne_inner", "e_mid"] },
  e_mid: { id: "e_mid", x: 31, z: 0, neighbors: ["e_ne", "e_se", "e_prom"] },
  e_se: { id: "e_se", x: 31, z: 15, neighbors: ["se_inner", "e_mid"] },
};

interface SignalPolePlacement {
  key: string;
  nodeId: string;
  axis: RoadAxis;
  x: number;
  z: number;
  rotY: number;
}

const SIGNAL_POLES: SignalPolePlacement[] = [
  // 4-Way Major Intersections (±15, ±15) - placed on outer curbs clear of lamps
  // (-15, -15)
  { key: "nw-z", nodeId: "nw_inner", axis: "z", x: -17.95, z: -12.05, rotY: Math.PI / 2 },
  { key: "nw-x", nodeId: "nw_inner", axis: "x", x: -12.05, z: -17.95, rotY: 0 },
  // (+15, -15)
  { key: "ne-z", nodeId: "ne_inner", axis: "z", x: 17.95, z: -12.05, rotY: -Math.PI / 2 },
  { key: "ne-x", nodeId: "ne_inner", axis: "x", x: 12.05, z: -17.95, rotY: 0 },
  // (-15, +15)
  { key: "sw-z", nodeId: "sw_inner", axis: "z", x: -17.95, z: 12.05, rotY: Math.PI / 2 },
  { key: "sw-x", nodeId: "sw_inner", axis: "x", x: -12.05, z: 17.95, rotY: Math.PI },
  // (+15, +15)
  { key: "se-z", nodeId: "se_inner", axis: "z", x: 17.95, z: 12.05, rotY: -Math.PI / 2 },
  { key: "se-x", nodeId: "se_inner", axis: "x", x: 12.05, z: 17.95, rotY: Math.PI },

  // 4 Promenade T-Junctions facing the Plaza edge
  { key: "np-x", nodeId: "n_prom", axis: "x", x: -3.05, z: -12.1, rotY: Math.PI },
  { key: "np-z", nodeId: "n_prom", axis: "z", x: 3.05, z: -17.5, rotY: -Math.PI / 2 },
  { key: "sp-x", nodeId: "s_prom", axis: "x", x: 3.05, z: 12.1, rotY: 0 },
  { key: "sp-z", nodeId: "s_prom", axis: "z", x: -3.05, z: 17.5, rotY: Math.PI / 2 },
  { key: "wp-z", nodeId: "w_prom", axis: "z", x: -12.1, z: -3.05, rotY: -Math.PI / 2 },
  { key: "wp-x", nodeId: "w_prom", axis: "x", x: -17.5, z: 3.05, rotY: Math.PI },
  { key: "ep-z", nodeId: "e_prom", axis: "z", x: 12.1, z: 3.05, rotY: Math.PI / 2 },
  { key: "ep-x", nodeId: "e_prom", axis: "x", x: 17.5, z: -3.05, rotY: 0 },
];

function getSignalColor(
  elapsed: number,
  phaseOffset: number,
  axis: RoadAxis,
): SignalColor {
  const t = (((elapsed + phaseOffset) % CYCLE_SECONDS) + CYCLE_SECONDS) % CYCLE_SECONDS;
  if (axis === "z") {
    if (t < 5.2) return "green";
    if (t < 6.8) return "yellow";
    return "red";
  }
  if (t >= 7.3 && t < 12.5) return "green";
  if (t >= 12.5 && t < 14.0) return "yellow";
  return "red";
}

interface VehicleSpec {
  id: string;
  kind: VehicleKind;
  bodyColor: string;
  accentColor: string;
  maxSpeed: number;
  halfLen: number;
  wheelRadius: number;
  startFrom: string;
  startTo: string;
  startS: number;
}

const VEHICLE_FLEET: VehicleSpec[] = [
  {
    id: "taxi-1",
    kind: "taxi",
    bodyColor: "#facc15",
    accentColor: "#0f172a",
    maxSpeed: 6.2,
    halfLen: 1.05,
    wheelRadius: 0.21,
    startFrom: "nw_inner",
    startTo: "n_prom",
    startS: 4.0,
  },
  {
    id: "taxi-2",
    kind: "taxi",
    bodyColor: "#facc15",
    accentColor: "#0f172a",
    maxSpeed: 6.0,
    halfLen: 1.05,
    wheelRadius: 0.21,
    startFrom: "se_inner",
    startTo: "s_prom",
    startS: 6.5,
  },
  {
    id: "bus-1",
    kind: "bus",
    bodyColor: "#0284c7",
    accentColor: "#14f195",
    maxSpeed: 4.5,
    halfLen: 1.55,
    wheelRadius: 0.26,
    startFrom: "n_prom",
    startTo: "ne_inner",
    startS: 5.5,
  },
  {
    id: "bus-2",
    kind: "bus",
    bodyColor: "#0ea5e9",
    accentColor: "#38bdf8",
    maxSpeed: 4.4,
    halfLen: 1.55,
    wheelRadius: 0.26,
    startFrom: "s_prom",
    startTo: "sw_inner",
    startS: 5.0,
  },
  {
    id: "sedan-1",
    kind: "sedan",
    bodyColor: "#38bdf8",
    accentColor: "#0f172a",
    maxSpeed: 6.5,
    halfLen: 1.02,
    wheelRadius: 0.21,
    startFrom: "ne_inner",
    startTo: "e_prom",
    startS: 4.5,
  },
  {
    id: "sedan-2",
    kind: "sedan",
    bodyColor: "#9945ff",
    accentColor: "#1e1b4b",
    maxSpeed: 6.3,
    halfLen: 1.02,
    wheelRadius: 0.21,
    startFrom: "w_prom",
    startTo: "nw_inner",
    startS: 5.2,
  },
  {
    id: "sedan-3",
    kind: "sedan",
    bodyColor: "#14f195",
    accentColor: "#064e3b",
    maxSpeed: 6.6,
    halfLen: 1.02,
    wheelRadius: 0.21,
    startFrom: "n_nw",
    startTo: "n_mid",
    startS: 6.0,
  },
  {
    id: "sedan-4",
    kind: "sedan",
    bodyColor: "#e2e8f0",
    accentColor: "#334155",
    maxSpeed: 6.1,
    halfLen: 1.02,
    wheelRadius: 0.21,
    startFrom: "s_se",
    startTo: "s_mid",
    startS: 7.0,
  },
  {
    id: "van-1",
    kind: "van",
    bodyColor: "#f97316",
    accentColor: "#fff7ed",
    maxSpeed: 5.2,
    halfLen: 1.22,
    wheelRadius: 0.23,
    startFrom: "e_prom",
    startTo: "se_inner",
    startS: 4.5,
  },
  {
    id: "van-2",
    kind: "van",
    bodyColor: "#10b981",
    accentColor: "#ecfdf5",
    maxSpeed: 5.3,
    halfLen: 1.22,
    wheelRadius: 0.23,
    startFrom: "w_nw",
    startTo: "w_mid",
    startS: 5.5,
  },
  {
    id: "van-3",
    kind: "van",
    bodyColor: "#cbd5e1",
    accentColor: "#38bdf8",
    maxSpeed: 5.1,
    halfLen: 1.22,
    wheelRadius: 0.23,
    startFrom: "e_se",
    startTo: "e_mid",
    startS: 6.5,
  },
  {
    id: "scooter-1",
    kind: "scooter",
    bodyColor: "#22d3ee",
    accentColor: "#facc15",
    maxSpeed: 7.1,
    halfLen: 0.58,
    wheelRadius: 0.16,
    startFrom: "sw_inner",
    startTo: "w_prom",
    startS: 5.0,
  },
  {
    id: "scooter-2",
    kind: "scooter",
    bodyColor: "#fb7185",
    accentColor: "#fef08a",
    maxSpeed: 7.2,
    halfLen: 0.58,
    wheelRadius: 0.16,
    startFrom: "n_ne",
    startTo: "ne_inner",
    startS: 6.5,
  },
  {
    id: "scooter-3",
    kind: "scooter",
    bodyColor: "#facc15",
    accentColor: "#14f195",
    maxSpeed: 6.9,
    halfLen: 0.58,
    wheelRadius: 0.16,
    startFrom: "s_sw",
    startTo: "sw_inner",
    startS: 6.0,
  },
  {
    id: "taxi-3",
    kind: "taxi",
    bodyColor: "#facc15",
    accentColor: "#0f172a",
    maxSpeed: 5.9,
    halfLen: 1.05,
    wheelRadius: 0.21,
    startFrom: "e_ne",
    startTo: "e_mid",
    startS: 5.0,
  },
  {
    id: "sedan-5",
    kind: "sedan",
    bodyColor: "#fb7185",
    accentColor: "#4c0519",
    maxSpeed: 6.4,
    halfLen: 1.02,
    wheelRadius: 0.21,
    startFrom: "w_sw",
    startTo: "w_mid",
    startS: 5.5,
  },
];

interface VehicleRuntime {
  fromId: string;
  toId: string;
  nextId: string;
  s: number;
  speed: number;
  braking: boolean;
  wheelRot: number;
  inTurn: boolean;
  turnProgress: number;
  turnLength: number;
  p0x: number;
  p0z: number;
  p1x: number;
  p1z: number;
  p2x: number;
  p2z: number;
  x: number;
  z: number;
  yaw: number;
}

function edgeGeom(fromId: string, toId: string) {
  const a = ROAD_NODES[fromId];
  const b = ROAD_NODES[toId];
  const vx = b.x - a.x;
  const vz = b.z - a.z;
  const len = Math.hypot(vx, vz) || 1;
  const dx = vx / len;
  const dz = vz / len;
  // Right-hand perpendicular vector when facing (dx, dz)
  const rx = -dz;
  const rz = dx;
  const axis: RoadAxis = Math.abs(dx) > Math.abs(dz) ? "x" : "z";
  return { a, b, len, dx, dz, rx, rz, axis };
}

function pickNextNode(fromId: string, toId: string, rngBias: number): string {
  const candidates = ROAD_NODES[toId].neighbors.filter((n) => n !== fromId);
  if (candidates.length === 0) return fromId;
  const idx = Math.floor(
    ((Math.random() * 0.7 + rngBias * 0.3) % 1) * candidates.length,
  );
  return candidates[idx];
}

function normalizeAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

interface PoleRefs {
  redFront: THREE.MeshStandardMaterial | null;
  yellowFront: THREE.MeshStandardMaterial | null;
  greenFront: THREE.MeshStandardMaterial | null;
  redBack: THREE.MeshStandardMaterial | null;
  yellowBack: THREE.MeshStandardMaterial | null;
  greenBack: THREE.MeshStandardMaterial | null;
  pedWalk: THREE.MeshStandardMaterial | null;
  pedStop: THREE.MeshStandardMaterial | null;
}

interface VehicleRefs {
  group: THREE.Group | null;
  wheels: (THREE.Mesh | null)[];
  headlightMat: THREE.MeshStandardMaterial | null;
  brakeMat: THREE.MeshStandardMaterial | null;
  groundBeamMat: THREE.MeshBasicMaterial | null;
}

const _lightOff = new THREE.Color("#1e293b");
const _redGlow = new THREE.Color("#ef4444");
const _yellowGlow = new THREE.Color("#f59e0b");
const _greenGlow = new THREE.Color("#10b981");

function VehicleModel({
  spec,
  onRegisterRefs,
}: {
  spec: VehicleSpec;
  onRegisterRefs: (refs: VehicleRefs) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const wheelsRef = useRef<(THREE.Mesh | null)[]>([]);
  const headlightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const brakeMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const groundBeamMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const registerCallbackRef = useRef(onRegisterRefs);
  registerCallbackRef.current = onRegisterRefs;

  useEffect(() => {
    registerCallbackRef.current({
      group: groupRef.current,
      wheels: wheelsRef.current,
      headlightMat: headlightMatRef.current,
      brakeMat: brakeMatRef.current,
      groundBeamMat: groundBeamMatRef.current,
    });
  }, []);

  const registerWheel = (idx: number) => (el: THREE.Mesh | null) => {
    wheelsRef.current[idx] = el;
  };

  const r = spec.wheelRadius;

  if (spec.kind === "scooter") {
    return (
      <group ref={groupRef}>
        {/* Front & Rear Wheels */}
        {[0.36, -0.36].map((wz, i) => (
          <mesh
            key={`w-${i}`}
            ref={registerWheel(i)}
            position={[0, r, wz]}
            rotation={[0, 0, Math.PI / 2]}
            castShadow
          >
            <cylinderGeometry args={[r, r, 0.11, 12]} />
            <meshStandardMaterial color="#18181b" roughness={0.85} />
          </mesh>
        ))}

        {/* Scooter Step Frame & Fairing */}
        <mesh position={[0, 0.28, 0]} castShadow>
          <boxGeometry args={[0.26, 0.14, 0.78]} />
          <meshStandardMaterial color={spec.bodyColor} roughness={0.35} metalness={0.25} />
        </mesh>
        <mesh position={[0, 0.48, 0.3]} rotation={[-0.22, 0, 0]} castShadow>
          <boxGeometry args={[0.26, 0.36, 0.14]} />
          <meshStandardMaterial color={spec.bodyColor} roughness={0.35} metalness={0.25} />
        </mesh>
        {/* Handlebar & Windscreen */}
        <mesh position={[0, 0.68, 0.28]}>
          <boxGeometry args={[0.42, 0.05, 0.06]} />
          <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.78, 0.32]} rotation={[-0.25, 0, 0]}>
          <boxGeometry args={[0.24, 0.16, 0.03]} />
          <meshStandardMaterial color="#bae6fd" transparent opacity={0.6} roughness={0.1} />
        </mesh>
        {/* Seat & Delivery Cargo Box */}
        <mesh position={[0, 0.42, -0.05]} castShadow>
          <boxGeometry args={[0.24, 0.12, 0.4]} />
          <meshStandardMaterial color="#1e293b" roughness={0.75} />
        </mesh>
        <mesh position={[0, 0.58, -0.34]} castShadow>
          <boxGeometry args={[0.32, 0.26, 0.3]} />
          <meshStandardMaterial color={spec.accentColor} roughness={0.35} />
        </mesh>
        {/* Stylized Rider Torso & Helmet */}
        <mesh position={[0, 0.66, -0.02]} rotation={[0.18, 0, 0]} castShadow>
          <capsuleGeometry args={[0.11, 0.22, 4, 8]} />
          <meshStandardMaterial color="#334155" roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.94, 0.03]} castShadow>
          <sphereGeometry args={[0.13, 10, 10]} />
          <meshStandardMaterial color={spec.accentColor} roughness={0.28} metalness={0.2} />
        </mesh>

        {/* Headlight & Taillight */}
        <mesh position={[0, 0.52, 0.38]}>
          <boxGeometry args={[0.12, 0.08, 0.04]} />
          <meshStandardMaterial
            ref={headlightMatRef}
            color="#fef9c3"
            emissive="#fef08a"
            emissiveIntensity={1.2}
          />
        </mesh>
        <mesh position={[0, 0.44, -0.49]}>
          <boxGeometry args={[0.14, 0.07, 0.04]} />
          <meshStandardMaterial
            ref={brakeMatRef}
            color="#ef4444"
            emissive="#ef4444"
            emissiveIntensity={0.65}
          />
        </mesh>
        {/* Night headlight projection cone on road */}
        <mesh position={[0, 0.015, 1.0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.55, 1.1]} />
          <meshBasicMaterial
            ref={groundBeamMatRef}
            color="#fef08a"
            transparent
            opacity={0.0}
            depthWrite={false}
          />
        </mesh>
      </group>
    );
  }

  if (spec.kind === "bus") {
    return (
      <group ref={groupRef}>
        {/* 4 Heavy Transit Wheels + Hubcaps */}
        {[
          [-0.56, r, 0.96],
          [0.56, r, 0.96],
          [-0.56, r, -0.96],
          [0.56, r, -0.96],
        ].map(([wx, wy, wz], i) => (
          <mesh
            key={`w-${i}`}
            ref={registerWheel(i)}
            position={[wx, wy, wz]}
            rotation={[0, 0, Math.PI / 2]}
            castShadow
          >
            <cylinderGeometry args={[r, r, 0.18, 14]} />
            <meshStandardMaterial color="#18181b" roughness={0.85} />
          </mesh>
        ))}

        {/* Chassis & Lower Skirt */}
        <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.18, 0.24, 3.06]} />
          <meshStandardMaterial color="#1e293b" roughness={0.65} metalness={0.25} />
        </mesh>
        {/* Main Lower Coach Body */}
        <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.2, 0.56, 3.04]} />
          <meshStandardMaterial color={spec.bodyColor} roughness={0.32} metalness={0.3} />
        </mesh>
        {/* Panoramic Window Band */}
        <mesh position={[0, 1.16, 0.02]}>
          <boxGeometry args={[1.14, 0.38, 2.94]} />
          <meshStandardMaterial
            color="#0f172a"
            roughness={0.12}
            metalness={0.85}
          />
        </mesh>
        {/* Upper Roof Cap */}
        <mesh position={[0, 1.41, 0]} castShadow>
          <boxGeometry args={[1.16, 0.14, 2.96]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.45} />
        </mesh>
        {/* Roof HVAC Pods */}
        {[-0.65, 0.55].map((rz, i) => (
          <mesh key={`ac-${i}`} position={[0, 1.53, rz]} castShadow>
            <boxGeometry args={[0.68, 0.1, 0.62]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.55} />
          </mesh>
        ))}
        {/* Glowing Transit Destination Board */}
        <mesh position={[0, 1.32, 1.51]}>
          <boxGeometry args={[0.84, 0.13, 0.04]} />
          <meshStandardMaterial
            color={spec.accentColor}
            emissive={spec.accentColor}
            emissiveIntensity={1.15}
          />
        </mesh>
        {/* Headlights & Brake Lights */}
        <mesh position={[0, 0.52, 1.53]}>
          <boxGeometry args={[0.96, 0.12, 0.04]} />
          <meshStandardMaterial
            ref={headlightMatRef}
            color="#fef9c3"
            emissive="#fef08a"
            emissiveIntensity={1.1}
          />
        </mesh>
        <mesh position={[0, 0.55, -1.53]}>
          <boxGeometry args={[0.96, 0.14, 0.04]} />
          <meshStandardMaterial
            ref={brakeMatRef}
            color="#ef4444"
            emissive="#ef4444"
            emissiveIntensity={0.65}
          />
        </mesh>
        <mesh position={[0, 0.015, 2.55]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.15, 1.9]} />
          <meshBasicMaterial
            ref={groundBeamMatRef}
            color="#fef08a"
            transparent
            opacity={0.0}
            depthWrite={false}
          />
        </mesh>
      </group>
    );
  }

  if (spec.kind === "van") {
    return (
      <group ref={groupRef}>
        {[
          [-0.5, r, 0.72],
          [0.5, r, 0.72],
          [-0.5, r, -0.74],
          [0.5, r, -0.74],
        ].map(([wx, wy, wz], i) => (
          <mesh
            key={`w-${i}`}
            ref={registerWheel(i)}
            position={[wx, wy, wz]}
            rotation={[0, 0, Math.PI / 2]}
            castShadow
          >
            <cylinderGeometry args={[r, r, 0.16, 14]} />
            <meshStandardMaterial color="#18181b" roughness={0.85} />
          </mesh>
        ))}

        {/* Underbody Sill & Bumpers */}
        <mesh position={[0, 0.28, 0]} castShadow>
          <boxGeometry args={[1.04, 0.18, 2.42]} />
          <meshStandardMaterial color="#1e293b" roughness={0.7} />
        </mesh>
        {/* Front Cab Hood & Nose */}
        <mesh position={[0, 0.56, 0.84]} castShadow receiveShadow>
          <boxGeometry args={[1.02, 0.42, 0.68]} />
          <meshStandardMaterial color={spec.bodyColor} roughness={0.34} metalness={0.25} />
        </mesh>
        {/* High Cargo Box Body */}
        <mesh position={[0, 0.78, -0.26]} castShadow receiveShadow>
          <boxGeometry args={[1.06, 0.84, 1.8]} />
          <meshStandardMaterial color={spec.bodyColor} roughness={0.36} metalness={0.2} />
        </mesh>
        {/* Accent Side Stripe */}
        <mesh position={[0, 0.74, -0.26]}>
          <boxGeometry args={[1.08, 0.14, 1.65]} />
          <meshStandardMaterial color={spec.accentColor} roughness={0.4} />
        </mesh>
        {/* Cab Windshield */}
        <mesh position={[0, 0.88, 0.64]} rotation={[-0.36, 0, 0]}>
          <boxGeometry args={[0.92, 0.34, 0.22]} />
          <meshStandardMaterial color="#0f172a" roughness={0.12} metalness={0.85} />
        </mesh>
        {/* Roof Rack Rails */}
        {[-0.36, 0.36].map((rx, i) => (
          <mesh key={`rack-${i}`} position={[rx, 1.24, -0.28]}>
            <boxGeometry args={[0.06, 0.06, 1.35]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.35} />
          </mesh>
        ))}
        {/* Headlights & Brake Lights */}
        <mesh position={[0, 0.44, 1.2]}>
          <boxGeometry args={[0.84, 0.1, 0.04]} />
          <meshStandardMaterial
            ref={headlightMatRef}
            color="#fef9c3"
            emissive="#fef08a"
            emissiveIntensity={1.1}
          />
        </mesh>
        <mesh position={[0, 0.46, -1.18]}>
          <boxGeometry args={[0.88, 0.12, 0.04]} />
          <meshStandardMaterial
            ref={brakeMatRef}
            color="#ef4444"
            emissive="#ef4444"
            emissiveIntensity={0.65}
          />
        </mesh>
        <mesh position={[0, 0.015, 2.05]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.0, 1.6]} />
          <meshBasicMaterial
            ref={groundBeamMatRef}
            color="#fef08a"
            transparent
            opacity={0.0}
            depthWrite={false}
          />
        </mesh>
      </group>
    );
  }

  // Taxi & Compact EV Sedan (sleek sculpted car silhouette)
  const isTaxi = spec.kind === "taxi";
  return (
    <group ref={groupRef}>
      {/* 4 Wheels with Tires */}
      {[
        [-0.47, r, 0.62],
        [0.47, r, 0.62],
        [-0.47, r, -0.62],
        [0.47, r, -0.62],
      ].map(([wx, wy, wz], i) => (
        <mesh
          key={`w-${i}`}
          ref={registerWheel(i)}
          position={[wx, wy, wz]}
          rotation={[0, 0, Math.PI / 2]}
          castShadow
        >
          <cylinderGeometry args={[r, r, 0.15, 14]} />
          <meshStandardMaterial color="#18181b" roughness={0.85} />
        </mesh>
      ))}

      {/* Lower Rocker & Bumpers */}
      <mesh position={[0, 0.25, 0]} castShadow>
        <boxGeometry args={[0.96, 0.14, 2.06]} />
        <meshStandardMaterial color="#1e293b" roughness={0.65} />
      </mesh>
      {/* Main Glossy Body */}
      <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.98, 0.3, 2.02]} />
        <meshPhysicalMaterial
          color={spec.bodyColor}
          roughness={0.28}
          metalness={0.35}
          clearcoat={0.85}
          clearcoatRoughness={0.14}
        />
      </mesh>
      {/* Glass Cabin */}
      <mesh position={[0, 0.7, -0.08]} castShadow>
        <boxGeometry args={[0.84, 0.28, 1.06]} />
        <meshStandardMaterial color="#0f172a" roughness={0.1} metalness={0.88} />
      </mesh>
      {/* Roof Panel */}
      <mesh position={[0, 0.85, -0.08]}>
        <boxGeometry args={[0.8, 0.05, 0.96]} />
        <meshStandardMaterial color={spec.bodyColor} roughness={0.3} metalness={0.3} />
      </mesh>

      {/* Taxi Side Band & Glowing Roof Sign */}
      {isTaxi && (
        <>
          <mesh position={[0, 0.47, 0]}>
            <boxGeometry args={[1.0, 0.08, 1.32]} />
            <meshStandardMaterial color="#0f172a" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.93, -0.04]}>
            <boxGeometry args={[0.38, 0.11, 0.2]} />
            <meshStandardMaterial
              color="#fef08a"
              emissive="#facc15"
              emissiveIntensity={1.4}
              roughness={0.2}
            />
          </mesh>
        </>
      )}

      {/* Front Headlight Bar */}
      <mesh position={[0, 0.42, 1.02]}>
        <boxGeometry args={[0.78, 0.08, 0.04]} />
        <meshStandardMaterial
          ref={headlightMatRef}
          color="#fef9c3"
          emissive="#fef08a"
          emissiveIntensity={1.15}
        />
      </mesh>

      {/* Rear Brake Light Strip */}
      <mesh position={[0, 0.44, -1.02]}>
        <boxGeometry args={[0.82, 0.09, 0.04]} />
        <meshStandardMaterial
          ref={brakeMatRef}
          color="#ef4444"
          emissive="#ef4444"
          emissiveIntensity={0.65}
        />
      </mesh>

      {/* Subtle Night Headlight Pool on Asphalt */}
      <mesh position={[0, 0.015, 1.85]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.92, 1.55]} />
        <meshBasicMaterial
          ref={groundBeamMatRef}
          color="#fef08a"
          transparent
          opacity={0.0}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

export function TrafficSystem({ timeOfDayRef }: TrafficSystemProps) {
  const poleRefs = useRef<Record<string, PoleRefs>>({});
  const vehicleRefs = useRef<Record<string, VehicleRefs>>({});

  const fleetState = useMemo<VehicleRuntime[]>(() => {
    return VEHICLE_FLEET.map((spec, idx) => {
      const g = edgeGeom(spec.startFrom, spec.startTo);
      const nextId = pickNextNode(spec.startFrom, spec.startTo, (idx * 0.37) % 1);
      const x = g.a.x + g.dx * spec.startS + g.rx * LANE_OFFSET;
      const z = g.a.z + g.dz * spec.startS + g.rz * LANE_OFFSET;
      return {
        fromId: spec.startFrom,
        toId: spec.startTo,
        nextId,
        s: spec.startS,
        speed: spec.maxSpeed * 0.75,
        braking: false,
        wheelRot: 0,
        inTurn: false,
        turnProgress: 0,
        turnLength: 3.5,
        p0x: x,
        p0z: z,
        p1x: x,
        p1z: z,
        p2x: x,
        p2z: z,
        x,
        z,
        yaw: Math.atan2(g.dx, g.dz),
      };
    });
  }, []);

  const ensurePoleRef = (key: string): PoleRefs => {
    if (!poleRefs.current[key]) {
      poleRefs.current[key] = {
        redFront: null,
        yellowFront: null,
        greenFront: null,
        redBack: null,
        yellowBack: null,
        greenBack: null,
        pedWalk: null,
        pedStop: null,
      };
    }
    return poleRefs.current[key];
  };

  useFrame((state, delta) => {
    const dt = Math.min(0.08, delta);
    const elapsed = state.clock.elapsedTime;

    // Determine night/dusk factor for vehicle headlights
    const hour = timeOfDayRef.current;
    const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(sunAngle);
    const nightStrength = THREE.MathUtils.clamp((0.2 - elev) / 0.45, 0, 1);

    // 1. Update all 16 traffic signal pole lenses (front + back + pedestrian indicator)
    for (let i = 0; i < SIGNAL_POLES.length; i++) {
      const pole = SIGNAL_POLES[i];
      const refs = poleRefs.current[pole.key];
      if (!refs) continue;
      const node = ROAD_NODES[pole.nodeId];
      const offset = node.signalPhaseOffset ?? 0;
      const sig = getSignalColor(elapsed, offset, pole.axis);

      const applyLens = (
        mat: THREE.MeshStandardMaterial | null,
        active: boolean,
        glowColor: THREE.Color,
      ) => {
        if (!mat) return;
        if (active) {
          mat.emissive.copy(glowColor);
          mat.emissiveIntensity = 2.35;
          mat.color.copy(glowColor);
        } else {
          mat.emissive.copy(_lightOff);
          mat.emissiveIntensity = 0.08;
          mat.color.copy(_lightOff);
        }
      };

      applyLens(refs.redFront, sig === "red", _redGlow);
      applyLens(refs.redBack, sig === "red", _redGlow);
      applyLens(refs.yellowFront, sig === "yellow", _yellowGlow);
      applyLens(refs.yellowBack, sig === "yellow", _yellowGlow);
      applyLens(refs.greenFront, sig === "green", _greenGlow);
      applyLens(refs.greenBack, sig === "green", _greenGlow);

      // Pedestrian signal faces across the axis controlled by the perpendicular phase
      const crossAxis: RoadAxis = pole.axis === "x" ? "z" : "x";
      const crossSig = getSignalColor(elapsed, offset, crossAxis);
      const walkOn = crossSig === "red" && sig === "green";
      applyLens(refs.pedWalk, walkOn, _greenGlow);
      applyLens(refs.pedStop, !walkOn, _redGlow);
    }

    // 2. Step all vehicles with red-light awareness, safe following distance, & C1 Bezier turns
    for (let i = 0; i < VEHICLE_FLEET.length; i++) {
      const spec = VEHICLE_FLEET[i];
      const rt = fleetState[i];
      const vRefs = vehicleRefs.current[spec.id];

      if (!rt.inTurn) {
        const g = edgeGeom(rt.fromId, rt.toId);
        let desiredSpeed = spec.maxSpeed;
        let stopTargetS = g.len + 10;

        // Check traffic light at destination intersection if signalized
        const toNode = ROAD_NODES[rt.toId];
        if (toNode.signalPhaseOffset !== undefined) {
          const sig = getSignalColor(elapsed, toNode.signalPhaseOffset, g.axis);
          const stopLineS = g.len - (STOP_BUFFER + spec.halfLen);
          // Stop if red or yellow and vehicle hasn't crossed stop line yet
          if (sig !== "green" && rt.s <= stopLineS + 0.35) {
            stopTargetS = Math.min(stopTargetS, stopLineS);
          }
        }

        // Car-following headway check on the same lane edge
        for (let j = 0; j < VEHICLE_FLEET.length; j++) {
          if (i === j) continue;
          const other = fleetState[j];
          const otherSpec = VEHICLE_FLEET[j];

          if (!other.inTurn && other.fromId === rt.fromId && other.toId === rt.toId) {
            if (other.s > rt.s) {
              const gapLimit = other.s - (spec.halfLen + otherSpec.halfLen + 1.25);
              stopTargetS = Math.min(stopTargetS, gapLimit);
            }
          } else if (other.inTurn && other.toId === rt.toId && other.fromId === rt.fromId) {
            // Vehicle ahead currently turning out of our edge
            const gapLimit = g.len - TURN_HALF_SPAN - (spec.halfLen + otherSpec.halfLen + 1.0);
            stopTargetS = Math.min(stopTargetS, gapLimit);
          } else if (!other.inTurn && other.fromId === rt.toId && other.toId === rt.nextId) {
            // Congestion check on next edge entry
            const minNextGap = spec.halfLen + otherSpec.halfLen + 1.4;
            if (other.s < minNextGap) {
              stopTargetS = Math.min(stopTargetS, g.len - (STOP_BUFFER + spec.halfLen));
            }
          }
        }

        const distToStop = stopTargetS - rt.s;
        if (distToStop <= 0.12) {
          desiredSpeed = 0;
        } else if (distToStop < 4.8) {
          desiredSpeed = Math.min(desiredSpeed, spec.maxSpeed * (distToStop / 4.8));
        }

        rt.braking = desiredSpeed < rt.speed - 0.35 || desiredSpeed < 0.35;
        const accelRate = desiredSpeed < rt.speed ? 7.5 : 3.8;
        rt.speed = THREE.MathUtils.damp(rt.speed, desiredSpeed, accelRate, dt);
        if (distToStop <= 0.05 && rt.speed < 0.15) {
          rt.speed = 0;
        }

        rt.s = Math.min(g.len - TURN_HALF_SPAN, rt.s + rt.speed * dt);
        rt.wheelRot += (rt.speed * dt) / spec.wheelRadius;

        rt.x = g.a.x + g.dx * rt.s + g.rx * LANE_OFFSET;
        rt.z = g.a.z + g.dz * rt.s + g.rz * LANE_OFFSET;
        const targetYaw = Math.atan2(g.dx, g.dz);
        rt.yaw += normalizeAngleDiff(targetYaw, rt.yaw) * Math.min(1, dt * 12);

        // Transition smoothly onto quadratic Bezier intersection arc
        if (rt.s >= g.len - TURN_HALF_SPAN - 0.02) {
          const gNext = edgeGeom(rt.toId, rt.nextId);
          const center = ROAD_NODES[rt.toId];

          const p0x = center.x - g.dx * TURN_HALF_SPAN + g.rx * LANE_OFFSET;
          const p0z = center.z - g.dz * TURN_HALF_SPAN + g.rz * LANE_OFFSET;
          const p2x = center.x + gNext.dx * TURN_HALF_SPAN + gNext.rx * LANE_OFFSET;
          const p2z = center.z + gNext.dz * TURN_HALF_SPAN + gNext.rz * LANE_OFFSET;

          // Tangent intersection point P1 satisfies C1 continuity for straight, left, and right turns
          const dot = g.dx * gNext.dx + g.dz * gNext.dz;
          let p1x = center.x + g.rx * LANE_OFFSET;
          let p1z = center.z + g.rz * LANE_OFFSET;
          if (dot < 0.5) {
            // Left or right 90° turn: intersect incoming line (through P0 along g) with outgoing line (through P2 along gNext)
            const aLineX = g.axis === "z" ? p0x : p2x;
            const aLineZ = g.axis === "z" ? p2z : p0z;
            p1x = aLineX;
            p1z = aLineZ;
          }

          const d01 = Math.hypot(p1x - p0x, p1z - p0z);
          const d12 = Math.hypot(p2x - p1x, p2z - p1z);
          rt.inTurn = true;
          rt.turnProgress = 0;
          rt.turnLength = Math.max(2.2, (d01 + d12) * 0.88);
          rt.p0x = p0x;
          rt.p0z = p0z;
          rt.p1x = p1x;
          rt.p1z = p1z;
          rt.p2x = p2x;
          rt.p2z = p2z;
        }
      } else {
        // Turning through intersection smoothly
        const turnTargetSpeed = Math.min(spec.maxSpeed, 4.8);
        rt.braking = false;
        rt.speed = THREE.MathUtils.damp(rt.speed, turnTargetSpeed, 4.5, dt);
        rt.turnProgress += (rt.speed * dt) / rt.turnLength;
        rt.wheelRot += (rt.speed * dt) / spec.wheelRadius;

        if (rt.turnProgress >= 1) {
          const newFrom = rt.toId;
          const newTo = rt.nextId;
          const newNext = pickNextNode(newFrom, newTo, ((i + 1) * 0.23) % 1);
          const gNew = edgeGeom(newFrom, newTo);

          rt.fromId = newFrom;
          rt.toId = newTo;
          rt.nextId = newNext;
          rt.inTurn = false;
          rt.s = TURN_HALF_SPAN;
          rt.x = gNew.a.x + gNew.dx * rt.s + gNew.rx * LANE_OFFSET;
          rt.z = gNew.a.z + gNew.dz * rt.s + gNew.rz * LANE_OFFSET;
          const targetYaw = Math.atan2(gNew.dx, gNew.dz);
          rt.yaw += normalizeAngleDiff(targetYaw, rt.yaw) * Math.min(1, dt * 14);
        } else {
          const u = rt.turnProgress;
          const inv = 1 - u;
          rt.x = inv * inv * rt.p0x + 2 * inv * u * rt.p1x + u * u * rt.p2x;
          rt.z = inv * inv * rt.p0z + 2 * inv * u * rt.p1z + u * u * rt.p2z;

          const tx = 2 * inv * (rt.p1x - rt.p0x) + 2 * u * (rt.p2x - rt.p1x);
          const tz = 2 * inv * (rt.p1z - rt.p0z) + 2 * u * (rt.p2z - rt.p1z);
          if (Math.hypot(tx, tz) > 0.001) {
            const tangentYaw = Math.atan2(tx, tz);
            rt.yaw += normalizeAngleDiff(tangentYaw, rt.yaw) * Math.min(1, dt * 15);
          }
        }
      }

      if (vRefs?.group) {
        vRefs.group.position.set(rt.x, ROAD_TOP_Y, rt.z);
        vRefs.group.rotation.y = rt.yaw;

        for (let w = 0; w < vRefs.wheels.length; w++) {
          const wheel = vRefs.wheels[w];
          if (wheel) wheel.rotation.x = rt.wheelRot;
        }
        if (vRefs.brakeMat) {
          vRefs.brakeMat.emissiveIntensity = rt.braking ? 2.6 : 0.65;
        }
        if (vRefs.headlightMat) {
          vRefs.headlightMat.emissiveIntensity = 1.0 + nightStrength * 1.65;
        }
        if (vRefs.groundBeamMat) {
          vRefs.groundBeamMat.opacity = 0.03 + nightStrength * 0.22;
        }
      }
    }
  });

  return (
    <group>
      {/* 16 Cantilevered Traffic Signal Poles across 8 City Intersections */}
      {SIGNAL_POLES.map((pole) => {
        const refs = ensurePoleRef(pole.key);
        return (
          <group
            key={pole.key}
            position={[pole.x, 0.02, pole.z]}
            rotation={[0, pole.rotY, 0]}
          >
            {/* Cast-iron pedestal base */}
            <mesh position={[0, 0.2, 0]} castShadow>
              <cylinderGeometry args={[0.16, 0.22, 0.4, 8]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.65} />
            </mesh>
            {/* Vertical dark steel mast */}
            <mesh position={[0, 1.98, 0]} castShadow>
              <cylinderGeometry args={[0.075, 0.095, 3.65, 8]} />
              <meshStandardMaterial color="#0f172a" roughness={0.42} metalness={0.75} />
            </mesh>
            {/* Horizontal cantilever boom arm extending over traffic lane */}
            <mesh
              position={[0, 3.72, 1.08]}
              rotation={[Math.PI / 2, 0, 0]}
              castShadow
            >
              <cylinderGeometry args={[0.055, 0.07, 2.25, 8]} />
              <meshStandardMaterial color="#0f172a" roughness={0.42} metalness={0.75} />
            </mesh>
            {/* Elbow cap joint */}
            <mesh position={[0, 3.74, 0]}>
              <sphereGeometry args={[0.1, 8, 8]} />
              <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
            </mesh>

            {/* Pedestrian crossing signal box at eye level */}
            <group position={[0, 1.5, 0.14]}>
              <mesh castShadow>
                <boxGeometry args={[0.24, 0.34, 0.14]} />
                <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.5} />
              </mesh>
              <mesh position={[-0.05, 0, 0.075]}>
                <boxGeometry args={[0.08, 0.12, 0.02]} />
                <meshStandardMaterial
                  ref={(el) => {
                    refs.pedWalk = el;
                  }}
                  color="#10b981"
                  emissive="#10b981"
                  emissiveIntensity={0.08}
                />
              </mesh>
              <mesh position={[0.05, 0, 0.075]}>
                <boxGeometry args={[0.08, 0.12, 0.02]} />
                <meshStandardMaterial
                  ref={(el) => {
                    refs.pedStop = el;
                  }}
                  color="#ef4444"
                  emissive="#ef4444"
                  emissiveIntensity={2.0}
                />
              </mesh>
            </group>

            {/* Double-sided 3-Lens Traffic Signal Head over the Lane (faces oncoming road axis) */}
            <group position={[0, 3.45, 2.02]} rotation={[0, Math.PI / 2, 0]}>
              {/* Dark anodized signal housing */}
              <mesh castShadow>
                <boxGeometry args={[0.38, 0.94, 0.32]} />
                <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.65} />
              </mesh>
              {/* Top weather cap */}
              <mesh position={[0, 0.49, 0]}>
                <boxGeometry args={[0.42, 0.05, 0.38]} />
                <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.6} />
              </mesh>

              {/* +Z facing lenses (Red / Yellow / Green) */}
              <mesh position={[0, 0.27, 0.165]}>
                <sphereGeometry args={[0.095, 10, 10]} />
                <meshStandardMaterial
                  ref={(el) => {
                    refs.redFront = el;
                  }}
                  color="#ef4444"
                  emissive="#ef4444"
                  emissiveIntensity={0.1}
                  roughness={0.2}
                />
              </mesh>
              <mesh position={[0, 0, 0.165]}>
                <sphereGeometry args={[0.095, 10, 10]} />
                <meshStandardMaterial
                  ref={(el) => {
                    refs.yellowFront = el;
                  }}
                  color="#f59e0b"
                  emissive="#f59e0b"
                  emissiveIntensity={0.1}
                  roughness={0.2}
                />
              </mesh>
              <mesh position={[0, -0.27, 0.165]}>
                <sphereGeometry args={[0.095, 10, 10]} />
                <meshStandardMaterial
                  ref={(el) => {
                    refs.greenFront = el;
                  }}
                  color="#10b981"
                  emissive="#10b981"
                  emissiveIntensity={2.2}
                  roughness={0.2}
                />
              </mesh>

              {/* -Z facing lenses (for opposite viewing direction & opposite traffic) */}
              <mesh position={[0, 0.27, -0.165]}>
                <sphereGeometry args={[0.095, 10, 10]} />
                <meshStandardMaterial
                  ref={(el) => {
                    refs.redBack = el;
                  }}
                  color="#ef4444"
                  emissive="#ef4444"
                  emissiveIntensity={0.1}
                  roughness={0.2}
                />
              </mesh>
              <mesh position={[0, 0, -0.165]}>
                <sphereGeometry args={[0.095, 10, 10]} />
                <meshStandardMaterial
                  ref={(el) => {
                    refs.yellowBack = el;
                  }}
                  color="#f59e0b"
                  emissive="#f59e0b"
                  emissiveIntensity={0.1}
                  roughness={0.2}
                />
              </mesh>
              <mesh position={[0, -0.27, -0.165]}>
                <sphereGeometry args={[0.095, 10, 10]} />
                <meshStandardMaterial
                  ref={(el) => {
                    refs.greenBack = el;
                  }}
                  color="#10b981"
                  emissive="#10b981"
                  emissiveIntensity={2.2}
                  roughness={0.2}
                />
              </mesh>
            </group>
          </group>
        );
      })}

      {/* Live Multi-Type City Vehicle Fleet */}
      {VEHICLE_FLEET.map((spec) => (
        <VehicleModel
          key={spec.id}
          spec={spec}
          onRegisterRefs={(refs) => {
            vehicleRefs.current[spec.id] = refs;
          }}
        />
      ))}
    </group>
  );
}
