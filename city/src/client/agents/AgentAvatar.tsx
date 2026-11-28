import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type {
  AgentAccessory,
  AgentId,
  AgentMotionState,
  AgentSnapshot,
} from "../../shared/types";
import {
  createAgentLabelTexture,
  createContactShadowTexture,
  createEmojiBadgeTexture,
} from "../scene/textures";

interface AgentAvatarProps {
  agentId: AgentId;
  initialSnapshot: AgentSnapshot;
  agentsRef: React.MutableRefObject<AgentSnapshot[]>;
  onSelectAgent: (agentId: AgentId) => void;
}

function shortestAngleDiff(from: number, to: number): number {
  const diff = (to - from + Math.PI) % (Math.PI * 2);
  return diff < 0 ? diff + Math.PI : diff - Math.PI;
}

function AgentAccessoryMesh({
  accessory,
  color,
  accentColor,
  propellerRef,
}: {
  accessory: AgentAccessory;
  color: string;
  accentColor: string;
  propellerRef: React.RefObject<THREE.Group | null>;
}) {
  switch (accessory) {
    case "crown":
      return (
        <group position={[0, 1.88, 0]}>
          <mesh position={[0, 0.06, 0]} castShadow>
            <cylinderGeometry args={[0.3, 0.26, 0.14, 6]} />
            <meshStandardMaterial
              color="#facc15"
              emissive="#f59e0b"
              emissiveIntensity={0.35}
              roughness={0.25}
              metalness={0.8}
            />
          </mesh>
          {[0, 1, 2, 3, 4].map((i) => {
            const ang = (i / 5) * Math.PI * 2;
            return (
              <mesh
                key={i}
                position={[Math.cos(ang) * 0.24, 0.18, Math.sin(ang) * 0.24]}
                castShadow
              >
                <coneGeometry args={[0.065, 0.16, 4]} />
                <meshStandardMaterial
                  color="#fde047"
                  emissive="#facc15"
                  emissiveIntensity={0.45}
                  roughness={0.2}
                  metalness={0.8}
                />
              </mesh>
            );
          })}
        </group>
      );

    case "antenna":
      return (
        <group position={[0, 1.84, 0]}>
          {[-0.14, 0.14].map((ox, idx) => (
            <group key={idx} position={[ox, 0, -0.02]} rotation={[0, 0, ox > 0 ? -0.18 : 0.18]}>
              <mesh position={[0, 0.18, 0]} castShadow>
                <cylinderGeometry args={[0.025, 0.03, 0.36, 8]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} />
              </mesh>
              <mesh position={[0, 0.38, 0]}>
                <sphereGeometry args={[0.065, 10, 10]} />
                <meshStandardMaterial
                  color={color}
                  emissive={color}
                  emissiveIntensity={1.1}
                />
              </mesh>
            </group>
          ))}
        </group>
      );

    case "hardhat":
      return (
        <group position={[0, 1.82, 0.03]}>
          <mesh position={[0, 0.06, 0]} castShadow>
            <sphereGeometry args={[0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            <meshStandardMaterial color="#facc15" roughness={0.35} metalness={0.2} />
          </mesh>
          <mesh position={[0, 0.02, 0.12]} castShadow>
            <cylinderGeometry args={[0.44, 0.44, 0.05, 16]} />
            <meshStandardMaterial color="#eab308" roughness={0.4} metalness={0.2} />
          </mesh>
        </group>
      );

    case "headphones":
      return (
        <group position={[0, 1.38, 0]}>
          <mesh position={[0, 0.44, 0]} rotation={[0, Math.PI / 2, 0]} castShadow>
            <torusGeometry args={[0.48, 0.055, 8, 20, Math.PI]} />
            <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.6} />
          </mesh>
          {[-0.51, 0.51].map((ox, idx) => (
            <group key={idx} position={[ox, 0, 0]}>
              <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.19, 0.19, 0.12, 14]} />
                <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.7} />
              </mesh>
              <mesh position={[ox > 0 ? 0.065 : -0.065, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.12, 0.12, 0.02, 14]} />
                <meshStandardMaterial
                  color={color}
                  emissive={color}
                  emissiveIntensity={1.1}
                />
              </mesh>
            </group>
          ))}
        </group>
      );

    case "partyhat":
      return (
        <group position={[0, 1.85, 0]} rotation={[-0.08, 0, 0.12]}>
          <mesh position={[0, 0.28, 0]} castShadow>
            <coneGeometry args={[0.3, 0.6, 14]} />
            <meshStandardMaterial
              color="#fb7185"
              emissive="#be123c"
              emissiveIntensity={0.28}
              roughness={0.35}
            />
          </mesh>
          <mesh position={[0, 0.16, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.23, 0.03, 8, 16]} />
            <meshStandardMaterial
              color="#facc15"
              emissive="#facc15"
              emissiveIntensity={0.6}
            />
          </mesh>
          <mesh position={[0, 0.6, 0]}>
            <sphereGeometry args={[0.09, 10, 10]} />
            <meshStandardMaterial
              color="#14f195"
              emissive="#14f195"
              emissiveIntensity={0.9}
            />
          </mesh>
        </group>
      );

    case "sunglasses":
      return (
        <group position={[0, 1.48, 0.04]}>
          {/* Pixel shades frame + glowing cyan fin */}
          <mesh position={[-0.14, -0.14, 0.45]}>
            <boxGeometry args={[0.22, 0.12, 0.04]} />
            <meshStandardMaterial
              color="#22d3ee"
              emissive="#22d3ee"
              emissiveIntensity={0.85}
              roughness={0.15}
            />
          </mesh>
          <mesh position={[0.14, -0.14, 0.45]}>
            <boxGeometry args={[0.22, 0.12, 0.04]} />
            <meshStandardMaterial
              color="#22d3ee"
              emissive="#22d3ee"
              emissiveIntensity={0.85}
              roughness={0.15}
            />
          </mesh>
          <mesh position={[0, 0.44, -0.04]} castShadow>
            <boxGeometry args={[0.1, 0.24, 0.44]} />
            <meshStandardMaterial
              color={color}
              emissive={color}
              emissiveIntensity={0.75}
              roughness={0.25}
            />
          </mesh>
        </group>
      );

    case "propeller":
      return (
        <group position={[0, 1.84, 0]}>
          <mesh position={[0, 0.04, 0]} castShadow>
            <sphereGeometry args={[0.38, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
            <meshStandardMaterial color={accentColor} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.22, 0]}>
            <cylinderGeometry args={[0.03, 0.03, 0.14, 8]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.75} roughness={0.25} />
          </mesh>
          <group ref={propellerRef} position={[0, 0.3, 0]}>
            <mesh>
              <boxGeometry args={[0.66, 0.03, 0.1]} />
              <meshStandardMaterial
                color="#14f195"
                emissive="#14f195"
                emissiveIntensity={0.65}
              />
            </mesh>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <boxGeometry args={[0.66, 0.03, 0.1]} />
              <meshStandardMaterial
                color="#fb7185"
                emissive="#fb7185"
                emissiveIntensity={0.65}
              />
            </mesh>
          </group>
        </group>
      );

    case "kitty":
      return (
        <group position={[0, 1.82, 0]}>
          <mesh position={[0, 0.03, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.42, 0.035, 8, 18, Math.PI]} />
            <meshStandardMaterial color="#0f172a" roughness={0.4} />
          </mesh>
          {[-0.24, 0.24].map((ox, idx) => (
            <group key={idx} position={[ox, 0.12, 0]} rotation={[0, 0, ox > 0 ? -0.25 : 0.25]}>
              <mesh castShadow>
                <coneGeometry args={[0.14, 0.26, 4]} />
                <meshStandardMaterial
                  color={color}
                  emissive={color}
                  emissiveIntensity={0.4}
                  roughness={0.35}
                />
              </mesh>
            </group>
          ))}
        </group>
      );
  }
}

export function AgentAvatar({
  agentId,
  initialSnapshot,
  agentsRef,
  onSelectAgent,
}: AgentAvatarProps) {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Mesh>(null);
  const rightArmRef = useRef<THREE.Mesh>(null);
  const propellerRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const labelRef = useRef<THREE.Sprite>(null);
  const emojiRef = useRef<THREE.Sprite>(null);
  const emojiMatRef = useRef<THREE.SpriteMaterial>(null);
  const lastStateRef = useRef<AgentMotionState>(initialSnapshot.state);

  const smoothState = useRef({
    x: initialSnapshot.position.x,
    y: initialSnapshot.position.y,
    z: initialSnapshot.position.z,
    yaw: initialSnapshot.yaw,
    walkPhase: 0,
    dancePhase: initialSnapshot.name.length * 0.9,
    idlePhase: initialSnapshot.name.length * 1.3,
    initialized: false,
  });

  const labelTexture = useMemo(
    () => createAgentLabelTexture(initialSnapshot.name, initialSnapshot.color),
    [initialSnapshot.name, initialSnapshot.color],
  );

  const shadowTexture = useMemo(() => createContactShadowTexture(), []);

  const emojiTextures = useMemo<Record<AgentMotionState, THREE.CanvasTexture>>(
    () => ({
      working: createEmojiBadgeTexture("✨", "#facc15"),
      idle: createEmojiBadgeTexture("💤", "#94a3b8"),
      walking: createEmojiBadgeTexture("🚶", initialSnapshot.color),
      dancing: createEmojiBadgeTexture("🎉", "#fb7185"),
    }),
    [initialSnapshot.color],
  );

  useEffect(() => {
    return () => {
      labelTexture.dispose();
      shadowTexture.dispose();
      emojiTextures.working.dispose();
      emojiTextures.idle.dispose();
      emojiTextures.walking.dispose();
      emojiTextures.dancing.dispose();
    };
  }, [labelTexture, shadowTexture, emojiTextures]);

  useFrame((_, delta) => {
    const dt = Math.min(0.1, delta);
    const snap = agentsRef.current.find((a) => a.id === agentId);
    const root = rootRef.current;
    const body = bodyRef.current;
    if (!snap || !root || !body) return;

    const s = smoothState.current;
    if (!s.initialized) {
      s.x = snap.position.x;
      s.y = snap.position.y;
      s.z = snap.position.z;
      s.yaw = snap.yaw;
      s.initialized = true;
    } else {
      // Smoothly track authoritative server coordinates without client-side simulation
      s.x = THREE.MathUtils.damp(s.x, snap.position.x, 14, dt);
      s.y = THREE.MathUtils.damp(s.y, snap.position.y, 14, dt);
      s.z = THREE.MathUtils.damp(s.z, snap.position.z, 14, dt);
      const yawDiff = shortestAngleDiff(s.yaw, snap.yaw);
      s.yaw += yawDiff * (1 - Math.exp(-12 * dt));
    }

    root.position.set(s.x, s.y, s.z);

    s.idlePhase += dt * 2.5;
    if (propellerRef.current) {
      const spinSpeed =
        snap.state === "dancing" ? 16 : snap.state === "walking" ? 11 : 4.5;
      propellerRef.current.rotation.y += dt * spinSpeed;
    }

    if (snap.state === "walking") {
      s.walkPhase += dt * 9.5;
      const bounce = Math.abs(Math.sin(s.walkPhase)) * 0.15;
      const strideRoll = Math.sin(s.walkPhase) * 0.07;

      body.position.y = bounce;
      body.rotation.set(0.09, s.yaw, strideRoll);
      body.scale.set(1, 1, 1);

      if (leftArmRef.current && rightArmRef.current) {
        const swing = Math.sin(s.walkPhase) * 0.55;
        leftArmRef.current.rotation.set(swing, 0, 0.15);
        rightArmRef.current.rotation.set(-swing, 0, -0.15);
      }

      if (ringRef.current) {
        const ringScale = 1 + Math.sin(s.walkPhase * 2) * 0.05;
        ringRef.current.scale.set(ringScale, ringScale, 1);
      }
    } else if (snap.state === "dancing") {
      s.dancePhase += dt * 7.2;
      const hop = Math.abs(Math.sin(s.dancePhase)) * 0.25;
      const grooveTilt = Math.sin(s.dancePhase * 0.5) * 0.16;
      const grooveSpin = Math.sin(s.dancePhase * 0.5) * 0.42;
      const squash = 1 + Math.cos(s.dancePhase * 2) * 0.045;

      body.position.y = hop;
      body.rotation.set(0.06 * Math.sin(s.dancePhase), s.yaw + grooveSpin, grooveTilt);
      body.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));

      if (leftArmRef.current && rightArmRef.current) {
        const pumpA = -1.65 + Math.sin(s.dancePhase * 2) * 0.55;
        const pumpB = -1.65 - Math.sin(s.dancePhase * 2) * 0.55;
        leftArmRef.current.rotation.set(pumpA, 0, 0.42);
        rightArmRef.current.rotation.set(pumpB, 0, -0.42);
      }

      if (ringRef.current) {
        const ringScale = 1.06 + Math.sin(s.dancePhase * 2) * 0.12;
        ringRef.current.scale.set(ringScale, ringScale, 1);
      }
    } else if (snap.state === "working") {
      const focusPulse = Math.sin(s.idlePhase * 1.6) * 0.04;
      const scanYaw = Math.sin(s.idlePhase * 1.05) * 0.14;
      const stretchY = 1 + Math.sin(s.idlePhase * 1.6) * 0.025;

      body.position.y = Math.max(0, focusPulse);
      body.rotation.set(0.05, s.yaw + scanYaw, 0);
      body.scale.set(1, stretchY, 1);

      if (leftArmRef.current && rightArmRef.current) {
        const tap = Math.sin(s.idlePhase * 3.8) * 0.18;
        leftArmRef.current.rotation.set(-0.55 + tap, 0, 0.18);
        rightArmRef.current.rotation.set(-0.55 - tap, 0, -0.18);
      }

      if (ringRef.current) {
        const ringScale = 1 + Math.sin(s.idlePhase * 1.4) * 0.055;
        ringRef.current.scale.set(ringScale, ringScale, 1);
      }
    } else {
      const breath = Math.sin(s.idlePhase * 0.75) * 0.03;
      const sway = Math.sin(s.idlePhase * 0.4) * 0.035;
      const stretchY = 1 + Math.sin(s.idlePhase * 0.75) * 0.015;

      body.position.y = Math.max(0, breath);
      body.rotation.set(0, s.yaw + sway, 0);
      body.scale.set(1, stretchY, 1);

      if (leftArmRef.current && rightArmRef.current) {
        leftArmRef.current.rotation.set(0.06, 0, 0.16);
        rightArmRef.current.rotation.set(-0.06, 0, -0.16);
      }

      if (ringRef.current) {
        const ringScale = 1 + Math.sin(s.idlePhase * 0.7) * 0.035;
        ringRef.current.scale.set(ringScale, ringScale, 1);
      }
    }

    if (labelRef.current) {
      labelRef.current.position.y = 2.75 + body.position.y * 0.5;
    }

    if (emojiMatRef.current && snap.state !== lastStateRef.current) {
      lastStateRef.current = snap.state;
      emojiMatRef.current.map = emojiTextures[snap.state];
      emojiMatRef.current.needsUpdate = true;
    }

    if (emojiRef.current) {
      if (snap.state === "dancing") {
        const jump = Math.abs(Math.sin(s.dancePhase)) * 0.18;
        const pulse = 0.92 + Math.sin(s.dancePhase * 2) * 0.09;
        emojiRef.current.position.set(
          Math.sin(s.dancePhase * 0.5) * 0.1,
          3.65 + jump + body.position.y * 0.4,
          0,
        );
        emojiRef.current.scale.set(pulse, pulse, 1);
      } else if (snap.state === "working") {
        const bob = Math.sin(s.idlePhase * 1.45) * 0.11;
        const pulse = 0.86 + Math.sin(s.idlePhase * 2.2) * 0.065;
        emojiRef.current.position.set(0, 3.62 + bob + body.position.y * 0.5, 0);
        emojiRef.current.scale.set(pulse, pulse, 1);
      } else if (snap.state === "idle") {
        const driftX = Math.sin(s.idlePhase * 0.55) * 0.07;
        const floatY = Math.sin(s.idlePhase * 0.75) * 0.085;
        const breatheScale = 0.82 + Math.sin(s.idlePhase * 0.75) * 0.03;
        emojiRef.current.position.set(driftX, 3.6 + floatY + body.position.y * 0.5, 0);
        emojiRef.current.scale.set(breatheScale, breatheScale, 1);
      } else {
        emojiRef.current.position.set(0, 3.62 + body.position.y * 0.65, 0);
        emojiRef.current.scale.set(0.84, 0.84, 1);
      }
    }
  });

  return (
    <group
      ref={rootRef}
      position={[
        initialSnapshot.position.x,
        initialSnapshot.position.y,
        initialSnapshot.position.z,
      ]}
      onClick={(e) => {
        e.stopPropagation();
        onSelectAgent(agentId);
      }}
    >
      {/* Grounded contact shadow */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.65, 1.65]} />
        <meshBasicMaterial
          map={shadowTexture}
          transparent
          depthWrite={false}
          opacity={0.75}
        />
      </mesh>

      {/* Distinct colored ground ring */}
      <mesh ref={ringRef} position={[0, 0.026, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.6, 0.72, 32]} />
        <meshStandardMaterial
          color={initialSnapshot.color}
          emissive={initialSnapshot.color}
          emissiveIntensity={0.45}
          roughness={0.35}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </mesh>

      {/* Articulated capsule avatar body + waving arms + distinct headgear */}
      <group ref={bodyRef}>
        {/* Primary capsule body */}
        <mesh position={[0, 0.94, 0]} castShadow receiveShadow>
          <capsuleGeometry args={[0.48, 0.92, 10, 20]} />
          <meshStandardMaterial
            color={initialSnapshot.color}
            roughness={0.36}
            metalness={0.14}
          />
        </mesh>

        {/* Shoulder/belt collar accent */}
        <mesh position={[0, 0.92, 0]} castShadow>
          <cylinderGeometry args={[0.495, 0.495, 0.14, 20]} />
          <meshStandardMaterial
            color={initialSnapshot.accentColor}
            roughness={0.42}
            metalness={0.35}
          />
        </mesh>

        {/* Expressive stubby left & right arms */}
        <mesh ref={leftArmRef} position={[-0.56, 0.96, 0]} castShadow>
          <capsuleGeometry args={[0.11, 0.34, 6, 10]} />
          <meshStandardMaterial
            color={initialSnapshot.accentColor}
            roughness={0.38}
            metalness={0.22}
          />
        </mesh>
        <mesh ref={rightArmRef} position={[0.56, 0.96, 0]} castShadow>
          <capsuleGeometry args={[0.11, 0.34, 6, 10]} />
          <meshStandardMaterial
            color={initialSnapshot.accentColor}
            roughness={0.38}
            metalness={0.22}
          />
        </mesh>

        {/* Forward-facing dark visor */}
        <mesh position={[0, 1.32, 0.34]} castShadow>
          <boxGeometry args={[0.56, 0.22, 0.26]} />
          <meshStandardMaterial
            color="#0f172a"
            roughness={0.15}
            metalness={0.85}
          />
        </mesh>

        {/* Subtle glowing visor eye bar */}
        <mesh position={[0, 1.32, 0.475]}>
          <boxGeometry args={[0.38, 0.06, 0.02]} />
          <meshStandardMaterial
            color="#ffffff"
            emissive={initialSnapshot.color}
            emissiveIntensity={1.2}
            roughness={0.2}
          />
        </mesh>

        {/* Signature character accessory */}
        <AgentAccessoryMesh
          accessory={initialSnapshot.accessory}
          color={initialSnapshot.color}
          accentColor={initialSnapshot.accentColor}
          propellerRef={propellerRef}
        />
      </group>

      {/* Crisp floating name label */}
      {/* The walking citizens are simulated and have no wallets, so they carry no name or status badge:
          only storefronts and on-chain purchases are labelled in the city. */}
      <sprite ref={labelRef} position={[0, 2.75, 0]} scale={[3.0, 0.9, 1]} visible={false}>
        <spriteMaterial map={labelTexture} transparent depthTest={false} />
      </sprite>

      {/* Dynamic floating state emoji indicator */}
      <sprite ref={emojiRef} position={[0, 3.62, 0]} scale={[0.85, 0.85, 1]} visible={false}>
        <spriteMaterial
          ref={emojiMatRef}
          map={emojiTextures[initialSnapshot.state]}
          transparent
          depthTest={false}
        />
      </sprite>
    </group>
  );
}
