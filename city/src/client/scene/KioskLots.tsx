import { useEffect, useMemo, useRef } from "react";
import { setHoveredProperty } from "./hoverStore";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  DISTRICTS,
  KIOSK_LOTS,
  ROAD_ELEVATION,
} from "../../shared/cityLayout";
import type { CityProperty } from "../../shared/types";
import type { ActiveBuildingImpact } from "../net/useCitySocket";
import { createBillboardTexture } from "./textures";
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

function KioskLot({
  property,
  isSelected,
  buildingImpactsRef,
  onSelectProperty,
}: {
  property: CityProperty;
  isSelected: boolean;
  buildingImpactsRef: React.MutableRefObject<Map<string, ActiveBuildingImpact>>;
  onSelectProperty: (property: CityProperty) => void;
}) {
  const tenant = property.tenant;
  const districtAccent =
    DISTRICTS.find((d) => d.id === property.districtId)?.accentColor ?? "#38bdf8";
  const accentColor = tenant?.brandColor ?? districtAccent;
  const w = property.size.w;
  const d = property.size.d;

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
      property.name,
      `${property.rentEstimate} · Click to lease`,
      "#38bdf8",
      false,
    );
  }, [
    tenant,
    property.name,
    property.rentEstimate,
  ]);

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

  const padRef = useRef<THREE.Mesh>(null);
  const coreRef = useRef<THREE.Mesh>(null);
  const coreMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const canopyRef = useRef<THREE.Group>(null);
  const canopyTrimMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const signGroupRef = useRef<THREE.Group>(null);
  const shockRingRef = useRef<THREE.Mesh>(null);
  const shockRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const wasAnimatingRef = useRef(false);

  const resetKioskRest = () => {
    if (padRef.current) {
      padRef.current.position.set(0, 0.08, 0);
      padRef.current.rotation.set(0, 0, 0);
    }
    if (coreRef.current) {
      coreRef.current.position.set(0, 0.86, 0);
      coreRef.current.rotation.set(0, 0, 0);
      coreRef.current.scale.set(1, 1, 1);
    }
    if (canopyRef.current) {
      canopyRef.current.position.set(0, 2.38, 0);
      canopyRef.current.rotation.set(0, 0, 0);
      canopyRef.current.scale.set(1, 1, 1);
    }
    if (signGroupRef.current) {
      signGroupRef.current.position.set(0, tenant ? 3.6 : 1.78, 0);
      signGroupRef.current.rotation.set(0, 0, 0);
      signGroupRef.current.scale.set(1, 1, 1);
    }
    if (coreMatRef.current) {
      coreMatRef.current.emissive.copy(_black);
      coreMatRef.current.emissiveIntensity = 0;
    }
    if (canopyTrimMatRef.current) {
      canopyTrimMatRef.current.emissive.set(accentColor);
      canopyTrimMatRef.current.emissiveIntensity = 0.45;
    }
    if (shockRingRef.current) {
      shockRingRef.current.visible = false;
      shockRingRef.current.scale.set(1, 1, 1);
    }
  };

  useFrame(() => {
    const active = buildingImpactsRef.current.get(property.id);
    if (!active) {
      if (wasAnimatingRef.current) {
        resetKioskRest();
        wasAnimatingRef.current = false;
      }
      return;
    }

    const elapsed = performance.now() - active.localStartedAt;
    const progress = elapsed / active.impact.durationMs;
    if (progress >= 1) {
      buildingImpactsRef.current.delete(property.id);
      resetKioskRest();
      wasAnimatingRef.current = false;
      return;
    }

    wasAnimatingRef.current = true;
    _impactAccent.set(active.impact.accentColor);
    const seed = property.buildingIndex + 101;

    if (active.impact.effect === "dismantle") {
      const env = dismantleEnvelope(progress);
      if (coreRef.current) {
        coreRef.current.position.set(0, 0.86 + 0.85 * env, 0);
        coreRef.current.rotation.set(0, 0.25 * env, 0);
      }
      if (canopyRef.current) {
        canopyRef.current.position.set(0, 2.38 + 2.05 * env, 0);
        canopyRef.current.rotation.set(0, -0.35 * env, 0);
        canopyRef.current.scale.set(1 + 0.08 * env, 1, 1 + 0.08 * env);
      }
      if (signGroupRef.current) {
        signGroupRef.current.position.set(0, (tenant ? 3.6 : 1.78) + 3.1 * env, 0);
        signGroupRef.current.rotation.set(0, 0.65 * env, 0);
      }
      if (coreMatRef.current) {
        coreMatRef.current.emissive.copy(_impactAccent);
        coreMatRef.current.emissiveIntensity = 0.55 * env;
      }
      if (canopyTrimMatRef.current) {
        canopyTrimMatRef.current.emissive.copy(_impactAccent);
        canopyTrimMatRef.current.emissiveIntensity = 0.45 + 0.9 * env;
      }
      if (shockRingRef.current && shockRingMatRef.current) {
        shockRingRef.current.visible = true;
        const ringScale = 1 + progress * 1.9;
        shockRingRef.current.scale.set(ringScale, ringScale, 1);
        shockRingMatRef.current.color.copy(_impactAccent);
        shockRingMatRef.current.opacity = Math.max(0, (1 - progress) * 0.85);
      }
    } else {
      const env = Math.sin(Math.PI * progress);
      const step = Math.floor(elapsed / 46);
      const flickerColor =
        step % 3 === 0 ? _glitchCyan : step % 3 === 1 ? _glitchViolet : _impactAccent;

      if (coreRef.current) {
        coreRef.current.position.set(
          glitchNoise(step, 1, seed) * 0.34 * env,
          0.86 + glitchNoise(step, 2, seed) * 0.18 * env,
          glitchNoise(step, 3, seed) * 0.34 * env,
        );
      }
      if (canopyRef.current) {
        canopyRef.current.position.set(
          glitchNoise(step, 4, seed) * 0.44 * env,
          2.38 + glitchNoise(step, 5, seed) * 0.25 * env,
          glitchNoise(step, 6, seed) * 0.44 * env,
        );
      }
      if (signGroupRef.current) {
        signGroupRef.current.position.set(
          glitchNoise(step, 7, seed) * 0.52 * env,
          (tenant ? 3.6 : 1.78) + Math.abs(glitchNoise(step, 8, seed)) * 0.45 * env,
          glitchNoise(step, 9, seed) * 0.42 * env,
        );
        signGroupRef.current.rotation.set(0, glitchNoise(step, 10, seed) * 0.24 * env, 0);
      }
      if (coreMatRef.current) {
        coreMatRef.current.emissive.copy(flickerColor);
        coreMatRef.current.emissiveIntensity = 0.65 * env;
      }
      if (canopyTrimMatRef.current) {
        canopyTrimMatRef.current.emissive.copy(flickerColor);
        canopyTrimMatRef.current.emissiveIntensity = 1.15 * env;
      }
      if (shockRingRef.current && shockRingMatRef.current) {
        shockRingRef.current.visible = true;
        const ringScale = 1 + ((progress * 2) % 1) * 1.5;
        shockRingRef.current.scale.set(ringScale, ringScale, 1);
        shockRingMatRef.current.color.copy(flickerColor);
        shockRingMatRef.current.opacity = Math.max(0, env * 0.8);
      }
    }
  });

  const signWidth = tenant ? 3.85 : 3.2;
  const signHeight = tenant ? 1.98 : 1.0;

  return (
    <group
      position={[property.position.x, ROAD_ELEVATION, property.position.z]}
      onClick={(e) => {
        e.stopPropagation();
        onSelectProperty(property);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = "pointer";
        setHoveredProperty(property);
      }}
      onPointerOut={() => {
        document.body.style.cursor = "auto";
        setHoveredProperty(null);
      }}
    >
      {/* Avenue concrete foundation pad */}
      <mesh ref={padRef} position={[0, 0.08, 0]} receiveShadow castShadow>
        <boxGeometry args={[w + 0.5, 0.16, d + 0.5]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.76} />
      </mesh>

      {/* Pad perimeter trim */}
      <mesh position={[0, 0.168, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[w * 0.46, w * 0.51, 4]} />
        <meshStandardMaterial
          color={accentColor}
          emissive={accentColor}
          emissiveIntensity={tenant ? 0.35 : 0.2}
          roughness={0.4}
        />
      </mesh>

      {tenant ? (
        <>
          {/* Leased Storefront Kiosk Counter Core */}
          <mesh ref={coreRef} position={[0, 0.86, 0]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.68, 1.38, d * 0.68]} />
            <meshStandardMaterial
              ref={coreMatRef}
              color="#1e293b"
              roughness={0.42}
              metalness={0.38}
            />
          </mesh>

          {/* Illuminated Canopy Roof + Brand Fascia */}
          <group ref={canopyRef} position={[0, 2.38, 0]}>
            {[
              [-w * 0.32, -d * 0.32],
              [w * 0.32, -d * 0.32],
              [-w * 0.32, d * 0.32],
              [w * 0.32, d * 0.32],
            ].map(([px, pz], idx) => (
              <mesh key={`kiosk-post-${idx}`} position={[px, -0.78, pz]} castShadow>
                <cylinderGeometry args={[0.07, 0.08, 1.56, 8]} />
                <meshStandardMaterial color="#64748b" roughness={0.35} metalness={0.65} />
              </mesh>
            ))}

            <mesh castShadow receiveShadow>
              <boxGeometry args={[w * 0.92, 0.24, d * 0.92]} />
              <meshStandardMaterial color="#334155" roughness={0.38} metalness={0.55} />
            </mesh>

            <mesh position={[0, -0.06, 0]}>
              <boxGeometry args={[w * 0.96, 0.1, d * 0.96]} />
              <meshStandardMaterial
                ref={canopyTrimMatRef}
                color={accentColor}
                emissive={accentColor}
                emissiveIntensity={0.45}
                roughness={0.28}
                metalness={0.5}
              />
            </mesh>
          </group>

          {/* Double-sided Rooftop Storefront LED Marquee */}
          <group ref={signGroupRef} position={[0, 3.6, 0]}>
            <mesh castShadow>
              <boxGeometry args={[signWidth + 0.16, signHeight + 0.16, 0.18]} />
              <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.7} />
            </mesh>
            <mesh position={[0, 0, 0.1]}>
              <planeGeometry args={[signWidth, signHeight]} />
              <meshStandardMaterial
                map={activeBillboardTex}
                emissiveMap={activeBillboardTex}
                emissive="#ffffff"
                emissiveIntensity={tenant.billboardImageUrl ? 0.74 : 0.62}
                roughness={0.25}
              />
            </mesh>
            <mesh position={[0, 0, -0.1]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[signWidth, signHeight]} />
              <meshStandardMaterial
                map={activeBillboardTex}
                emissiveMap={activeBillboardTex}
                emissive="#ffffff"
                emissiveIntensity={tenant.billboardImageUrl ? 0.74 : 0.62}
                roughness={0.25}
              />
            </mesh>
          </group>
        </>
      ) : (
        <>
          {/* Vacant Pad Corner Bollards */}
          {[
            [-w * 0.42, -d * 0.42],
            [w * 0.42, -d * 0.42],
            [-w * 0.42, d * 0.42],
            [w * 0.42, d * 0.42],
          ].map(([bx, bz], idx) => (
            <group key={`vacant-bollard-${idx}`} position={[bx, 0.16, bz]}>
              <mesh position={[0, 0.28, 0]} castShadow>
                <cylinderGeometry args={[0.09, 0.11, 0.56, 8]} />
                <meshStandardMaterial color="#475569" roughness={0.45} metalness={0.55} />
              </mesh>
              <mesh position={[0, 0.58, 0]}>
                <sphereGeometry args={[0.09, 8, 8]} />
                <meshStandardMaterial
                  color="#38bdf8"
                  emissive="#38bdf8"
                  emissiveIntensity={0.75}
                />
              </mesh>
            </group>
          ))}

          {/* Blueprint pad outline */}
          <mesh position={[0, 0.17, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[w * 0.72, d * 0.72]} />
            <meshStandardMaterial color="#0f172a" roughness={0.9} transparent opacity={0.18} />
          </mesh>

          {/* Pylon Post + Double-sided FOR LEASE LED Sign */}
          <mesh position={[0, 0.85, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.14, 1.4, 8]} />
            <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.65} />
          </mesh>

          <group ref={signGroupRef} position={[0, 1.78, 0]}>
            <mesh castShadow>
              <boxGeometry args={[signWidth + 0.14, signHeight + 0.14, 0.16]} />
              <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.65} />
            </mesh>
            <mesh position={[0, 0, 0.09]}>
              <planeGeometry args={[signWidth, signHeight]} />
              <meshStandardMaterial
                map={billboardTex}
                emissiveMap={billboardTex}
                emissive="#ffffff"
                emissiveIntensity={0.55}
                roughness={0.28}
              />
            </mesh>
            <mesh position={[0, 0, -0.09]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[signWidth, signHeight]} />
              <meshStandardMaterial
                map={billboardTex}
                emissiveMap={billboardTex}
                emissive="#ffffff"
                emissiveIntensity={0.55}
                roughness={0.28}
              />
            </mesh>
          </group>
        </>
      )}

      {/* Selected Property Ground Ring */}
      {isSelected && (
        <mesh position={[0, 0.19, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[w * 0.58, w * 0.67, 32]} />
          <meshBasicMaterial color={accentColor} />
        </mesh>
      )}

      {/* Impact Shockwave Ring */}
      <mesh
        ref={shockRingRef}
        position={[0, 0.2, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
      >
        <ringGeometry args={[w * 0.48, w * 0.64, 32]} />
        <meshBasicMaterial
          ref={shockRingMatRef}
          color={accentColor}
          transparent
          opacity={0.8}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

export function KioskLots({
  properties,
  selectedPropertyId,
  buildingImpactsRef,
  onSelectProperty,
}: {
  properties: CityProperty[];
  selectedPropertyId: string | null;
  buildingImpactsRef: React.MutableRefObject<Map<string, ActiveBuildingImpact>>;
  onSelectProperty: (property: CityProperty) => void;
}) {
  const kioskProperties = useMemo(() => {
    const fromServer = properties.filter((p) => p.kind === "kiosk");
    if (fromServer.length > 0) return fromServer;
    // Fallback placeholders while socket connects
    return KIOSK_LOTS.map(
      (lot): CityProperty => ({
        id: lot.id,
        kind: "kiosk",
        districtId: lot.districtId,
        buildingIndex: lot.buildingIndex,
        name: lot.name,
        tierLabel: "Boulevard Kiosk Pad",
        rentEstimate: lot.rentEstimate,
        plotId: 0, // placeholder until the server sends real plot ids
        position: { x: lot.x, z: lot.z },
        size: { w: lot.w, d: lot.d, h: lot.h },
        tenant: null,
      }),
    );
  }, [properties]);

  return (
    <group>
      {kioskProperties.map((prop) => (
        <KioskLot
          key={prop.id}
          property={prop}
          isSelected={selectedPropertyId === prop.id}
          buildingImpactsRef={buildingImpactsRef}
          onSelectProperty={onSelectProperty}
        />
      ))}
    </group>
  );
}
