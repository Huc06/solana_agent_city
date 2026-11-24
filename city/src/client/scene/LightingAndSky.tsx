import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { WeatherState } from "../../shared/types";

interface LightingAndSkyProps {
  isSoftwareGl: boolean;
  weather: WeatherState;
  timeOfDayRef: React.MutableRefObject<number>;
}

interface DayPhasePalette {
  skyTop: THREE.Color;
  skyMid: THREE.Color;
  skyHorizon: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  keyColor: THREE.Color;
  keyIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  envIntensity: number;
}

const NIGHT_PALETTE: DayPhasePalette = {
  skyTop: new THREE.Color("#070d1c"),
  skyMid: new THREE.Color("#101e36"),
  skyHorizon: new THREE.Color("#1a2b46"),
  hemiSky: new THREE.Color("#334c78"),
  hemiGround: new THREE.Color("#141a24"),
  hemiIntensity: 0.52,
  keyColor: new THREE.Color("#9ab9eb"),
  keyIntensity: 0.65,
  rimColor: new THREE.Color("#3b5582"),
  rimIntensity: 0.3,
  envIntensity: 0.24,
};

const TWILIGHT_PALETTE: DayPhasePalette = {
  skyTop: new THREE.Color("#2b4b7a"),
  skyMid: new THREE.Color("#cf7d69"),
  skyHorizon: new THREE.Color("#f0b27a"),
  hemiSky: new THREE.Color("#efb495"),
  hemiGround: new THREE.Color("#3e434f"),
  hemiIntensity: 0.74,
  keyColor: new THREE.Color("#ff9e66"),
  keyIntensity: 1.4,
  rimColor: new THREE.Color("#88a8dc"),
  rimIntensity: 0.45,
  envIntensity: 0.46,
};

const DAY_PALETTE: DayPhasePalette = {
  skyTop: new THREE.Color("#639fd6"),
  skyMid: new THREE.Color("#b4d5ea"),
  skyHorizon: new THREE.Color("#d8e6f0"),
  hemiSky: new THREE.Color("#cce5ff"),
  hemiGround: new THREE.Color("#5c6654"),
  hemiIntensity: 0.92,
  keyColor: new THREE.Color("#fff3de"),
  keyIntensity: 2.1,
  rimColor: new THREE.Color("#9bc4f2"),
  rimIntensity: 0.55,
  envIntensity: 0.66,
};

const RAIN_SKY_TARGET = new THREE.Color("#607388");
const SNOW_SKY_TARGET = new THREE.Color("#cad9e6");
const NIGHT_STORM_TARGET = new THREE.Color("#141e2c");

// Reusable scratch colors to avoid per-frame GC allocations
const _skyTop = new THREE.Color();
const _skyMid = new THREE.Color();
const _skyHorizon = new THREE.Color();
const _hemiSky = new THREE.Color();
const _hemiGround = new THREE.Color();
const _keyColor = new THREE.Color();
const _rimColor = new THREE.Color();
const _stormTint = new THREE.Color();

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function LightingAndSky({
  isSoftwareGl,
  weather,
  timeOfDayRef,
}: LightingAndSkyProps) {
  const { gl, scene } = useThree();

  const bgColorRef = useRef<THREE.Color>(null);
  const fogRef = useRef<THREE.Fog>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const rimLightRef = useRef<THREE.DirectionalLight>(null);
  const sunMeshRef = useRef<THREE.Mesh>(null);
  const sunMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const moonMeshRef = useRef<THREE.Mesh>(null);
  const moonMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const starsMatRef = useRef<THREE.PointsMaterial>(null);

  const smoothTimeRef = useRef(timeOfDayRef.current);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = DAY_PALETTE.envIntensity;
    pmrem.dispose();

    return () => {
      envTarget.dispose();
    };
  }, [gl, scene]);

  const skyUniforms = useMemo(
    () => ({
      topColor: { value: DAY_PALETTE.skyTop.clone() },
      midColor: { value: DAY_PALETTE.skyMid.clone() },
      horizonColor: { value: DAY_PALETTE.skyHorizon.clone() },
    }),
    [],
  );

  const starsGeometry = useMemo(() => {
    const count = 280;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = Math.random();
      const v = Math.random() * 0.45 + 0.05; // Upper sky hemisphere
      const theta = u * Math.PI * 2;
      const phi = Math.acos(v);
      const r = 212;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geom;
  }, []);

  useEffect(() => {
    return () => {
      starsGeometry.dispose();
    };
  }, [starsGeometry]);

  useFrame((_, delta) => {
    const dt = Math.min(0.1, delta);
    const targetHour = timeOfDayRef.current;

    // Shortest circular wrap interpolation around 24h clock
    let diff = targetHour - smoothTimeRef.current;
    if (diff > 12) diff -= 24;
    if (diff < -12) diff += 24;
    smoothTimeRef.current =
      ((smoothTimeRef.current + diff * (1 - Math.exp(-8 * dt))) % 24 + 24) % 24;

    const hour = smoothTimeRef.current;
    // 6:00 -> 0 rad (East sunrise), 12:00 -> PI/2 (Zenith), 18:00 -> PI (West sunset)
    const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(sunAngle); // -1 at midnight, +1 at noon
    const cosA = Math.cos(sunAngle);

    const sunOrbitX = cosA * 105;
    const sunOrbitY = elev * 98;
    const sunOrbitZ = 34;

    // Update visible Sun & Moon discs
    if (sunMeshRef.current && sunMatRef.current) {
      sunMeshRef.current.position.set(sunOrbitX * 1.85, sunOrbitY * 1.85, sunOrbitZ * 1.85);
      const sunVisibility = smoothstep(-0.08, 0.12, elev);
      const weatherDim = weather === "rain" ? 0.18 : weather === "snow" ? 0.45 : 1.0;
      sunMatRef.current.opacity = sunVisibility * weatherDim;
      sunMeshRef.current.visible = sunMatRef.current.opacity > 0.02;
    }

    if (moonMeshRef.current && moonMatRef.current) {
      moonMeshRef.current.position.set(
        -sunOrbitX * 1.85,
        -sunOrbitY * 1.85,
        -sunOrbitZ * 1.85,
      );
      const moonVisibility = smoothstep(0.05, -0.18, elev);
      const weatherDim = weather === "rain" ? 0.25 : weather === "snow" ? 0.55 : 0.92;
      moonMatRef.current.opacity = moonVisibility * weatherDim;
      moonMeshRef.current.visible = moonMatRef.current.opacity > 0.02;
    }

    // Blend base 24h palette: Night -> Twilight -> Day
    const twilightFactor = smoothstep(-0.22, 0.04, elev);
    const dayFactor = smoothstep(0.02, 0.36, elev);

    _skyTop
      .copy(NIGHT_PALETTE.skyTop)
      .lerp(TWILIGHT_PALETTE.skyTop, twilightFactor)
      .lerp(DAY_PALETTE.skyTop, dayFactor);
    _skyMid
      .copy(NIGHT_PALETTE.skyMid)
      .lerp(TWILIGHT_PALETTE.skyMid, twilightFactor)
      .lerp(DAY_PALETTE.skyMid, dayFactor);
    _skyHorizon
      .copy(NIGHT_PALETTE.skyHorizon)
      .lerp(TWILIGHT_PALETTE.skyHorizon, twilightFactor)
      .lerp(DAY_PALETTE.skyHorizon, dayFactor);

    _hemiSky
      .copy(NIGHT_PALETTE.hemiSky)
      .lerp(TWILIGHT_PALETTE.hemiSky, twilightFactor)
      .lerp(DAY_PALETTE.hemiSky, dayFactor);
    _hemiGround
      .copy(NIGHT_PALETTE.hemiGround)
      .lerp(TWILIGHT_PALETTE.hemiGround, twilightFactor)
      .lerp(DAY_PALETTE.hemiGround, dayFactor);

    _keyColor
      .copy(NIGHT_PALETTE.keyColor)
      .lerp(TWILIGHT_PALETTE.keyColor, twilightFactor)
      .lerp(DAY_PALETTE.keyColor, dayFactor);

    _rimColor
      .copy(NIGHT_PALETTE.rimColor)
      .lerp(TWILIGHT_PALETTE.rimColor, twilightFactor)
      .lerp(DAY_PALETTE.rimColor, dayFactor);

    let hemiIntensity = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(NIGHT_PALETTE.hemiIntensity, TWILIGHT_PALETTE.hemiIntensity, twilightFactor),
      DAY_PALETTE.hemiIntensity,
      dayFactor,
    );
    let keyIntensity = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(NIGHT_PALETTE.keyIntensity, TWILIGHT_PALETTE.keyIntensity, twilightFactor),
      DAY_PALETTE.keyIntensity,
      dayFactor,
    );
    let rimIntensity = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(NIGHT_PALETTE.rimIntensity, TWILIGHT_PALETTE.rimIntensity, twilightFactor),
      DAY_PALETTE.rimIntensity,
      dayFactor,
    );
    let envIntensity = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(NIGHT_PALETTE.envIntensity, TWILIGHT_PALETTE.envIntensity, twilightFactor),
      DAY_PALETTE.envIntensity,
      dayFactor,
    );

    // Smooth crossfade of directional key light across horizon between Sun and Moon
    const horizonDip = 1 - Math.exp(-Math.abs(elev) * 14);
    const activeLightScale = 0.25 + 0.75 * horizonDip;
    keyIntensity *= activeLightScale;

    if (keyLightRef.current) {
      if (elev >= 0) {
        keyLightRef.current.position.set(
          sunOrbitX,
          Math.max(10, sunOrbitY),
          sunOrbitZ,
        );
      } else {
        keyLightRef.current.position.set(
          -sunOrbitX,
          Math.max(14, -sunOrbitY),
          -sunOrbitZ,
        );
      }
    }

    // Apply weather modulation on top of the current time-of-day atmosphere
    let targetFogNear = 105;
    let targetFogFar = 245;

    if (weather === "rain") {
      _stormTint.copy(NIGHT_STORM_TARGET).lerp(RAIN_SKY_TARGET, dayFactor * 0.85 + 0.15);
      _skyTop.lerp(_stormTint, 0.72);
      _skyMid.lerp(_stormTint, 0.74);
      _skyHorizon.lerp(_stormTint, 0.78);
      _hemiSky.lerp(_stormTint, 0.5);
      keyIntensity *= 0.52;
      envIntensity *= 0.72;
      targetFogNear = 62;
      targetFogFar = 185;
    } else if (weather === "snow") {
      _stormTint.copy(NIGHT_PALETTE.skyHorizon).lerp(SNOW_SKY_TARGET, dayFactor * 0.8 + 0.2);
      _skyTop.lerp(_stormTint, 0.6);
      _skyMid.lerp(_stormTint, 0.65);
      _skyHorizon.lerp(_stormTint, 0.72);
      _hemiGround.lerp(SNOW_SKY_TARGET, 0.45);
      hemiIntensity *= 1.18;
      keyIntensity *= 0.68;
      envIntensity *= 0.88;
      targetFogNear = 68;
      targetFogFar = 198;
    }

    const alpha = 1 - Math.exp(-2.8 * dt);

    skyUniforms.topColor.value.lerp(_skyTop, alpha);
    skyUniforms.midColor.value.lerp(_skyMid, alpha);
    skyUniforms.horizonColor.value.lerp(_skyHorizon, alpha);

    if (bgColorRef.current) {
      bgColorRef.current.lerp(_skyHorizon, alpha);
    }

    if (fogRef.current) {
      fogRef.current.color.lerp(_skyHorizon, alpha);
      fogRef.current.near = THREE.MathUtils.damp(
        fogRef.current.near,
        targetFogNear,
        2.5,
        dt,
      );
      fogRef.current.far = THREE.MathUtils.damp(
        fogRef.current.far,
        targetFogFar,
        2.5,
        dt,
      );
    }

    if (hemiRef.current) {
      hemiRef.current.color.lerp(_hemiSky, alpha);
      hemiRef.current.groundColor.lerp(_hemiGround, alpha);
      hemiRef.current.intensity = THREE.MathUtils.damp(
        hemiRef.current.intensity,
        hemiIntensity,
        2.8,
        dt,
      );
    }

    if (keyLightRef.current) {
      keyLightRef.current.color.lerp(_keyColor, alpha);
      keyLightRef.current.intensity = THREE.MathUtils.damp(
        keyLightRef.current.intensity,
        keyIntensity,
        2.8,
        dt,
      );
    }

    if (rimLightRef.current) {
      rimLightRef.current.color.lerp(_rimColor, alpha);
      rimLightRef.current.intensity = THREE.MathUtils.damp(
        rimLightRef.current.intensity,
        rimIntensity,
        2.8,
        dt,
      );
    }

    if (starsMatRef.current) {
      const nightFactor = smoothstep(0.06, -0.2, elev);
      const clearSkyFactor = weather === "clear" ? 1 : weather === "snow" ? 0.2 : 0.05;
      starsMatRef.current.opacity = THREE.MathUtils.damp(
        starsMatRef.current.opacity,
        nightFactor * clearSkyFactor * 0.85,
        2.4,
        dt,
      );
    }

    scene.environmentIntensity = THREE.MathUtils.damp(
      scene.environmentIntensity,
      envIntensity,
      2.6,
      dt,
    );
  });

  return (
    <>
      <color ref={bgColorRef} attach="background" args={["#d8e6f0"]} />
      <fog ref={fogRef} attach="fog" args={["#d8e6f0", 105, 245]} />

      {/* Atmospheric gradient sky dome */}
      <mesh scale={[-1, 1, 1]}>
        <sphereGeometry args={[230, 32, 20]} />
        <shaderMaterial
          side={THREE.BackSide}
          depthWrite={false}
          fog={false}
          uniforms={skyUniforms}
          vertexShader={`
            varying vec3 vWorldPos;
            void main() {
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vWorldPos = wp.xyz;
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `}
          fragmentShader={`
            uniform vec3 topColor;
            uniform vec3 midColor;
            uniform vec3 horizonColor;
            varying vec3 vWorldPos;
            void main() {
              float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
              vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
              col = mix(col, topColor, smoothstep(0.28, 0.85, h));
              gl_FragColor = vec4(col, 1.0);
            }
          `}
        />
      </mesh>

      {/* Night Sky Starfield */}
      <points geometry={starsGeometry} frustumCulled={false}>
        <pointsMaterial
          ref={starsMatRef}
          color="#e2e8f0"
          size={1.25}
          sizeAttenuation
          transparent
          opacity={0}
          depthWrite={false}
          fog={false}
        />
      </points>

      {/* Visible Sun Disc */}
      <mesh ref={sunMeshRef} position={[45, 75, 58]}>
        <sphereGeometry args={[6.4, 20, 16]} />
        <meshBasicMaterial
          ref={sunMatRef}
          color="#fff4cc"
          transparent
          opacity={1}
          fog={false}
        />
      </mesh>

      {/* Visible Moon Disc */}
      <mesh ref={moonMeshRef} position={[-45, -75, -58]} visible={false}>
        <sphereGeometry args={[4.4, 18, 14]} />
        <meshBasicMaterial
          ref={moonMatRef}
          color="#dbeafe"
          transparent
          opacity={0}
          fog={false}
        />
      </mesh>

      {/* Sky / ground ambient bounce */}
      <hemisphereLight
        ref={hemiRef}
        args={["#cce5ff", "#5c6654", 0.92]}
        position={[0, 60, 0]}
      />

      {/* Dynamic Sun / Moon directional key light */}
      <directionalLight
        ref={keyLightRef}
        position={[58, 78, 34]}
        intensity={2.1}
        color="#fff3de"
        castShadow={!isSoftwareGl}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={10}
        shadow-camera-far={220}
        shadow-camera-left={-72}
        shadow-camera-right={72}
        shadow-camera-top={72}
        shadow-camera-bottom={-72}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
      />

      {/* Opposite atmospheric rim fill */}
      <directionalLight
        ref={rimLightRef}
        position={[-52, 34, -48]}
        intensity={0.55}
        color="#9bc4f2"
      />
    </>
  );
}
