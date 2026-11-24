import { useMemo } from "react";
import * as THREE from "three";
import { ROAD_ELEVATION, ROAD_SEGMENTS } from "../../shared/cityLayout";
import { createAsphaltTexture } from "./textures";

const LAMP_POSITIONS: [number, number][] = [
  [-3.4, -18.5],
  [3.4, -18.5],
  [-3.4, 18.5],
  [3.4, 18.5],
  [-18.5, -3.4],
  [-18.5, 3.4],
  [18.5, -3.4],
  [18.5, 3.4],
  [-11.8, -11.8],
  [11.8, -11.8],
  [-11.8, 11.8],
  [11.8, 11.8],
  [-11.8, -28.4],
  [11.8, -28.4],
  [-11.8, 28.4],
  [11.8, 28.4],
];

const CROSSWALK_LOCATIONS: { x: number; z: number; rotY: number }[] = [
  // Promenade & Plaza approaches
  { x: 0, z: -12.6, rotY: 0 },
  { x: 0, z: 12.6, rotY: 0 },
  { x: -12.6, z: 0, rotY: Math.PI / 2 },
  { x: 12.6, z: 0, rotY: Math.PI / 2 },
  // Approaches around the 4 main (+/-15, +/-15) intersections
  { x: -15, z: -18.4, rotY: 0 },
  { x: 15, z: -18.4, rotY: 0 },
  { x: -15, z: 18.4, rotY: 0 },
  { x: 15, z: 18.4, rotY: 0 },
  { x: -18.4, z: -15, rotY: Math.PI / 2 },
  { x: 18.4, z: -15, rotY: Math.PI / 2 },
  { x: -18.4, z: 15, rotY: Math.PI / 2 },
  { x: 18.4, z: 15, rotY: Math.PI / 2 },
];

// White right-hand-lane stop bars placed just upstream of signalized intersections
const STOP_LINE_MARKINGS: { x: number; z: number; w: number; d: number }[] = [
  // (-15, -15)
  { x: -16.1, z: -18.9, w: 2.0, d: 0.24 },
  { x: -13.9, z: -11.1, w: 2.0, d: 0.24 },
  { x: -18.9, z: -13.9, w: 0.24, d: 2.0 },
  { x: -11.1, z: -16.1, w: 0.24, d: 2.0 },
  // (15, -15)
  { x: 13.9, z: -18.9, w: 2.0, d: 0.24 },
  { x: 16.1, z: -11.1, w: 2.0, d: 0.24 },
  { x: 11.1, z: -13.9, w: 0.24, d: 2.0 },
  { x: 18.9, z: -16.1, w: 0.24, d: 2.0 },
  // (-15, 15)
  { x: -16.1, z: 11.1, w: 2.0, d: 0.24 },
  { x: -13.9, z: 18.9, w: 2.0, d: 0.24 },
  { x: -18.9, z: 16.1, w: 0.24, d: 2.0 },
  { x: -11.1, z: 13.9, w: 0.24, d: 2.0 },
  // (15, 15)
  { x: 13.9, z: 11.1, w: 2.0, d: 0.24 },
  { x: 16.1, z: 18.9, w: 2.0, d: 0.24 },
  { x: 11.1, z: 16.1, w: 0.24, d: 2.0 },
  { x: 18.9, z: 13.9, w: 0.24, d: 2.0 },
  // Promenade T-junction stop bars (0, ±15) and (±15, 0)
  { x: -1.1, z: -18.8, w: 2.0, d: 0.24 },
  { x: 3.6, z: -16.1, w: 0.24, d: 2.0 },
  { x: -3.6, z: -13.9, w: 0.24, d: 2.0 },
  { x: 1.1, z: 18.8, w: 2.0, d: 0.24 },
  { x: 3.6, z: 13.9, w: 0.24, d: 2.0 },
  { x: -3.6, z: 16.1, w: 0.24, d: 2.0 },
  { x: -18.8, z: 1.1, w: 0.24, d: 2.0 },
  { x: -16.1, z: -3.6, w: 2.0, d: 0.24 },
  { x: -13.9, z: 3.6, w: 2.0, d: 0.24 },
  { x: 18.8, z: -1.1, w: 0.24, d: 2.0 },
  { x: 13.9, z: -3.6, w: 2.0, d: 0.24 },
  { x: 16.1, z: 3.6, w: 2.0, d: 0.24 },
];

export function Roads() {
  const asphaltTex = useMemo(() => createAsphaltTexture(), []);

  const laneDashes = useMemo(() => {
    const dashes: { x: number; z: number; w: number; d: number }[] = [];
    for (let p = -44; p <= 44; p += 4) {
      if (Math.abs(p) < 13) continue;
      if (Math.abs(Math.abs(p) - 15) < 3.6 || Math.abs(Math.abs(p) - 31) < 2.4) continue;
      dashes.push({ x: 0, z: p, w: 0.22, d: 1.8 });
      dashes.push({ x: p, z: 0, w: 1.8, d: 0.22 });
      dashes.push({ x: -15, z: p, w: 0.18, d: 1.6 });
      dashes.push({ x: 15, z: p, w: 0.18, d: 1.6 });
      dashes.push({ x: p, z: -15, w: 1.6, d: 0.18 });
      dashes.push({ x: p, z: 15, w: 1.6, d: 0.18 });
    }
    return dashes;
  }, []);

  return (
    <group>
      {/* Stone curb bed slightly wider than road segments */}
      {ROAD_SEGMENTS.map((seg, i) => (
        <mesh
          key={`curb-${i}`}
          position={[seg.x, ROAD_ELEVATION - 0.025, seg.z]}
          receiveShadow
        >
          <boxGeometry args={[seg.w + 0.8, 0.06, seg.d + 0.8]} />
          <meshStandardMaterial color="#b9b5ab" roughness={0.85} />
        </mesh>
      ))}

      {/* Asphalt road deck */}
      {ROAD_SEGMENTS.map((seg, i) => (
        <mesh
          key={`road-${i}`}
          position={[seg.x, ROAD_ELEVATION - 0.015, seg.z]}
          receiveShadow
        >
          <boxGeometry args={[seg.w, 0.055, seg.d]} />
          <meshStandardMaterial
            map={asphaltTex}
            color="#353d49"
            roughness={0.88}
            metalness={0.05}
          />
        </mesh>
      ))}

      {/* Dashed center lane markings */}
      {laneDashes.map((dash, i) => (
        <mesh
          key={`dash-${i}`}
          position={[dash.x, ROAD_ELEVATION + 0.016, dash.z]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[dash.w, dash.d]} />
          <meshStandardMaterial
            color="#d8dde4"
            roughness={0.6}
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-1}
          />
        </mesh>
      ))}

      {/* Painted stop bars upstream of signalized intersections */}
      {STOP_LINE_MARKINGS.map((line, i) => (
        <mesh
          key={`stop-${i}`}
          position={[line.x, ROAD_ELEVATION + 0.017, line.z]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[line.w, line.d]} />
          <meshStandardMaterial
            color="#f1f5f9"
            roughness={0.5}
            polygonOffset
            polygonOffsetFactor={-2}
            polygonOffsetUnits={-2}
          />
        </mesh>
      ))}

      {/* Zebra crosswalk bars */}
      {CROSSWALK_LOCATIONS.map((cw, idx) => (
        <group
          key={`cw-${idx}`}
          position={[cw.x, ROAD_ELEVATION + 0.018, cw.z]}
          rotation={[0, cw.rotY, 0]}
        >
          {[-1.5, -0.75, 0, 0.75, 1.5].map((offset, k) => (
            <mesh key={k} position={[offset, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[0.38, 1.8]} />
              <meshStandardMaterial
                color="#e8ecf2"
                roughness={0.55}
                polygonOffset
                polygonOffsetFactor={-2}
                polygonOffsetUnits={-2}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* Architectural boulevard streetlamps */}
      {LAMP_POSITIONS.map(([lx, lz], i) => (
        <group key={`lamp-${i}`} position={[lx, 0.02, lz]}>
          <mesh position={[0, 0.2, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.22, 0.4, 8]} />
            <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.6} />
          </mesh>
          <mesh position={[0, 1.85, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.1, 3.1, 8]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.75} />
          </mesh>
          <mesh position={[0, 3.45, 0]}>
            <sphereGeometry args={[0.24, 12, 10]} />
            <meshStandardMaterial
              color="#fef3c7"
              emissive="#fbbf24"
              emissiveIntensity={1.25}
              roughness={0.25}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}
