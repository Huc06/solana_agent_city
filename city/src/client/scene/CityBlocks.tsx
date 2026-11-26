import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { KIOSK_LOTS, ROAD_ELEVATION, getTerrainHeight } from "../../shared/cityLayout";
import {
  createHelipadTexture,
  createNeonSignTexture,
  createStreetballCourtTexture,
} from "./textures";

interface CityBlocksProps {
  timeOfDayRef: React.MutableRefObject<number>;
}

const PAD_TOP_Y = 0.12;

function CityBlockPad({
  x,
  z,
  w,
  d,
  surfaceColor = "#94a3b8",
  curbColor = "#cbd5e1",
}: {
  x: number;
  z: number;
  w: number;
  d: number;
  surfaceColor?: string;
  curbColor?: string;
}) {
  return (
    <group position={[x, 0, z]}>
      {/* Outer sidewalk curb */}
      <mesh position={[0, 0.055, 0]} receiveShadow>
        <boxGeometry args={[w, 0.11, d]} />
        <meshStandardMaterial color={curbColor} roughness={0.84} />
      </mesh>
      {/* Inner courtyard / lot deck */}
      <mesh position={[0, 0.112, 0]} receiveShadow>
        <boxGeometry args={[w - 0.55, 0.02, d - 0.55]} />
        <meshStandardMaterial color={surfaceColor} roughness={0.86} />
      </mesh>
    </group>
  );
}

const PALM_FROND_ANGLES = [0, 1.05, 2.1, 3.15, 4.2, 5.25];

function PalmTree({
  x,
  y = 0,
  z,
  scale = 1,
  leanX = 0.08,
  leanZ = 0.04,
}: {
  x: number;
  y?: number;
  z: number;
  scale?: number;
  leanX?: number;
  leanZ?: number;
}) {
  return (
    <group position={[x, y, z]} scale={[scale, scale, scale]}>
      {/* Ground planter ring */}
      <mesh position={[0, 0.08, 0]} receiveShadow>
        <cylinderGeometry args={[0.38, 0.44, 0.16, 8]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.85} />
      </mesh>
      {/* Segmented gently curved palm trunk */}
      {[0, 1, 2, 3].map((seg) => (
        <mesh
          key={`trunk-${seg}`}
          position={[seg * leanX * 0.42, 0.65 + seg * 0.92, seg * leanZ * 0.42]}
          rotation={[leanZ * 0.45, 0, -leanX * 0.45]}
          castShadow
        >
          <cylinderGeometry args={[0.13 - seg * 0.015, 0.17 - seg * 0.015, 1.02, 7]} />
          <meshStandardMaterial color="#785a42" roughness={0.92} />
        </mesh>
      ))}
      {/* Tropical frond crown */}
      <group position={[3 * leanX * 0.42, 3.9, 3 * leanZ * 0.42]}>
        <mesh castShadow>
          <sphereGeometry args={[0.22, 8, 8]} />
          <meshStandardMaterial color="#4d7c0f" roughness={0.8} />
        </mesh>
        {PALM_FROND_ANGLES.map((ang, i) => (
          <group key={`frond-${i}`} rotation={[0, ang, 0]}>
            <mesh position={[0.72, 0.06, 0]} rotation={[0, 0, -0.32]} castShadow>
              <boxGeometry args={[1.45, 0.05, 0.34]} />
              <meshStandardMaterial color={i % 2 === 0 ? "#4d7c0f" : "#65a30d"} roughness={0.78} />
            </mesh>
            <mesh position={[1.38, -0.25, 0]} rotation={[0, 0, -0.78]} castShadow>
              <boxGeometry args={[0.75, 0.04, 0.24]} />
              <meshStandardMaterial color="#65a30d" roughness={0.82} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

function StaticVehicleProp({
  x,
  y,
  z,
  rotY = 0,
  color,
  roofColor,
  kind = "car",
  redLightRef,
  blueLightRef,
}: {
  x: number;
  y: number;
  z: number;
  rotY?: number;
  color: string;
  roofColor?: string;
  kind?: "car" | "police" | "ambulance" | "firetruck";
  redLightRef?: React.Ref<THREE.MeshStandardMaterial>;
  blueLightRef?: React.Ref<THREE.MeshStandardMaterial>;
}) {
  const isLarge = kind === "ambulance" || kind === "firetruck";
  const bodyLen = isLarge ? 2.55 : 1.95;
  const bodyW = isLarge ? 1.05 : 0.92;

  return (
    <group position={[x, y, z]} rotation={[0, rotY, 0]}>
      {/* 4 Tires */}
      {[
        [-bodyW * 0.46, 0.19, bodyLen * 0.32],
        [bodyW * 0.46, 0.19, bodyLen * 0.32],
        [-bodyW * 0.46, 0.19, -bodyLen * 0.32],
        [bodyW * 0.46, 0.19, -bodyLen * 0.32],
      ].map(([wx, wy, wz], i) => (
        <mesh key={i} position={[wx, wy, wz]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.19, 0.19, 0.14, 10]} />
          <meshStandardMaterial color="#18181b" roughness={0.85} />
        </mesh>
      ))}
      {/* Main lower hull */}
      <mesh position={[0, isLarge ? 0.56 : 0.4, 0]} castShadow receiveShadow>
        <boxGeometry args={[bodyW, isLarge ? 0.62 : 0.3, bodyLen]} />
        <meshStandardMaterial color={color} roughness={0.34} metalness={0.28} />
      </mesh>
      {/* Cabin / Roof */}
      {kind === "firetruck" ? (
        <>
          <mesh position={[0, 0.92, 0.62]} castShadow>
            <boxGeometry args={[1.0, 0.46, 0.92]} />
            <meshStandardMaterial color="#dc2626" roughness={0.32} />
          </mesh>
          {/* Silver extension ladder on top */}
          <mesh position={[0, 0.96, -0.35]} rotation={[0.08, 0, 0]} castShadow>
            <boxGeometry args={[0.42, 0.1, 2.05]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.82} roughness={0.25} />
          </mesh>
        </>
      ) : kind === "ambulance" ? (
        <>
          <mesh position={[0, 0.94, -0.25]} castShadow>
            <boxGeometry args={[1.04, 0.52, 1.55]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.72, -0.25]}>
            <boxGeometry args={[1.06, 0.12, 1.56]} />
            <meshStandardMaterial color="#ef4444" roughness={0.4} />
          </mesh>
        </>
      ) : (
        <>
          <mesh position={[0, 0.66, -0.06]} castShadow>
            <boxGeometry args={[0.8, 0.26, 1.02]} />
            <meshStandardMaterial color="#0f172a" roughness={0.14} metalness={0.85} />
          </mesh>
          <mesh position={[0, 0.8, -0.06]}>
            <boxGeometry args={[0.76, 0.05, 0.92]} />
            <meshStandardMaterial color={roofColor ?? color} roughness={0.35} />
          </mesh>
        </>
      )}

      {/* Police / Emergency Lightbar */}
      {kind === "police" && (
        <group position={[0, 0.86, -0.02]}>
          <mesh position={[-0.16, 0, 0]}>
            <boxGeometry args={[0.24, 0.09, 0.16]} />
            <meshStandardMaterial
              ref={redLightRef}
              color="#ef4444"
              emissive="#ef4444"
              emissiveIntensity={1.6}
            />
          </mesh>
          <mesh position={[0.16, 0, 0]}>
            <boxGeometry args={[0.24, 0.09, 0.16]} />
            <meshStandardMaterial
              ref={blueLightRef}
              color="#3b82f6"
              emissive="#3b82f6"
              emissiveIntensity={1.6}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

export function CityBlocks({ timeOfDayRef }: CityBlocksProps) {
  const policeRotorRef = useRef<THREE.Group>(null);
  const policeRedRef = useRef<THREE.MeshStandardMaterial>(null);
  const policeBlueRef = useRef<THREE.MeshStandardMaterial>(null);
  const burgerSignRef = useRef<THREE.Group>(null);
  const craneJibRef = useRef<THREE.Group>(null);
  const ferrisWheelRef = useRef<THREE.Group>(null);
  const gondolaRefs = useRef<(THREE.Group | null)[]>([]);
  const clubNeonRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const nightSignRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);

  const textures = useMemo(() => {
    return {
      policeSign: createNeonSignTexture("POLICE", "PRECINCT · HELIPAD", "#0f172a", "#38bdf8"),
      hospitalSign: createNeonSignTexture("CITY HOSPITAL", "CENTRAL MEDICAL", "#f8fafc", "#ef4444"),
      customsSign: createNeonSignTexture("CUSTOMS & FUEL", "24/7 FUEL & SPRAY", "#18181b", "#f97316"),
      clubSign: createNeonSignTexture("SOL LOUNGE", "VIP LOUNGE · NIGHTLIFE", "#1e1b4b", "#f472b6"),
      burgerSign: createNeonSignTexture("BURGER STAND", "DRIVE-THRU OPEN", "#7f1d1d", "#facc15"),
      cafeSign: createNeonSignTexture("BEAN CAFE", "ESPRESSO & BOUTIQUE", "#292524", "#14f195"),
      motelSign: createNeonSignTexture("SUNSET MOTEL", "POOL · VACANCY", "#164e63", "#22d3ee"),
      financeSign: createNeonSignTexture("FINANCE TOWER", "FINANCIAL PLAZA", "#0f172a", "#f59e0b"),
      pierSign: createNeonSignTexture("SOLANA PIER", "ARCADE · FERRIS", "#1e1b4b", "#38bdf8"),
      hillS: createNeonSignTexture("S", "", "#0f172a", "#14f195"),
      hillO: createNeonSignTexture("O", "", "#0f172a", "#9945ff"),
      hillL: createNeonSignTexture("L", "", "#0f172a", "#14f195"),
      hillA: createNeonSignTexture("A", "", "#0f172a", "#9945ff"),
      hillN: createNeonSignTexture("N", "", "#0f172a", "#14f195"),
      helipadBlue: createHelipadTexture("#38bdf8"),
      helipadRed: createHelipadTexture("#ef4444"),
      courtTex: createStreetballCourtTexture(),
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(textures).forEach((t) => t.dispose());
    };
  }, [textures]);

  // Sample southern coastline ground heights so the boardwalk pier never clips terrain
  const pierDeckY = useMemo(() => {
    let maxGround = 0;
    for (let z = 49; z <= 82; z += 1.5) {
      maxGround = Math.max(maxGround, getTerrainHeight(0, z));
    }
    return Math.max(1.45, maxGround + 0.35);
  }, []);

  const hillLetters = useMemo(() => {
    const word: { char: string; tex: THREE.CanvasTexture }[] = [
      { char: "S", tex: textures.hillS },
      { char: "O", tex: textures.hillO },
      { char: "L", tex: textures.hillL },
      { char: "A", tex: textures.hillA },
      { char: "N", tex: textures.hillN },
      { char: "A", tex: textures.hillA },
    ];
    return word.map((item, idx) => {
      const lx = (idx - (word.length - 1) / 2) * 3.4;
      const lz = -62;
      const gy = getTerrainHeight(lx, lz);
      return { char: item.char, tex: item.tex, x: lx, y: gy, z: lz };
    });
  }, [textures]);

  const gondolas = useMemo(() => {
    const count = 12;
    const radius = 5.4;
    const colors = ["#fb7185", "#38bdf8", "#14f195", "#facc15", "#a78bfa", "#f97316"];
    return Array.from({ length: count }, (_, i) => {
      const ang = (i / count) * Math.PI * 2;
      return {
        y: Math.sin(ang) * radius,
        z: Math.cos(ang) * radius,
        color: colors[i % colors.length],
      };
    });
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(0.1, delta);
    const t = state.clock.elapsedTime;

    const hour = timeOfDayRef.current;
    const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(sunAngle);
    const nightBoost = THREE.MathUtils.clamp((0.25 - elev) / 0.5, 0, 1);

    // 1. POLICE Helicopter slow idle spin + Police Cruiser red/blue flash
    if (policeRotorRef.current) {
      policeRotorRef.current.rotation.y += dt * 4.5;
    }
    if (policeRedRef.current && policeBlueRef.current) {
      const phase = Math.floor(t * 4.5) % 2 === 0;
      policeRedRef.current.emissiveIntensity = phase ? 2.4 : 0.25;
      policeBlueRef.current.emissiveIntensity = phase ? 0.25 : 2.4;
    }

    // 2. Burger Stand rooftop giant 3D burger spin
    if (burgerSignRef.current) {
      burgerSignRef.current.rotation.y += dt * 0.9;
    }

    // 3. Construction Tower Crane slow realistic slewing oscillation
    if (craneJibRef.current) {
      craneJibRef.current.rotation.y = Math.sin(t * 0.24) * 0.85 - 0.35;
    }

    // 4. Del Perro Pier Ferris Wheel smooth rotation + upright gondolas
    if (ferrisWheelRef.current) {
      ferrisWheelRef.current.rotation.x += dt * 0.28;
      const wheelRot = ferrisWheelRef.current.rotation.x;
      for (let i = 0; i < gondolaRefs.current.length; i++) {
        const g = gondolaRefs.current[i];
        if (g) g.rotation.x = -wheelRot;
      }
    }

    // 5. Nightclub neon shimmer & night boost for landmark signs
    for (let i = 0; i < clubNeonRefs.current.length; i++) {
      const m = clubNeonRefs.current[i];
      if (!m) continue;
      m.emissiveIntensity = 0.85 + nightBoost * 0.9 + 0.35 * Math.sin(t * 3.8 + i * 1.4);
    }
    for (let i = 0; i < nightSignRefs.current.length; i++) {
      const m = nightSignRefs.current[i];
      if (!m) continue;
      m.emissiveIntensity = 0.45 + nightBoost * 0.95;
    }
  });

  return (
    <group>
      {/* ===================================================================
          1. NORTH-WEST STRIP (-7.5, -40.5): POLICE PRECINCT & HELIPAD
         =================================================================== */}
      <group position={[-7.5, 0, -40.5]}>
        <CityBlockPad x={0} z={0} w={8.2} d={13.4} surfaceColor="#64748b" />
        {/* Main Precinct Building */}
        <mesh position={[0, PAD_TOP_Y + 2.4, -2.0]} castShadow receiveShadow>
          <boxGeometry args={[6.4, 4.8, 6.2]} />
          <meshStandardMaterial color="#334155" roughness={0.72} metalness={0.2} />
        </mesh>
        {/* Front glass lobby & awning */}
        <mesh position={[0, PAD_TOP_Y + 1.0, 1.35]} castShadow>
          <boxGeometry args={[4.6, 2.0, 0.7]} />
          <meshStandardMaterial color="#0284c7" roughness={0.18} metalness={0.6} />
        </mesh>
        {/* Illuminated POLICE Signboard */}
        <mesh position={[0, PAD_TOP_Y + 3.9, 1.15]}>
          <planeGeometry args={[4.4, 1.2]} />
          <meshStandardMaterial
            ref={(el) => {
              nightSignRefs.current[0] = el;
            }}
            map={textures.policeSign}
            emissive="#ffffff"
            emissiveMap={textures.policeSign}
            emissiveIntensity={0.65}
          />
        </mesh>
        {/* Rooftop Helipad Deck & Police Chopper */}
        <mesh position={[0, PAD_TOP_Y + 4.83, -2.0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[4.8, 4.8]} />
          <meshStandardMaterial map={textures.helipadBlue} roughness={0.75} />
        </mesh>
        <group position={[0, PAD_TOP_Y + 4.86, -2.0]} rotation={[0, 0.45, 0]}>
          {/* Landing skids */}
          <mesh position={[-0.45, 0.12, 0]}>
            <boxGeometry args={[0.08, 0.08, 2.0]} />
            <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.3} />
          </mesh>
          <mesh position={[0.45, 0.12, 0]}>
            <boxGeometry args={[0.08, 0.08, 2.0]} />
            <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.3} />
          </mesh>
          {/* Chopper Fuselage & Tail Boom */}
          <mesh position={[0, 0.55, 0.25]} castShadow>
            <boxGeometry args={[0.92, 0.68, 1.65]} />
            <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.4} />
          </mesh>
          <mesh position={[0, 0.62, 0.92]}>
            <boxGeometry args={[0.78, 0.42, 0.55]} />
            <meshStandardMaterial color="#38bdf8" roughness={0.12} metalness={0.7} />
          </mesh>
          <mesh position={[0, 0.58, -1.25]} castShadow>
            <boxGeometry args={[0.22, 0.24, 1.65]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.4} />
          </mesh>
          {/* Main Spinning Rotor */}
          <group ref={policeRotorRef} position={[0, 1.0, 0.15]}>
            <mesh>
              <cylinderGeometry args={[0.1, 0.1, 0.18, 8]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0.06, 0]}>
              <boxGeometry args={[3.4, 0.04, 0.16]} />
              <meshStandardMaterial color="#1e293b" roughness={0.4} />
            </mesh>
            <mesh position={[0, 0.06, 0]}>
              <boxGeometry args={[0.16, 0.04, 3.4]} />
              <meshStandardMaterial color="#1e293b" roughness={0.4} />
            </mesh>
          </group>
        </group>
        {/* Parked POLICE Patrol Cruiser in Front Bay */}
        <StaticVehicleProp
          x={-1.8}
          y={PAD_TOP_Y}
          z={3.8}
          rotY={0.22}
          color="#0f172a"
          roofColor="#f8fafc"
          kind="police"
          redLightRef={policeRedRef}
          blueLightRef={policeBlueRef}
        />
        <StaticVehicleProp
          x={1.6}
          y={PAD_TOP_Y}
          z={4.1}
          rotY={-0.12}
          color="#0f172a"
          roofColor="#f8fafc"
          kind="police"
        />
      </group>

      {/* ===================================================================
          2. NORTH-EAST STRIP (7.5, -40.5): CITY HOSPITAL, CENTRAL MEDICAL
         =================================================================== */}
      <group position={[7.5, 0, -40.5]}>
        <CityBlockPad x={0} z={0} w={8.2} d={13.4} surfaceColor="#cbd5e1" />
        {/* Hospital Main Tower */}
        <mesh position={[0, PAD_TOP_Y + 2.8, -1.7]} castShadow receiveShadow>
          <boxGeometry args={[6.5, 5.6, 6.4]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.55} />
        </mesh>
        {/* Accent Red Emergency Trim Band */}
        <mesh position={[0, PAD_TOP_Y + 5.3, -1.7]}>
          <boxGeometry args={[6.62, 0.42, 6.52]} />
          <meshStandardMaterial color="#dc2626" roughness={0.4} />
        </mesh>
        {/* Glowing 3D Red Cross on Front Facade */}
        <group position={[0, PAD_TOP_Y + 3.6, 1.54]}>
          <mesh>
            <boxGeometry args={[1.35, 0.42, 0.14]} />
            <meshStandardMaterial
              color="#ef4444"
              emissive="#ef4444"
              emissiveIntensity={1.15}
            />
          </mesh>
          <mesh>
            <boxGeometry args={[0.42, 1.35, 0.14]} />
            <meshStandardMaterial
              color="#ef4444"
              emissive="#ef4444"
              emissiveIntensity={1.15}
            />
          </mesh>
        </group>
        {/* City Hospital Signboard */}
        <mesh position={[0, PAD_TOP_Y + 1.9, 1.54]}>
          <planeGeometry args={[4.4, 1.1]} />
          <meshStandardMaterial
            ref={(el) => {
              nightSignRefs.current[1] = el;
            }}
            map={textures.hospitalSign}
            emissive="#ffffff"
            emissiveMap={textures.hospitalSign}
            emissiveIntensity={0.55}
          />
        </mesh>
        {/* ER Ambulance Canopy */}
        <mesh position={[0, PAD_TOP_Y + 1.85, 3.05]} castShadow>
          <boxGeometry args={[5.4, 0.22, 3.1]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
        </mesh>
        {[-2.3, 2.3].map((px, i) => (
          <mesh key={`hosp-col-${i}`} position={[px, PAD_TOP_Y + 0.9, 4.35]}>
            <cylinderGeometry args={[0.12, 0.12, 1.8, 8]} />
            <meshStandardMaterial color="#64748b" metalness={0.5} />
          </mesh>
        ))}
        {/* Rooftop MedEvac Helipad */}
        <mesh position={[0, PAD_TOP_Y + 5.62, -1.7]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[4.6, 4.6]} />
          <meshStandardMaterial map={textures.helipadRed} roughness={0.75} />
        </mesh>
        {/* Parked Ambulance */}
        <StaticVehicleProp
          x={-0.8}
          y={PAD_TOP_Y}
          z={3.4}
          rotY={0.18}
          color="#f8fafc"
          kind="ambulance"
        />
      </group>

      {/* ===================================================================
          3. SOUTH-WEST STRIP (-7.5, 40.5): CUSTOMS & FUEL, 24/7 STATION
         =================================================================== */}
      <group position={[-7.5, 0, 40.5]}>
        <CityBlockPad x={0} z={0} w={8.2} d={13.4} surfaceColor="#475569" />
        {/* Service Garage Building */}
        <mesh position={[0, PAD_TOP_Y + 1.9, 2.8]} castShadow receiveShadow>
          <boxGeometry args={[6.8, 3.8, 5.2]} />
          <meshStandardMaterial color="#334155" roughness={0.72} />
        </mesh>
        {/* Open Garage Roller Bays */}
        {[-1.7, 1.7].map((bx, i) => (
          <mesh key={`bay-${i}`} position={[bx, PAD_TOP_Y + 1.15, 0.18]}>
            <boxGeometry args={[2.3, 2.3, 0.14]} />
            <meshStandardMaterial color="#0f172a" roughness={0.85} />
          </mesh>
        ))}
        {/* Customs & Fuel Sign */}
        <mesh position={[0, PAD_TOP_Y + 3.15, 0.15]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[4.8, 1.1]} />
          <meshStandardMaterial
            ref={(el) => {
              nightSignRefs.current[2] = el;
            }}
            map={textures.customsSign}
            emissive="#ffffff"
            emissiveMap={textures.customsSign}
            emissiveIntensity={0.65}
          />
        </mesh>
        {/* Gas Station Forecourt Canopy */}
        <mesh position={[0, PAD_TOP_Y + 2.75, -3.2]} castShadow>
          <boxGeometry args={[6.4, 0.34, 4.4]} />
          <meshStandardMaterial color="#f97316" roughness={0.4} />
        </mesh>
        <mesh position={[0, PAD_TOP_Y + 2.94, -3.2]}>
          <boxGeometry args={[6.46, 0.12, 4.46]} />
          <meshStandardMaterial color="#facc15" emissive="#facc15" emissiveIntensity={0.45} />
        </mesh>
        {[-2.2, 2.2].map((cx, i) => (
          <mesh key={`fuel-col-${i}`} position={[cx, PAD_TOP_Y + 1.35, -3.2]} castShadow>
            <boxGeometry args={[0.32, 2.7, 0.32]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.4} roughness={0.5} />
          </mesh>
        ))}
        {/* 3 Fuel Pumps */}
        {[-1.3, 0, 1.3].map((fx, i) => (
          <mesh key={`pump-${i}`} position={[fx, PAD_TOP_Y + 0.65, -3.2]} castShadow>
            <boxGeometry args={[0.42, 1.3, 0.38]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
          </mesh>
        ))}
        {/* Sports Car Getting Tuned */}
        <StaticVehicleProp
          x={-1.6}
          y={PAD_TOP_Y}
          z={-1.1}
          rotY={0.28}
          color="#14f195"
        />
      </group>

      {/* ===================================================================
          4. SOUTH-EAST STRIP (7.5, 40.5): SOL LOUNGE NIGHTLIFE & CASINO
         =================================================================== */}
      <group position={[7.5, 0, 40.5]}>
        <CityBlockPad x={0} z={0} w={8.2} d={13.4} surfaceColor="#1e293b" />
        {/* Art-Deco Stepped Club Building */}
        <mesh position={[0, PAD_TOP_Y + 2.3, 1.4]} castShadow receiveShadow>
          <boxGeometry args={[6.6, 4.6, 7.6]} />
          <meshStandardMaterial color="#1e1b4b" roughness={0.45} metalness={0.35} />
        </mesh>
        <mesh position={[0, PAD_TOP_Y + 5.1, 2.1]} castShadow>
          <boxGeometry args={[4.4, 1.2, 4.4]} />
          <meshStandardMaterial color="#312e81" roughness={0.38} metalness={0.4} />
        </mesh>
        {/* Glowing Neon Vertical Light Fins */}
        {[-2.8, -1.4, 1.4, 2.8].map((nx, i) => (
          <mesh key={`club-fin-${i}`} position={[nx, PAD_TOP_Y + 2.35, -2.44]}>
            <boxGeometry args={[0.14, 4.2, 0.14]} />
            <meshStandardMaterial
              ref={(el) => {
                clubNeonRefs.current[i] = el;
              }}
              color={i % 2 === 0 ? "#f472b6" : "#22d3ee"}
              emissive={i % 2 === 0 ? "#f472b6" : "#22d3ee"}
              emissiveIntensity={1.25}
            />
          </mesh>
        ))}
        {/* SOL LOUNGE Marquee Sign */}
        <mesh position={[0, PAD_TOP_Y + 3.45, -2.45]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[4.6, 1.25]} />
          <meshStandardMaterial
            ref={(el) => {
              nightSignRefs.current[3] = el;
            }}
            map={textures.clubSign}
            emissive="#ffffff"
            emissiveMap={textures.clubSign}
            emissiveIntensity={0.8}
          />
        </mesh>
        {/* VIP Red Carpet Entryway */}
        <mesh position={[0, PAD_TOP_Y + 0.02, -4.1]} receiveShadow>
          <boxGeometry args={[1.6, 0.04, 3.6]} />
          <meshStandardMaterial color="#be123c" roughness={0.85} />
        </mesh>
        {/* Gold VIP Stanchions */}
        {[-0.9, 0.9].map((sx) =>
          [-3.1, -4.4, -5.7].map((sz, j) => (
            <mesh key={`stanchion-${sx}-${j}`} position={[sx, PAD_TOP_Y + 0.38, sz]}>
              <cylinderGeometry args={[0.04, 0.08, 0.76, 8]} />
              <meshStandardMaterial color="#facc15" metalness={0.85} roughness={0.22} />
            </mesh>
          )),
        )}
        {/* Rooftop VIP Terrace Lounge */}
        <mesh position={[0, PAD_TOP_Y + 4.65, -0.6]}>
          <boxGeometry args={[4.8, 0.25, 2.2]} />
          <meshStandardMaterial color="#9945ff" emissive="#9945ff" emissiveIntensity={0.55} />
        </mesh>
        <StaticVehicleProp x={2.1} y={PAD_TOP_Y} z={-4.6} rotY={-0.35} color="#fb7185" />
      </group>

      {/* ===================================================================
          5. WEST-NORTH INNER (-23.4, -7.7): BURGER STAND CLASSIC DINER
         =================================================================== */}
      <group position={[-23.4, 0, -7.7]}>
        <CityBlockPad x={0} z={0} w={9.0} d={7.8} surfaceColor="#cbd5e1" />
        {/* Diner Main Hall */}
        <mesh position={[-0.6, PAD_TOP_Y + 1.45, -0.6]} castShadow receiveShadow>
          <boxGeometry args={[5.4, 2.9, 4.4]} />
          <meshStandardMaterial color="#fef3c7" roughness={0.62} />
        </mesh>
        {/* Classic Red/Yellow Roof Trim */}
        <mesh position={[-0.6, PAD_TOP_Y + 2.95, -0.6]} castShadow>
          <boxGeometry args={[5.8, 0.36, 4.8]} />
          <meshStandardMaterial color="#dc2626" roughness={0.45} />
        </mesh>
        {/* Signboard */}
        <mesh position={[-0.6, PAD_TOP_Y + 2.1, 1.64]}>
          <planeGeometry args={[4.0, 1.05]} />
          <meshStandardMaterial
            ref={(el) => {
              nightSignRefs.current[4] = el;
            }}
            map={textures.burgerSign}
            emissive="#ffffff"
            emissiveMap={textures.burgerSign}
            emissiveIntensity={0.65}
          />
        </mesh>
        {/* Giant Rotating 3D Burger on the Roof! */}
        <group ref={burgerSignRef} position={[-0.6, PAD_TOP_Y + 4.15, -0.6]}>
          {/* Bottom bun */}
          <mesh position={[0, -0.32, 0]} castShadow>
            <cylinderGeometry args={[0.92, 0.88, 0.32, 14]} />
            <meshStandardMaterial color="#eab308" roughness={0.55} />
          </mesh>
          {/* Patty */}
          <mesh position={[0, -0.04, 0]} castShadow>
            <cylinderGeometry args={[0.98, 0.98, 0.26, 14]} />
            <meshStandardMaterial color="#78350f" roughness={0.78} />
          </mesh>
          {/* Lettuce & Cheese */}
          <mesh position={[0, 0.16, 0]}>
            <cylinderGeometry args={[1.02, 1.02, 0.14, 14]} />
            <meshStandardMaterial color="#22c55e" roughness={0.6} />
          </mesh>
          {/* Top bun dome */}
          <mesh position={[0, 0.34, 0]} scale={[1, 0.62, 1]} castShadow>
            <sphereGeometry args={[0.94, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.5} />
          </mesh>
        </group>
        {/* Outdoor Patio Umbrella Tables */}
        {[2.4, 2.4].map((_, idx) => {
          const tz = idx === 0 ? -1.4 : 1.5;
          return (
            <group key={`patio-${idx}`} position={[2.8, PAD_TOP_Y, tz]}>
              <mesh position={[0, 0.38, 0]} castShadow>
                <cylinderGeometry args={[0.48, 0.48, 0.08, 10]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.5} />
              </mesh>
              <mesh position={[0, 0.9, 0]}>
                <cylinderGeometry args={[0.04, 0.04, 1.8, 6]} />
                <meshStandardMaterial color="#475569" metalness={0.6} />
              </mesh>
              <mesh position={[0, 1.75, 0]} castShadow>
                <coneGeometry args={[1.05, 0.42, 8]} />
                <meshStandardMaterial color={idx === 0 ? "#ef4444" : "#facc15"} roughness={0.6} />
              </mesh>
            </group>
          );
        })}
      </group>

      {/* ===================================================================
          6. WEST-SOUTH INNER (-23.4, 7.7): COURT & SKATE PARK
         =================================================================== */}
      <group position={[-23.4, 0, 7.7]}>
        <CityBlockPad x={0} z={0} w={9.0} d={7.8} surfaceColor="#475569" />
        {/* Painted Streetball Court */}
        <mesh position={[-0.6, PAD_TOP_Y + 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[6.4, 4.2]} />
          <meshStandardMaterial map={textures.courtTex} roughness={0.82} />
        </mesh>
        {/* Two Glass-Backboard Basketball Hoops */}
        {[-3.65, 2.45].map((hx, idx) => {
          const dir = idx === 0 ? 1 : -1;
          return (
            <group key={`hoop-${idx}`} position={[hx, PAD_TOP_Y, 0]}>
              <mesh position={[0, 1.2, 0]} castShadow>
                <cylinderGeometry args={[0.06, 0.08, 2.4, 8]} />
                <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.35} />
              </mesh>
              <mesh position={[dir * 0.25, 2.2, 0]} castShadow>
                <boxGeometry args={[0.06, 0.68, 1.02]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.2} transparent opacity={0.85} />
              </mesh>
              <mesh position={[dir * 0.45, 2.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.18, 0.03, 6, 14]} />
                <meshStandardMaterial color="#f97316" roughness={0.35} />
              </mesh>
            </group>
          );
        })}
        {/* Concrete Skate Ramp & Grind Rail on East Edge */}
        <group position={[3.35, PAD_TOP_Y, 0]}>
          <mesh position={[0, 0.35, -1.6]} rotation={[0.35, 0, 0]} castShadow>
            <boxGeometry args={[1.4, 0.6, 1.8]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.28, 1.2]} castShadow>
            <boxGeometry args={[0.14, 0.14, 2.2]} />
            <meshStandardMaterial color="#38bdf8" metalness={0.85} roughness={0.25} />
          </mesh>
        </group>
      </group>

      {/* ===================================================================
          7. WEST-NORTH OUTER (-40.5, -7.5): FIRE STATION & LADDER TRUCK
         =================================================================== */}
      <group position={[-40.5, 0, -7.5]}>
        <CityBlockPad x={0} z={0} w={13.2} d={8.2} surfaceColor="#64748b" />
        {/* Red-Brick Firehouse Main Hall */}
        <mesh position={[-1.6, PAD_TOP_Y + 2.0, -0.4]} castShadow receiveShadow>
          <boxGeometry args={[7.4, 4.0, 5.6]} />
          <meshStandardMaterial color="#991b1b" roughness={0.78} />
        </mesh>
        {/* Cream Stone Trim Cornice */}
        <mesh position={[-1.6, PAD_TOP_Y + 4.1, -0.4]} castShadow>
          <boxGeometry args={[7.7, 0.28, 5.9]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.65} />
        </mesh>
        {/* Hose Drying Watchtower */}
        <mesh position={[-4.1, PAD_TOP_Y + 3.4, -2.0]} castShadow>
          <boxGeometry args={[2.1, 6.8, 2.1]} />
          <meshStandardMaterial color="#7f1d1d" roughness={0.75} />
        </mesh>
        {/* Twin Fire Engine Garage Doors */}
        {[-3.0, -0.3].map((dx, i) => (
          <mesh key={`fire-door-${i}`} position={[dx, PAD_TOP_Y + 1.2, 2.42]}>
            <boxGeometry args={[2.1, 2.4, 0.14]} />
            <meshStandardMaterial color="#dc2626" roughness={0.45} />
          </mesh>
        ))}
        {/* Parked Bright Red Ladder Truck on Forecourt */}
        <StaticVehicleProp
          x={3.6}
          y={PAD_TOP_Y}
          z={0.2}
          rotY={-0.35}
          color="#ef4444"
          kind="firetruck"
        />
        <PalmTree x={4.8} y={PAD_TOP_Y} z={-2.6} scale={0.95} />
      </group>

      {/* ===================================================================
          8. WEST-SOUTH OUTER (-40.5, 7.5): MULTI-LEVEL PARKING & CAR MEET
         =================================================================== */}
      <group position={[-40.5, 0, 7.5]}>
        <CityBlockPad x={0} z={0} w={13.2} d={8.2} surfaceColor="#475569" />
        {/* Ground Pillars */}
        {[-4.8, -1.6, 1.6, 4.8].map((px) =>
          [-2.4, 2.4].map((pz, j) => (
            <mesh key={`pg-col-${px}-${j}`} position={[px, PAD_TOP_Y + 1.35, pz]} castShadow>
              <boxGeometry args={[0.42, 2.7, 0.42]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.75} />
            </mesh>
          )),
        )}
        {/* Upper Rooftop Deck */}
        <mesh position={[0, PAD_TOP_Y + 2.75, 0]} castShadow receiveShadow>
          <boxGeometry args={[11.2, 0.34, 6.4]} />
          <meshStandardMaterial color="#64748b" roughness={0.8} />
        </mesh>
        {/* Safety Parapet Railings */}
        <mesh position={[0, PAD_TOP_Y + 3.25, -3.05]}>
          <boxGeometry args={[11.2, 0.68, 0.18]} />
          <meshStandardMaterial color="#eab308" roughness={0.55} />
        </mesh>
        <mesh position={[0, PAD_TOP_Y + 3.25, 3.05]}>
          <boxGeometry args={[11.2, 0.68, 0.18]} />
          <meshStandardMaterial color="#eab308" roughness={0.55} />
        </mesh>
        {/* Rooftop Car Meet Showcase */}
        <StaticVehicleProp x={-3.2} y={PAD_TOP_Y + 2.92} z={-0.8} rotY={0.4} color="#9945ff" />
        <StaticVehicleProp x={0} y={PAD_TOP_Y + 2.92} z={0.4} rotY={-0.25} color="#14f195" />
        <StaticVehicleProp x={3.2} y={PAD_TOP_Y + 2.92} z={-0.5} rotY={-0.55} color="#38bdf8" />
        {/* Ground Level Parked Cars */}
        <StaticVehicleProp x={-2.2} y={PAD_TOP_Y} z={0} rotY={1.57} color="#facc15" />
        <StaticVehicleProp x={2.4} y={PAD_TOP_Y} z={0.3} rotY={1.57} color="#fb7185" />
      </group>

      {/* ===================================================================
          9. EAST-NORTH INNER (23.4, -7.7): BEAN CAFE & BOUTIQUE
         =================================================================== */}
      <group position={[23.4, 0, -7.7]}>
        <CityBlockPad x={0} z={0} w={9.0} d={7.8} surfaceColor="#d6d3d1" />
        {/* Warm Terracotta Cafe Shop */}
        <mesh position={[0.6, PAD_TOP_Y + 1.65, -0.7]} castShadow receiveShadow>
          <boxGeometry args={[5.8, 3.3, 4.2]} />
          <meshStandardMaterial color="#b45309" roughness={0.72} />
        </mesh>
        {/* Adjacent Mint Luxury Boutique */}
        <mesh position={[-2.9, PAD_TOP_Y + 2.0, -0.7]} castShadow receiveShadow>
          <boxGeometry args={[2.2, 4.0, 4.2]} />
          <meshStandardMaterial color="#f5f5f4" roughness={0.55} />
        </mesh>
        {/* Striped Awning */}
        <mesh position={[0.6, PAD_TOP_Y + 1.7, 1.8]} rotation={[0.25, 0, 0]} castShadow>
          <boxGeometry args={[5.4, 0.14, 1.1]} />
          <meshStandardMaterial color="#14f195" roughness={0.6} />
        </mesh>
        {/* Cafe Signboard */}
        <mesh position={[0.6, PAD_TOP_Y + 2.65, 1.44]}>
          <planeGeometry args={[4.4, 1.05]} />
          <meshStandardMaterial
            ref={(el) => {
              nightSignRefs.current[5] = el;
            }}
            map={textures.cafeSign}
            emissive="#ffffff"
            emissiveMap={textures.cafeSign}
            emissiveIntensity={0.6}
          />
        </mesh>
        {/* Sidewalk Espresso Tables */}
        {[-1.5, 0.8, 2.8].map((tx, i) => (
          <group key={`cafe-tbl-${i}`} position={[tx, PAD_TOP_Y, 2.3]}>
            <mesh position={[0, 0.38, 0]} castShadow>
              <cylinderGeometry args={[0.38, 0.38, 0.08, 10]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.4} />
            </mesh>
            <mesh position={[0, 0.2, 0]}>
              <cylinderGeometry args={[0.05, 0.14, 0.4, 8]} />
              <meshStandardMaterial color="#1e293b" metalness={0.6} />
            </mesh>
          </group>
        ))}
      </group>

      {/* ===================================================================
          10. EAST-SOUTH INNER (23.4, 7.7): SUNSET MOTEL & COURTYARD POOL
         =================================================================== */}
      <group position={[23.4, 0, 7.7]}>
        <CityBlockPad x={0} z={0} w={9.0} d={7.8} surfaceColor="#e2e8f0" />
        {/* Two-Story Pastel Coral Motel Wing */}
        <mesh position={[0.8, PAD_TOP_Y + 1.9, -1.6]} castShadow receiveShadow>
          <boxGeometry args={[6.8, 3.8, 2.8]} />
          <meshStandardMaterial color="#fb7185" roughness={0.65} />
        </mesh>
        {/* Exterior Upper Balcony Walkway */}
        <mesh position={[0.8, PAD_TOP_Y + 1.85, 0.15]} castShadow>
          <boxGeometry args={[6.6, 0.16, 0.95]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.55} />
        </mesh>
        {/* Motel Neon Sign */}
        <mesh position={[-2.9, PAD_TOP_Y + 2.6, 1.4]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[3.2, 0.95]} />
          <meshStandardMaterial
            ref={(el) => {
              nightSignRefs.current[6] = el;
            }}
            map={textures.motelSign}
            emissive="#ffffff"
            emissiveMap={textures.motelSign}
            emissiveIntensity={0.75}
          />
        </mesh>
        {/* Turquoise Swimming Pool */}
        <mesh position={[1.1, PAD_TOP_Y + 0.04, 1.85]}>
          <boxGeometry args={[4.4, 0.08, 2.5]} />
          <meshStandardMaterial color="#06b6d4" emissive="#0891b2" emissiveIntensity={0.35} roughness={0.12} />
        </mesh>
        {/* Poolside Lounge Chairs */}
        {[-0.4, 0.8, 2.0].map((lx, i) => (
          <mesh key={`lounger-${i}`} position={[lx, PAD_TOP_Y + 0.16, 0.25]} castShadow>
            <boxGeometry args={[0.55, 0.14, 0.95]} />
            <meshStandardMaterial color="#fef08a" roughness={0.6} />
          </mesh>
        ))}
        <PalmTree x={-3.1} y={PAD_TOP_Y} z={-2.2} scale={0.95} />
      </group>

      {/* ===================================================================
          11. EAST-NORTH OUTER (40.5, -7.5): FINANCE DOWNTOWN GLASS TOWER
         =================================================================== */}
      <group position={[40.5, 0, -7.5]}>
        <CityBlockPad x={0} z={0} w={13.2} d={8.2} surfaceColor="#cbd5e1" />
        {/* Granite Lobby Podium */}
        <mesh position={[0, PAD_TOP_Y + 1.1, 0]} castShadow receiveShadow>
          <boxGeometry args={[7.4, 2.2, 5.4]} />
          <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.35} />
        </mesh>
        {/* Sleek Glass Tower Shaft */}
        <mesh position={[0, PAD_TOP_Y + 6.4, 0]} castShadow receiveShadow>
          <boxGeometry args={[5.4, 8.6, 4.2]} />
          <meshStandardMaterial color="#0ea5e9" roughness={0.15} metalness={0.82} />
        </mesh>
        {/* Upper Crown Step & Spire */}
        <mesh position={[0, PAD_TOP_Y + 11.4, 0]} castShadow>
          <boxGeometry args={[3.6, 1.5, 3.0]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.25} metalness={0.75} />
        </mesh>
        <mesh position={[0, PAD_TOP_Y + 13.4, 0]}>
          <cylinderGeometry args={[0.08, 0.16, 2.8, 8]} />
          <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={1.0} metalness={0.8} />
        </mesh>
        {/* Illuminated Finance Tower Sign */}
        <mesh position={[-3.75, PAD_TOP_Y + 1.55, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[4.4, 1.1]} />
          <meshStandardMaterial
            ref={(el) => {
              nightSignRefs.current[7] = el;
            }}
            map={textures.financeSign}
            emissive="#ffffff"
            emissiveMap={textures.financeSign}
            emissiveIntensity={0.6}
          />
        </mesh>
        <PalmTree x={-4.9} y={PAD_TOP_Y} z={2.7} scale={1.05} />
        <PalmTree x={4.9} y={PAD_TOP_Y} z={-2.7} scale={1.0} />
      </group>

      {/* ===================================================================
          12. EAST-SOUTH OUTER (40.5, 7.5): DOWNTOWN CONSTRUCTION & TOWER CRANE
         =================================================================== */}
      <group position={[40.5, 0, 7.5]}>
        <CityBlockPad x={0} z={0} w={13.2} d={8.2} surfaceColor="#78716c" curbColor="#facc15" />
        {/* Concrete Core & Steel Girder Skeleton */}
        <mesh position={[-1.4, PAD_TOP_Y + 2.4, -0.4]} castShadow receiveShadow>
          <boxGeometry args={[4.6, 4.8, 4.2]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.85} />
        </mesh>
        {/* Exposed Orange Steel Beams Rising Higher */}
        {[-3.4, 0.6].map((gx) =>
          [-2.3, 1.5].map((gz, j) => (
            <mesh key={`girder-${gx}-${j}`} position={[gx, PAD_TOP_Y + 6.1, gz]} castShadow>
              <boxGeometry args={[0.26, 2.8, 0.26]} />
              <meshStandardMaterial color="#ea580c" roughness={0.5} metalness={0.6} />
            </mesh>
          )),
        )}
        {/* Yellow Tower Crane Mast */}
        <mesh position={[3.2, PAD_TOP_Y + 6.4, 0]} castShadow>
          <boxGeometry args={[0.72, 12.8, 0.72]} />
          <meshStandardMaterial color="#eab308" roughness={0.45} metalness={0.45} />
        </mesh>
        {/* Rotating Crane Jib & Suspended Steel Load */}
        <group ref={craneJibRef} position={[3.2, PAD_TOP_Y + 12.8, 0]}>
          <mesh position={[-2.2, 0.2, 0]} castShadow>
            <boxGeometry args={[8.4, 0.48, 0.48]} />
            <meshStandardMaterial color="#facc15" roughness={0.45} metalness={0.4} />
          </mesh>
          {/* Counterweight */}
          <mesh position={[2.2, -0.1, 0]} castShadow>
            <boxGeometry args={[1.4, 0.85, 0.92]} />
            <meshStandardMaterial color="#475569" roughness={0.7} />
          </mesh>
          {/* Cable & Suspended Steel Girder */}
          <mesh position={[-5.2, -2.4, 0]}>
            <cylinderGeometry args={[0.03, 0.03, 4.8, 6]} />
            <meshStandardMaterial color="#1e293b" metalness={0.8} />
          </mesh>
          <mesh position={[-5.2, -4.85, 0]} castShadow>
            <boxGeometry args={[2.2, 0.28, 0.36]} />
            <meshStandardMaterial color="#ea580c" metalness={0.65} roughness={0.35} />
          </mesh>
        </group>
        {/* Stacked Shipping Containers */}
        <mesh position={[3.6, PAD_TOP_Y + 0.65, -2.2]} castShadow>
          <boxGeometry args={[3.2, 1.3, 1.4]} />
          <meshStandardMaterial color="#0284c7" roughness={0.6} />
        </mesh>
        <mesh position={[3.6, PAD_TOP_Y + 0.65, 2.2]} castShadow>
          <boxGeometry args={[3.2, 1.3, 1.4]} />
          <meshStandardMaterial color="#f97316" roughness={0.6} />
        </mesh>
      </group>

      {/* ===================================================================
          13. KIOSK AVENUE POCKET PARKS & CALIFORNIA PALM TREES
         =================================================================== */}
      {KIOSK_LOTS.map((lot) => {
        const sx = Math.sign(lot.x);
        const sz = Math.sign(lot.z);
        return (
          <group key={`pocket-${lot.id}`}>
            <PalmTree x={lot.x + sx * 3.1} y={0.02} z={lot.z - sz * 3.6} scale={0.96} />
            <PalmTree x={lot.x - sx * 3.1} y={0.02} z={lot.z + sz * 3.6} scale={0.88} />
            {/* Park Bench facing the Kiosk */}
            <group position={[lot.x - sx * 3.1, 0.04, lot.z]} rotation={[0, sx * (Math.PI / 2), 0]}>
              <mesh position={[0, 0.28, 0]} castShadow>
                <boxGeometry args={[1.4, 0.14, 0.48]} />
                <meshStandardMaterial color="#92400e" roughness={0.78} />
              </mesh>
              <mesh position={[0, 0.52, -0.2]} castShadow>
                <boxGeometry args={[1.4, 0.34, 0.1]} />
                <meshStandardMaterial color="#78350f" roughness={0.78} />
              </mesh>
            </group>
          </group>
        );
      })}

      {/* ===================================================================
          14. SOUTHERN DEL PERRO–STYLE BOARDWALK PIER & NEON FERRIS WHEEL
         =================================================================== */}
      <group position={[0, 0, 0]}>
        {/* Approach Ramp from South Boulevard (z = 48..54) */}
        <mesh
          position={[0, (ROAD_ELEVATION + pierDeckY) * 0.5, 51]}
          rotation={[-Math.atan2(pierDeckY - ROAD_ELEVATION, 6), 0, 0]}
          receiveShadow
        >
          <boxGeometry args={[5.6, 0.24, Math.hypot(6, pierDeckY - ROAD_ELEVATION)]} />
          <meshStandardMaterial color="#926c4b" roughness={0.86} />
        </mesh>

        {/* Main Timber Boardwalk Pier extending out over the Bay (z = 54..80) */}
        <mesh position={[0, pierDeckY, 67]} receiveShadow castShadow>
          <boxGeometry args={[6.4, 0.26, 26.2]} />
          <meshStandardMaterial color="#8d6748" roughness={0.88} />
        </mesh>
        {/* Pier End Plaza Platform */}
        <mesh position={[0, pierDeckY + 0.02, 77.5]} receiveShadow castShadow>
          <boxGeometry args={[10.4, 0.28, 8.6]} />
          <meshStandardMaterial color="#7c5a3e" roughness={0.86} />
        </mesh>

        {/* Timber Pilings anchored cleanly into bay seabed */}
        {[55, 60, 65, 70, 75, 80].map((pz) =>
          [-2.7, 2.7].map((px, j) => (
            <mesh key={`piling-${pz}-${j}`} position={[px, pierDeckY * 0.5 - 0.65, pz]} castShadow>
              <cylinderGeometry args={[0.18, 0.2, pierDeckY + 1.7, 8]} />
              <meshStandardMaterial color="#5c4033" roughness={0.92} />
            </mesh>
          )),
        )}

        {/* Pier Entrance Neon Arch & Support Columns */}
        {[-2.75, 2.75].map((px, i) => (
          <mesh key={`pier-arch-col-${i}`} position={[px, pierDeckY + 1.0, 55.2]} castShadow>
            <cylinderGeometry args={[0.14, 0.16, 2.0, 8]} />
            <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
          </mesh>
        ))}
        <mesh position={[0, pierDeckY + 2.05, 55.2]}>
          <boxGeometry args={[5.8, 0.28, 0.35]} />
          <meshStandardMaterial color="#1e1b4b" roughness={0.4} />
        </mesh>
        <mesh position={[0, pierDeckY + 2.05, 54.98]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[4.4, 1.05]} />
          <meshStandardMaterial
            ref={(el) => {
              nightSignRefs.current[8] = el;
            }}
            map={textures.pierSign}
            emissive="#ffffff"
            emissiveMap={textures.pierSign}
            emissiveIntensity={0.75}
          />
        </mesh>
        <PalmTree x={-5.8} y={getTerrainHeight(-5.8, 49.5)} z={49.5} scale={1.1} />
        <PalmTree x={5.8} y={getTerrainHeight(5.8, 49.5)} z={49.5} scale={1.1} />

        {/* Rotating Del Perro Neon Ferris Wheel at Pier End */}
        <group position={[0, pierDeckY + 0.14, 77.5]}>
          {/* A-Frame Support Legs */}
          {[-1.35, 1.35].map((lx, i) => (
            <group key={`fw-support-${i}`} position={[lx, 0, 0]}>
              <mesh position={[0, 3.25, -1.5]} rotation={[0.24, 0, 0]} castShadow>
                <cylinderGeometry args={[0.12, 0.16, 6.8, 8]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.7} roughness={0.3} />
              </mesh>
              <mesh position={[0, 3.25, 1.5]} rotation={[-0.24, 0, 0]} castShadow>
                <cylinderGeometry args={[0.12, 0.16, 6.8, 8]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.7} roughness={0.3} />
              </mesh>
            </group>
          ))}

          {/* Rotating Wheel Assembly */}
          <group ref={ferrisWheelRef} position={[0, 6.3, 0]}>
            {/* Twin Glowing Neon Rim Rings */}
            {[-0.65, 0.65].map((rx, i) => (
              <mesh key={`rim-${i}`} position={[rx, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
                <torusGeometry args={[5.4, 0.12, 8, 36]} />
                <meshStandardMaterial
                  color="#38bdf8"
                  emissive="#38bdf8"
                  emissiveIntensity={1.1}
                />
              </mesh>
            ))}
            {/* Radial Spokes */}
            {[0, 1, 2, 3, 4, 5].map((sp) => (
              <mesh key={`spoke-${sp}`} rotation={[(sp / 6) * Math.PI, 0, 0]}>
                <cylinderGeometry args={[0.05, 0.05, 10.8, 6]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.75} roughness={0.25} />
              </mesh>
            ))}
            {/* 12 Upright Gondolas */}
            {gondolas.map((g, idx) => (
              <group
                key={`gondola-${idx}`}
                ref={(el) => {
                  gondolaRefs.current[idx] = el;
                }}
                position={[0, g.y, g.z]}
              >
                <mesh position={[0, -0.35, 0]} castShadow>
                  <boxGeometry args={[0.92, 0.62, 0.68]} />
                  <meshStandardMaterial
                    color={g.color}
                    emissive={g.color}
                    emissiveIntensity={0.45}
                    roughness={0.3}
                  />
                </mesh>
              </group>
            ))}
          </group>
        </group>
      </group>

      {/* ===================================================================
          15. NORTHERN HILLTOP "SOLANA" HILLTOP LANDMARK SIGN
         =================================================================== */}
      <group>
        {hillLetters.map((item, idx) => (
          <group key={`hill-${idx}`} position={[item.x, item.y, item.z]}>
            {/* Steel lattice rear truss posts */}
            <mesh position={[-0.7, 1.5, -0.5]} castShadow>
              <cylinderGeometry args={[0.08, 0.1, 3.4, 6]} />
              <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.4} />
            </mesh>
            <mesh position={[0.7, 1.5, -0.5]} castShadow>
              <cylinderGeometry args={[0.08, 0.1, 3.4, 6]} />
              <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.4} />
            </mesh>
            {/* Illuminated White Monument Placard per Letter */}
            <mesh position={[0, 2.35, 0]} castShadow>
              <boxGeometry args={[2.3, 3.1, 0.34]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.35} />
            </mesh>
            {/* Bold Letter Front Panel */}
            <mesh position={[0, 2.35, 0.19]}>
              <planeGeometry args={[2.1, 2.8]} />
              <meshStandardMaterial
                map={item.tex}
                emissive="#ffffff"
                emissiveMap={item.tex}
                emissiveIntensity={0.55}
              />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}
