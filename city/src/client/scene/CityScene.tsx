import { useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, PerformanceMonitor } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { getWalkableSurfaceHeight } from "../../shared/cityLayout";
import type {
  AgentId,
  AgentSnapshot,
  CityProperty,
  ClientPresenceState,
  ConfettiBurstEvent,
  Vec3,
  WeatherState,
} from "../../shared/types";
import { AgentsLayer } from "../agents/AgentsLayer";
import { PeerCursors } from "../agents/PeerCursors";
import type { ActiveBuildingImpact } from "../net/useCitySocket";
import { Districts } from "./Districts";
import { CityBlocks } from "./CityBlocks";
import { KioskLots } from "./KioskLots";
import { LightingAndSky } from "./LightingAndSky";
import { PartyAtmosphere } from "./PartyAtmosphere";
import { Plaza } from "./Plaza";
import { Roads } from "./Roads";
import { Terrain } from "./Terrain";
import { TrafficSystem } from "./TrafficSystem";
import { WeatherParticles } from "./WeatherParticles";

export interface CameraFocusTarget {
  id: number;
  position: Vec3;
  target: Vec3;
}

interface CitySceneProps {
  agents: AgentSnapshot[];
  agentsRef: React.MutableRefObject<AgentSnapshot[]>;
  clients: ClientPresenceState[];
  localClientId: string | null;
  weather: WeatherState;
  timeOfDayRef: React.MutableRefObject<number>;
  partyMode: boolean;
  buildingImpactsRef: React.MutableRefObject<Map<string, ActiveBuildingImpact>>;
  confettiBurstsRef: React.MutableRefObject<ConfettiBurstEvent[]>;
  properties: CityProperty[];
  selectedPropertyId: string | null;
  cameraFocus: CameraFocusTarget | null;
  introActive: boolean;
  onSelectAgent: (agentId: AgentId) => void;
  onSelectProperty: (property: CityProperty) => void;
  sendClientState: (
    cameraPosition: Vec3,
    cameraTarget: Vec3,
    cursorWorld: Vec3 | null,
  ) => void;
  onUpdateAudioListener: (
    cameraPos: THREE.Vector3,
    cameraTarget: THREE.Vector3,
    weather: WeatherState,
  ) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

const IS_SOFTWARE_GL = detectSoftwareWebGL();
const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();

const INTRO_ORBIT_CENTER = new THREE.Vector3(0, 4, 0);
const INTRO_ORBIT_RADIUS = 88;

function CameraRigAndSync({
  cameraFocus,
  introActive,
  weather,
  cursorWorldRef,
  sendClientState,
  onUpdateAudioListener,
}: {
  cameraFocus: CameraFocusTarget | null;
  introActive: boolean;
  weather: WeatherState;
  cursorWorldRef: React.MutableRefObject<Vec3 | null>;
  sendClientState: (
    cameraPosition: Vec3,
    cameraTarget: Vec3,
    cursorWorld: Vec3 | null,
  ) => void;
  onUpdateAudioListener: (
    cameraPos: THREE.Vector3,
    cameraTarget: THREE.Vector3,
    weather: WeatherState,
  ) => void;
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const activeTransitionRef = useRef<CameraFocusTarget | null>(null);
  const { camera } = useThree();
  const lastBroadcastRef = useRef(0);
  const introTimeRef = useRef(0);

  useEffect(() => {
    if (cameraFocus) {
      activeTransitionRef.current = cameraFocus;
    }
  }, [cameraFocus]);

  useFrame((_, delta) => {
    const dt = Math.min(0.1, delta);
    const controls = controlsRef.current;
    if (!controls) return;

    if (introActive) {
      // Helicopter flyover: a slow orbit high above the city, no user control.
      introTimeRef.current += dt;
      const t = introTimeRef.current;
      const angle = 0.6 + t * 0.05;
      const height = 46 + Math.sin(t * 0.25) * 4;
      camera.position.set(
        Math.cos(angle) * INTRO_ORBIT_RADIUS,
        height,
        Math.sin(angle) * INTRO_ORBIT_RADIUS,
      );
      controls.target.copy(INTRO_ORBIT_CENTER);
      camera.lookAt(INTRO_ORBIT_CENTER);
      controls.update();
      activeTransitionRef.current = null;
    } else {
      introTimeRef.current = 0;
    }

    const transition = introActive ? null : activeTransitionRef.current;
    if (transition) {
      _desiredPos.set(
        transition.position.x,
        transition.position.y,
        transition.position.z,
      );
      _desiredTarget.set(
        transition.target.x,
        transition.target.y,
        transition.target.z,
      );

      camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredPos.x, 5.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredPos.y, 5.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredPos.z, 5.5, dt);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, _desiredTarget.x, 5.5, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, _desiredTarget.y, 5.5, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, _desiredTarget.z, 5.5, dt);

      controls.update();

      if (
        camera.position.distanceTo(_desiredPos) < 0.25 &&
        controls.target.distanceTo(_desiredTarget) < 0.25
      ) {
        activeTransitionRef.current = null;
      }
    }

    onUpdateAudioListener(camera.position, controls.target, weather);

    const now = performance.now();
    if (now - lastBroadcastRef.current >= 90) {
      lastBroadcastRef.current = now;
      sendClientState(
        {
          x: Number(camera.position.x.toFixed(2)),
          y: Number(camera.position.y.toFixed(2)),
          z: Number(camera.position.z.toFixed(2)),
        },
        {
          x: Number(controls.target.x.toFixed(2)),
          y: Number(controls.target.y.toFixed(2)),
          z: Number(controls.target.z.toFixed(2)),
        },
        cursorWorldRef.current,
      );
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={[0, 2, 0]}
      enabled={!introActive}
      enableDamping={!IS_SOFTWARE_GL}
      dampingFactor={0.07}
      minDistance={14}
      maxDistance={150}
      maxPolarAngle={Math.PI / 2 - 0.06}
      minPolarAngle={0.18}
      onStart={() => {
        activeTransitionRef.current = null;
      }}
    />
  );
}

export function CityScene({
  agents,
  agentsRef,
  clients,
  localClientId,
  weather,
  timeOfDayRef,
  partyMode,
  buildingImpactsRef,
  confettiBurstsRef,
  properties,
  selectedPropertyId,
  cameraFocus,
  introActive,
  onSelectAgent,
  onSelectProperty,
  sendClientState,
  onUpdateAudioListener,
}: CitySceneProps) {
  const cursorWorldRef = useRef<Vec3 | null>(null);
  // Render at up to 1.5x pixel ratio; PerformanceMonitor steps down to 1x when the frame rate drops
  // and back up when it recovers. 2x on a retina screen costs four times the pixels for little gain.
  const [dpr, setDpr] = useState(IS_SOFTWARE_GL ? 1 : Math.min(1.5, window.devicePixelRatio || 1));

  return (
    <div className="viewport-shell">
      <Canvas
        shadows={!IS_SOFTWARE_GL}
        dpr={dpr}
        camera={{ position: [56, 40, 62], fov: 42, near: 0.5, far: 450 }}
        gl={{
          antialias: !IS_SOFTWARE_GL,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", (e) => {
            e.preventDefault();
          });
        }}
      >
        <PerformanceMonitor
          onDecline={() => setDpr(1)}
          onIncline={() => setDpr(IS_SOFTWARE_GL ? 1 : Math.min(1.5, window.devicePixelRatio || 1))}
        />
        <LightingAndSky
          isSoftwareGl={IS_SOFTWARE_GL}
          weather={weather}
          timeOfDayRef={timeOfDayRef}
        />
        <WeatherParticles weather={weather} />
        <Terrain />
        <Roads />
        <TrafficSystem timeOfDayRef={timeOfDayRef} />
        <CityBlocks timeOfDayRef={timeOfDayRef} />
        <Plaza />
        <PartyAtmosphere
          partyMode={partyMode}
          confettiBurstsRef={confettiBurstsRef}
        />
        <Districts
          buildingImpactsRef={buildingImpactsRef}
          properties={properties}
          selectedPropertyId={selectedPropertyId}
          onSelectProperty={onSelectProperty}
        />
        <KioskLots
          properties={properties}
          selectedPropertyId={selectedPropertyId}
          buildingImpactsRef={buildingImpactsRef}
          onSelectProperty={onSelectProperty}
        />

        <AgentsLayer
          agents={agents}
          agentsRef={agentsRef}
          onSelectAgent={onSelectAgent}
        />

        <PeerCursors clients={clients} localClientId={localClientId} />

        {/* Invisible horizontal ground plane to project local client cursor coordinates */}
        <mesh
          position={[0, 0.05, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          onPointerMove={(e) => {
            const p = e.point;
            cursorWorldRef.current = {
              x: Number(p.x.toFixed(2)),
              y: Number(getWalkableSurfaceHeight(p.x, p.z).toFixed(2)),
              z: Number(p.z.toFixed(2)),
            };
          }}
          onPointerOut={() => {
            cursorWorldRef.current = null;
          }}
        >
          <planeGeometry args={[120, 120]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        <CameraRigAndSync
          cameraFocus={cameraFocus}
          introActive={introActive}
          weather={weather}
          cursorWorldRef={cursorWorldRef}
          sendClientState={sendClientState}
          onUpdateAudioListener={onUpdateAudioListener}
        />
      </Canvas>
    </div>
  );
}
