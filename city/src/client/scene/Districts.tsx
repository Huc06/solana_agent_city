import { useEffect, useMemo, useRef } from "react";
import { setHoveredProperty } from "./hoverStore";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  type BuildingSpec,
  DISTRICTS,
  DISTRICT_BUILDINGS,
  DISTRICT_PODIUM_ELEVATION,
} from "../../shared/cityLayout";
import type { CityProperty, DistrictId } from "../../shared/types";
import type { ActiveBuildingImpact } from "../net/useCitySocket";
import {
  createBillboardTexture,
  createFacadeTexture,
  createPlazaStoneTexture,
} from "./textures";
import { useBillboardTexture } from "./useBillboardTexture";

const _black = new THREE.Color(0x000000);
const _glitchCyan = new THREE.Color("#14f195");
const _glitchViolet = new THREE.Color("#9945ff");
const _impactAccent = new THREE.Color();

function glitchNoise(step: number, salt: number, seed: number): number {
  const raw = Math.sin(step * 12.9898 + salt * 78.233 + seed * 37.719) * 43758.5453;
  return (raw - Math.floor(raw)) * 2 - 1;
}

function dismantleEnvelope(p: number): number {
  if (p < 0.28) {
    const u = p / 0.28;
    return 1 - Math.pow(1 - u, 3);
  }
  if (p < 0.64) {
    const u = (p - 0.28) / 0.36;
    return 1 - 0.08 * Math.sin(u * Math.PI * 2);
  }
  const u = Math.min(1, (p - 0.64) / 0.36);
  const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  return 1 - ease;
}

function Building({
  buildingKey,
  x,
  z,
  spec,
  primaryColor,
  secondaryColor,
  accentColor,
  facadeTex,
  property,
  isSelected,
  buildingImpactsRef,
  onSelectProperty,
}: {
  buildingKey: string;
  x: number;
  z: number;
  spec: BuildingSpec;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  facadeTex: THREE.CanvasTexture;
  property?: CityProperty;
  isSelected: boolean;
  buildingImpactsRef: React.MutableRefObject<Map<string, ActiveBuildingImpact>>;
  onSelectProperty: (property: CityProperty) => void;
}) {
  const podiumH = 1.65;
  const bodyH = spec.h - podiumH;
  const upperH = Math.max(1.8, spec.h * 0.18);
  const mainH = bodyH - upperH;

  const tenant = property?.tenant ?? null;
  const effectiveAccent = tenant?.brandColor ?? accentColor;

  const billboardTex = useMemo(() => {
    if (tenant) {
      return createBillboardTexture(
        tenant.projectName,
        tenant.tagline,
        tenant.brandColor,
        true,
      );
    }
    return createBillboardTexture(
      property?.name ?? "District Tower",
      property ? `${property.rentEstimate} · Click to lease` : "Click to inspect",
      accentColor,
      false,
    );
  }, [tenant, property?.name, property?.rentEstimate, accentColor]);

  useEffect(() => {
    return () => {
      billboardTex.dispose();
    };
  }, [billboardTex]);

  const activeBillboardTex = useBillboardTexture(
    tenant?.billboardImageUrl,
    billboardTex,
  );

  useEffect(() => {
    return () => {
      document.body.style.cursor = "auto";
    };
  }, []);

  const pilasterOffsets: [number, number][] = [
    [-spec.w / 2, -spec.d / 2],
    [spec.w / 2, -spec.d / 2],
    [-spec.w / 2, spec.d / 2],
    [spec.w / 2, spec.d / 2],
  ];

  const podiumRef = useRef<THREE.Mesh>(null);
  const awningRef = useRef<THREE.Mesh>(null);
  const awningMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const mainShaftRef = useRef<THREE.Mesh>(null);
  const mainMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const pilasterRefs = useRef<(THREE.Mesh | null)[]>([]);
  const upperTierRef = useRef<THREE.Mesh>(null);
  const upperMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const roofGroupRef = useRef<THREE.Group>(null);
  const shockRingRef = useRef<THREE.Mesh>(null);
  const shockRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const scanRingRef = useRef<THREE.Mesh>(null);
  const scanRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const wasAnimatingRef = useRef(false);

  const resetBuildingRest = () => {
    if (podiumRef.current) {
      podiumRef.current.position.set(0, podiumH / 2, 0);
      podiumRef.current.rotation.set(0, 0, 0);
      podiumRef.current.scale.set(1, 1, 1);
    }
    if (awningRef.current) {
      awningRef.current.position.set(0, podiumH + 0.08, 0);
      awningRef.current.rotation.set(0, 0, 0);
      awningRef.current.scale.set(1, 1, 1);
    }
    if (mainShaftRef.current) {
      mainShaftRef.current.position.set(0, podiumH + mainH / 2, 0);
      mainShaftRef.current.rotation.set(0, 0, 0);
      mainShaftRef.current.scale.set(1, 1, 1);
    }
    pilasterRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      const [px, pz] = pilasterOffsets[idx];
      mesh.position.set(px, podiumH + mainH / 2, pz);
      mesh.rotation.set(0, 0, 0);
      mesh.scale.set(1, 1, 1);
    });
    if (upperTierRef.current) {
      upperTierRef.current.position.set(0, podiumH + mainH + upperH / 2, 0);
      upperTierRef.current.rotation.set(0, 0, 0);
      upperTierRef.current.scale.set(1, 1, 1);
    }
    if (roofGroupRef.current) {
      roofGroupRef.current.position.set(0, spec.h, 0);
      roofGroupRef.current.rotation.set(0, 0, 0);
      roofGroupRef.current.scale.set(1, 1, 1);
    }
    if (awningMatRef.current) {
      awningMatRef.current.emissive.copy(_black);
      awningMatRef.current.emissiveIntensity = 0;
    }
    if (mainMatRef.current) {
      mainMatRef.current.emissive.copy(_black);
      mainMatRef.current.emissiveIntensity = 0;
    }
    if (upperMatRef.current) {
      upperMatRef.current.emissive.copy(_black);
      upperMatRef.current.emissiveIntensity = 0;
    }
    if (shockRingRef.current) {
      shockRingRef.current.visible = false;
      shockRingRef.current.scale.set(1, 1, 1);
    }
    if (scanRingRef.current) {
      scanRingRef.current.visible = false;
    }
  };

  useFrame(() => {
    const active = buildingImpactsRef.current.get(buildingKey);
    if (!active) {
      if (wasAnimatingRef.current) {
        resetBuildingRest();
        wasAnimatingRef.current = false;
      }
      return;
    }

    const elapsed = performance.now() - active.localStartedAt;
    const progress = elapsed / active.impact.durationMs;
    if (progress >= 1) {
      buildingImpactsRef.current.delete(buildingKey);
      resetBuildingRest();
      wasAnimatingRef.current = false;
      return;
    }

    wasAnimatingRef.current = true;
    _impactAccent.set(active.impact.accentColor);

    if (active.impact.effect === "dismantle") {
      const env = dismantleEnvelope(progress);

      if (podiumRef.current) {
        podiumRef.current.position.set(
          Math.sin(elapsed * 0.05) * 0.05 * env,
          podiumH / 2,
          Math.cos(elapsed * 0.045) * 0.05 * env,
        );
      }
      if (awningRef.current) {
        awningRef.current.position.set(0, podiumH + 0.08 + 1.05 * env, 0);
        awningRef.current.rotation.set(0, 0.09 * env, 0);
        awningRef.current.scale.set(1 + 0.08 * env, 1, 1 + 0.08 * env);
      }
      if (mainShaftRef.current) {
        mainShaftRef.current.position.set(0, podiumH + mainH / 2 + 2.45 * env, 0);
        mainShaftRef.current.rotation.set(0, 0.24 * env, 0);
        mainShaftRef.current.scale.set(1 - 0.05 * env, 1 + 0.07 * env, 1 - 0.05 * env);
      }
      pilasterRefs.current.forEach((mesh, idx) => {
        if (!mesh) return;
        const [px, pz] = pilasterOffsets[idx];
        const sx = Math.sign(px);
        const sz = Math.sign(pz);
        mesh.position.set(
          px + sx * 1.55 * env,
          podiumH + mainH / 2 + 1.85 * env,
          pz + sz * 1.55 * env,
        );
        mesh.rotation.set(sz * 0.16 * env, 0.15 * env, -sx * 0.16 * env);
      });
      if (upperTierRef.current) {
        upperTierRef.current.position.set(
          0,
          podiumH + mainH + upperH / 2 + 4.55 * env,
          0,
        );
        upperTierRef.current.rotation.set(0, -0.42 * env, 0);
        upperTierRef.current.scale.set(1 + 0.06 * env, 1, 1 + 0.06 * env);
      }
      if (roofGroupRef.current) {
        roofGroupRef.current.position.set(0, spec.h + 7.1 * env, 0);
        roofGroupRef.current.rotation.set(0, 0.85 * env, 0);
      }
      if (awningMatRef.current) {
        awningMatRef.current.emissive.copy(_impactAccent);
        awningMatRef.current.emissiveIntensity = 0.95 * env;
      }
      if (upperMatRef.current) {
        upperMatRef.current.emissive.copy(_impactAccent);
        upperMatRef.current.emissiveIntensity = 0.42 * env;
      }
      if (mainMatRef.current) {
        mainMatRef.current.emissive.copy(_impactAccent);
        mainMatRef.current.emissiveIntensity = 0.18 * env;
      }
      if (shockRingRef.current && shockRingMatRef.current) {
        shockRingRef.current.visible = true;
        const ringScale = 1 + progress * 1.85;
        shockRingRef.current.scale.set(ringScale, ringScale, 1);
        shockRingMatRef.current.color.copy(_impactAccent);
        shockRingMatRef.current.opacity = Math.max(0, (1 - progress) * 0.82);
      }
      if (scanRingRef.current) {
        scanRingRef.current.visible = false;
      }
    } else {
      // Digital glitch effect: quantized slice offsets, scale jitter & emissive flicker
      const env = Math.sin(Math.PI * progress);
      const step = Math.floor(elapsed / 46);
      const seed = spec.seed;

      if (podiumRef.current) {
        podiumRef.current.position.set(
          glitchNoise(step, 1, seed) * 0.14 * env,
          podiumH / 2,
          glitchNoise(step, 2, seed) * 0.14 * env,
        );
      }
      if (awningRef.current) {
        awningRef.current.position.set(
          glitchNoise(step, 3, seed) * 0.52 * env,
          podiumH + 0.08 + glitchNoise(step, 4, seed) * 0.16 * env,
          glitchNoise(step, 5, seed) * 0.38 * env,
        );
        awningRef.current.scale.set(
          1 + Math.abs(glitchNoise(step, 6, seed)) * 0.15 * env,
          1,
          1 - Math.abs(glitchNoise(step, 7, seed)) * 0.08 * env,
        );
      }
      if (mainShaftRef.current) {
        mainShaftRef.current.position.set(
          glitchNoise(step, 8, seed) * 0.46 * env,
          podiumH + mainH / 2 + glitchNoise(step, 9, seed) * 0.3 * env,
          glitchNoise(step, 10, seed) * 0.46 * env,
        );
        mainShaftRef.current.scale.set(
          1 + glitchNoise(step, 11, seed) * 0.12 * env,
          1 + glitchNoise(step, 12, seed) * 0.09 * env,
          1 - glitchNoise(step, 13, seed) * 0.11 * env,
        );
      }
      pilasterRefs.current.forEach((mesh, idx) => {
        if (!mesh) return;
        const [px, pz] = pilasterOffsets[idx];
        mesh.position.set(
          px + glitchNoise(step, 20 + idx, seed) * 0.45 * env,
          podiumH + mainH / 2 + glitchNoise(step, 30 + idx, seed) * 0.35 * env,
          pz + glitchNoise(step, 40 + idx, seed) * 0.45 * env,
        );
      });
      if (upperTierRef.current) {
        upperTierRef.current.position.set(
          glitchNoise(step, 14, seed) * 0.65 * env,
          podiumH + mainH + upperH / 2 + glitchNoise(step, 15, seed) * 0.42 * env,
          glitchNoise(step, 16, seed) * 0.55 * env,
        );
        upperTierRef.current.scale.set(
          1 + glitchNoise(step, 17, seed) * 0.16 * env,
          1,
          1 - glitchNoise(step, 18, seed) * 0.14 * env,
        );
      }
      if (roofGroupRef.current) {
        roofGroupRef.current.position.set(
          glitchNoise(step, 19, seed) * 0.72 * env,
          spec.h + Math.abs(glitchNoise(step, 21, seed)) * 0.68 * env,
          glitchNoise(step, 22, seed) * 0.62 * env,
        );
        roofGroupRef.current.rotation.set(0, glitchNoise(step, 23, seed) * 0.28 * env, 0);
      }

      const flickerColor =
        step % 3 === 0 ? _glitchCyan : step % 3 === 1 ? _glitchViolet : _impactAccent;
      const burst = 0.45 + Math.abs(glitchNoise(step, 50, seed)) * 0.95;

      if (awningMatRef.current) {
        awningMatRef.current.emissive.copy(flickerColor);
        awningMatRef.current.emissiveIntensity = burst * 1.15 * env;
      }
      if (mainMatRef.current) {
        mainMatRef.current.emissive.copy(flickerColor);
        mainMatRef.current.emissiveIntensity = burst * 0.45 * env;
      }
      if (upperMatRef.current) {
        upperMatRef.current.emissive.copy(
          step % 2 === 0 ? _glitchViolet : _glitchCyan,
        );
        upperMatRef.current.emissiveIntensity = burst * 0.75 * env;
      }

      if (shockRingRef.current && shockRingMatRef.current) {
        shockRingRef.current.visible = true;
        const ringScale = 1 + ((progress * 2) % 1) * 1.5;
        shockRingRef.current.scale.set(ringScale, ringScale, 1);
        shockRingMatRef.current.color.copy(flickerColor);
        shockRingMatRef.current.opacity = Math.max(0, env * 0.75);
      }

      if (scanRingRef.current && scanRingMatRef.current) {
        scanRingRef.current.visible = true;
        const scanY = 0.6 + ((progress * 2.4) % 1) * spec.h;
        scanRingRef.current.position.set(
          glitchNoise(step, 60, seed) * 0.25 * env,
          scanY,
          0,
        );
        scanRingMatRef.current.color.copy(flickerColor);
        scanRingMatRef.current.opacity = Math.max(0, env * 0.85);
      }
    }
  });

  const signW = spec.w * 0.86;
  const signH = Math.min(2.7, mainH * 0.46);

  return (
    <group
      position={[x, DISTRICT_PODIUM_ELEVATION, z]}
      onClick={(e) => {
        if (!property) return;
        e.stopPropagation();
        onSelectProperty(property);
      }}
      onPointerOver={(e) => {
        if (!property) return;
        e.stopPropagation();
        document.body.style.cursor = "pointer";
        setHoveredProperty(property);
      }}
      onPointerOut={() => {
        document.body.style.cursor = "auto";
        setHoveredProperty(null);
      }}
    >
      {/* Ground floor retail/lobby podium */}
      <mesh ref={podiumRef} position={[0, podiumH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[spec.w + 0.65, podiumH, spec.d + 0.65]} />
        <meshStandardMaterial color={secondaryColor} roughness={0.62} metalness={0.18} />
      </mesh>

      {/* Entrance awning trim band */}
      <mesh ref={awningRef} position={[0, podiumH + 0.08, 0]} castShadow>
        <boxGeometry args={[spec.w + 0.85, 0.18, spec.d + 0.85]} />
        <meshStandardMaterial
          ref={awningMatRef}
          color={effectiveAccent}
          roughness={0.35}
          metalness={0.6}
        />
      </mesh>

      {/* Main facade shaft + mounted 3D LED Storefront Billboards */}
      <mesh ref={mainShaftRef} position={[0, podiumH + mainH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[spec.w, mainH, spec.d]} />
        <meshStandardMaterial
          ref={mainMatRef}
          map={facadeTex}
          color={primaryColor}
          roughness={0.48}
          metalness={0.22}
        />

        {/* Front (+Z) LED Billboard */}
        <group position={[0, -mainH * 0.08, spec.d / 2 + 0.08]}>
          <mesh>
            <boxGeometry args={[signW + 0.18, signH + 0.16, 0.12]} />
            <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.68} />
          </mesh>
          <mesh position={[0, 0, 0.07]}>
            <planeGeometry args={[signW, signH]} />
            <meshStandardMaterial
              map={activeBillboardTex}
              emissiveMap={activeBillboardTex}
              emissive="#ffffff"
              emissiveIntensity={tenant?.billboardImageUrl ? 0.72 : tenant ? 0.58 : 0.42}
              roughness={0.26}
            />
          </mesh>
        </group>

        {/* Back (-Z) LED Billboard */}
        <group position={[0, -mainH * 0.08, -(spec.d / 2 + 0.08)]} rotation={[0, Math.PI, 0]}>
          <mesh>
            <boxGeometry args={[signW + 0.18, signH + 0.16, 0.12]} />
            <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.68} />
          </mesh>
          <mesh position={[0, 0, 0.07]}>
            <planeGeometry args={[signW, signH]} />
            <meshStandardMaterial
              map={activeBillboardTex}
              emissiveMap={activeBillboardTex}
              emissive="#ffffff"
              emissiveIntensity={tenant?.billboardImageUrl ? 0.72 : tenant ? 0.58 : 0.42}
              roughness={0.26}
            />
          </mesh>
        </group>
      </mesh>

      {/* Vertical corner pilasters for crisp architectural silhouette */}
      {pilasterOffsets.map(([px, pz], idx) => (
        <mesh
          key={`pilaster-${idx}`}
          ref={(el) => {
            pilasterRefs.current[idx] = el;
          }}
          position={[px, podiumH + mainH / 2, pz]}
          castShadow
        >
          <boxGeometry args={[0.36, mainH + 0.15, 0.36]} />
          <meshStandardMaterial color={secondaryColor} roughness={0.38} metalness={0.45} />
        </mesh>
      ))}

      {/* Upper architectural setback tier */}
      <mesh
        ref={upperTierRef}
        position={[0, podiumH + mainH + upperH / 2, 0]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[spec.w * 0.78, upperH, spec.d * 0.78]} />
        <meshStandardMaterial
          ref={upperMatRef}
          map={facadeTex}
          color={secondaryColor}
          roughness={0.42}
          metalness={0.35}
        />
      </mesh>

      {/* Roof crown detail tailored to district */}
      <group ref={roofGroupRef} position={[0, spec.h, 0]}>
        {spec.roofStyle === "spire" && (
          <group>
            <mesh position={[0, 0.45, 0]} castShadow>
              <boxGeometry args={[spec.w * 0.48, 0.9, spec.d * 0.48]} />
              <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.7} />
            </mesh>
            <mesh position={[0, 2.35, 0]} castShadow>
              <cylinderGeometry args={[0.08, 0.18, 3.0, 8]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.25} metalness={0.85} />
            </mesh>
            <mesh position={[0, 3.9, 0]}>
              <sphereGeometry args={[0.2, 10, 10]} />
              <meshStandardMaterial
                color={effectiveAccent}
                emissive={effectiveAccent}
                emissiveIntensity={1.4}
                roughness={0.2}
              />
            </mesh>
          </group>
        )}

        {spec.roofStyle === "crown" && (
          <group>
            <mesh position={[0, 0.32, 0]} castShadow>
              <boxGeometry args={[spec.w * 0.62, 0.64, spec.d * 0.62]} />
              <meshStandardMaterial color="#334155" roughness={0.32} metalness={0.68} />
            </mesh>
            <mesh position={[0, 0.72, 0]}>
              <boxGeometry args={[spec.w * 0.68, 0.16, spec.d * 0.68]} />
              <meshStandardMaterial
                color={effectiveAccent}
                emissive={effectiveAccent}
                emissiveIntensity={0.65}
                roughness={0.28}
                metalness={0.6}
              />
            </mesh>
          </group>
        )}

        {spec.roofStyle === "sawtooth" && (
          <group>
            {[-1.3, 0, 1.3].map((ox, idx) => (
              <mesh key={idx} position={[ox, 0.45, 0]} rotation={[0, 0, 0.28]} castShadow>
                <boxGeometry args={[1.15, 0.9, spec.d * 0.64]} />
                <meshStandardMaterial color="#64748b" roughness={0.4} metalness={0.5} />
              </mesh>
            ))}
            <mesh position={[1.4, 0.9, 1.4]} castShadow>
              <cylinderGeometry args={[0.16, 0.2, 1.4, 8]} />
              <meshStandardMaterial color={effectiveAccent} roughness={0.4} metalness={0.65} />
            </mesh>
          </group>
        )}

        {spec.roofStyle === "terrace" && (
          <group>
            {/* Rooftop garden bed */}
            <mesh position={[0, 0.16, 0]}>
              <boxGeometry args={[spec.w * 0.62, 0.32, spec.d * 0.62]} />
              <meshStandardMaterial color="#4b8c55" roughness={0.85} />
            </mesh>
            {/* Pergola canopy frame */}
            <mesh position={[0, 0.85, 0]} castShadow>
              <boxGeometry args={[spec.w * 0.56, 0.12, spec.d * 0.56]} />
              <meshStandardMaterial color="#b07d4f" roughness={0.7} />
            </mesh>
            <mesh position={[0, 1.0, 0]}>
              <sphereGeometry args={[0.22, 10, 8]} />
              <meshStandardMaterial
                color={effectiveAccent}
                emissive={effectiveAccent}
                emissiveIntensity={0.95}
                roughness={0.3}
              />
            </mesh>
          </group>
        )}
      </group>

      {/* Selected property highlight ring */}
      {isSelected && (
        <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[spec.w * 0.56, spec.w * 0.68, 36]} />
          <meshBasicMaterial color={effectiveAccent} />
        </mesh>
      )}

      {/* Ground impact shockwave ring (shown during dismantle / glitch bursts) */}
      <mesh
        ref={shockRingRef}
        position={[0, 0.08, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
      >
        <ringGeometry args={[spec.w * 0.54, spec.w * 0.72, 32]} />
        <meshBasicMaterial
          ref={shockRingMatRef}
          color={accentColor}
          transparent
          opacity={0.75}
          depthWrite={false}
        />
      </mesh>

      {/* Vertical glitch scanline band (shown during glitch effect) */}
      <mesh ref={scanRingRef} position={[0, 2, 0]} visible={false}>
        <boxGeometry args={[spec.w + 0.95, 0.22, spec.d + 0.95]} />
        <meshBasicMaterial
          ref={scanRingMatRef}
          color="#14f195"
          transparent
          opacity={0.75}
          wireframe
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

export function Districts({
  buildingImpactsRef,
  properties,
  selectedPropertyId,
  onSelectProperty,
}: {
  buildingImpactsRef: React.MutableRefObject<Map<string, ActiveBuildingImpact>>;
  properties: CityProperty[];
  selectedPropertyId: string | null;
  onSelectProperty: (property: CityProperty) => void;
}) {
  const stoneTex = useMemo(() => createPlazaStoneTexture(), []);

  const facadeTextures = useMemo(() => {
    return {
      validator: createFacadeTexture("#94a3b8", "#1e293b", "#7dd3fc", 6, 12, 1),
      defi: createFacadeTexture("#e7e5e4", "#334155", "#fde68a", 6, 12, 2),
      foundry: createFacadeTexture("#a8a29e", "#292524", "#6ee7b7", 5, 9, 3),
      commons: createFacadeTexture("#e5ded6", "#3f3a47", "#d8b4fe", 5, 9, 4),
    };
  }, []);

  const propertyById = useMemo(() => {
    const map = new Map<string, CityProperty>();
    for (const p of properties) {
      map.set(p.id, p);
    }
    return map;
  }, [properties]);

  return (
    <group>
      {DISTRICTS.map((district) => {
        const buildings = DISTRICT_BUILDINGS[district.id];
        const facadeTex = facadeTextures[district.id];

        return (
          <group key={district.id}>
            {/* Rectangular District Block Podium (26 x 26) */}
            <mesh
              position={[district.center.x, DISTRICT_PODIUM_ELEVATION / 2, district.center.z]}
              receiveShadow
              castShadow
            >
              <boxGeometry args={[26, DISTRICT_PODIUM_ELEVATION, 26]} />
              <meshStandardMaterial
                map={stoneTex}
                color={district.courtyardColor}
                roughness={0.78}
              />
            </mesh>

            {/* District courtyard accent ring at center */}
            <mesh
              position={[district.center.x, DISTRICT_PODIUM_ELEVATION + 0.012, district.center.z]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <ringGeometry args={[2.1, 2.55, 32]} />
              <meshStandardMaterial
                color={district.accentColor}
                emissive={district.accentColor}
                emissiveIntensity={0.35}
                roughness={0.35}
                polygonOffset
                polygonOffsetFactor={-1}
              />
            </mesh>

            {/* Courtyard corner planter bollards (clear of central axes) */}
            {[
              [-3.7, -3.7],
              [3.7, -3.7],
              [-3.7, 3.7],
              [3.7, 3.7],
            ].map(([ox, oz], idx) => (
              <group
                key={`d-planter-${district.id}-${idx}`}
                position={[
                  district.center.x + ox,
                  DISTRICT_PODIUM_ELEVATION,
                  district.center.z + oz,
                ]}
              >
                <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
                  <boxGeometry args={[1.25, 0.44, 1.25]} />
                  <meshStandardMaterial color="#64748b" roughness={0.7} />
                </mesh>
                <mesh position={[0, 0.85, 0]} castShadow>
                  <cylinderGeometry args={[0.1, 0.14, 0.9, 6]} />
                  <meshStandardMaterial color="#6e4e37" roughness={0.9} />
                </mesh>
                <mesh position={[0, 1.62, 0]} castShadow>
                  <dodecahedronGeometry args={[0.72, 1]} />
                  <meshStandardMaterial color="#4a935b" roughness={0.8} />
                </mesh>
              </group>
            ))}

            {/* 4 Architectural Buildings per Rectangular District */}
            {buildings.map((b, idx) => {
              const buildingKey = `${district.id as Exclude<DistrictId, "plaza">}:${idx}`;
              const property = propertyById.get(buildingKey);
              return (
                <Building
                  key={`${district.id}-bldg-${idx}`}
                  buildingKey={buildingKey}
                  x={district.center.x + b.dx}
                  z={district.center.z + b.dz}
                  spec={b}
                  primaryColor={district.primaryColor}
                  secondaryColor={district.secondaryColor}
                  accentColor={district.accentColor}
                  facadeTex={facadeTex}
                  property={property}
                  isSelected={selectedPropertyId === buildingKey}
                  buildingImpactsRef={buildingImpactsRef}
                  onSelectProperty={onSelectProperty}
                />
              );
            })}
          </group>
        );
      })}
    </group>
  );
}
