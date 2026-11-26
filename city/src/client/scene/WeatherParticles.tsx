import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { WeatherState } from "../../shared/types";

interface WeatherParticlesProps {
  weather: WeatherState;
}

const VOLUME_SPAN = 126;
const HALF_SPAN = VOLUME_SPAN / 2;
const MAX_HEIGHT = 48;

const RAIN_COUNT = 850;
const SNOW_COUNT = 950;

function createSnowflakeTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    2,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, "rgba(255, 255, 255, 1.0)");
  grad.addColorStop(0.45, "rgba(235, 245, 255, 0.85)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0.0)");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function WeatherParticles({ weather }: WeatherParticlesProps) {
  const rainRef = useRef<THREE.LineSegments>(null);
  const rainMatRef = useRef<THREE.LineBasicMaterial>(null);

  const snowRef = useRef<THREE.Points>(null);
  const snowMatRef = useRef<THREE.PointsMaterial>(null);

  const snowflakeTex = useMemo(() => createSnowflakeTexture(), []);

  const { rainGeom, rainSpeeds } = useMemo(() => {
    // 2 vertices per rain streak
    const positions = new Float32Array(RAIN_COUNT * 6);
    const speeds = new Float32Array(RAIN_COUNT);

    for (let i = 0; i < RAIN_COUNT; i++) {
      const x = (Math.random() - 0.5) * VOLUME_SPAN;
      const y = Math.random() * MAX_HEIGHT;
      const z = (Math.random() - 0.5) * VOLUME_SPAN;

      const idx = i * 6;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;

      positions[idx + 3] = x + 0.14;
      positions[idx + 4] = y + 1.35;
      positions[idx + 5] = z + 0.08;

      speeds[i] = 32 + Math.random() * 14;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return { rainGeom: geom, rainSpeeds: speeds };
  }, []);

  const { snowGeom, snowMeta } = useMemo(() => {
    const positions = new Float32Array(SNOW_COUNT * 3);
    const meta = new Float32Array(SNOW_COUNT * 2); // [fallSpeed, driftPhase]

    for (let i = 0; i < SNOW_COUNT; i++) {
      positions[i * 3] = (Math.random() - 0.5) * VOLUME_SPAN;
      positions[i * 3 + 1] = Math.random() * MAX_HEIGHT;
      positions[i * 3 + 2] = (Math.random() - 0.5) * VOLUME_SPAN;

      meta[i * 2] = 3.4 + Math.random() * 2.4;
      meta[i * 2 + 1] = Math.random() * Math.PI * 2;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return { snowGeom: geom, snowMeta: meta };
  }, []);

  useEffect(() => {
    return () => {
      rainGeom.dispose();
      snowGeom.dispose();
      snowflakeTex.dispose();
    };
  }, [rainGeom, snowGeom, snowflakeTex]);

  const elapsedRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(0.08, delta);
    elapsedRef.current += dt;

    // Fade rain opacity smoothly
    if (rainMatRef.current && rainRef.current) {
      const targetRain = weather === "rain" ? 0.65 : 0;
      const nextOpacity = THREE.MathUtils.damp(
        rainMatRef.current.opacity,
        targetRain,
        2.8,
        dt,
      );
      rainMatRef.current.opacity = nextOpacity;
      rainRef.current.visible = nextOpacity > 0.015;

      if (rainRef.current.visible) {
        const posAttr = rainGeom.attributes.position as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const windX = 3.2 * dt;
        const windZ = 1.6 * dt;

        for (let i = 0; i < RAIN_COUNT; i++) {
          const idx = i * 6;
          const fall = rainSpeeds[i] * dt;

          let x = arr[idx] + windX;
          let y = arr[idx + 1] - fall;
          let z = arr[idx + 2] + windZ;

          if (y < 0) {
            y += MAX_HEIGHT;
            x = (Math.random() - 0.5) * VOLUME_SPAN;
            z = (Math.random() - 0.5) * VOLUME_SPAN;
          } else {
            if (x > HALF_SPAN) x -= VOLUME_SPAN;
            if (z > HALF_SPAN) z -= VOLUME_SPAN;
          }

          arr[idx] = x;
          arr[idx + 1] = y;
          arr[idx + 2] = z;
          arr[idx + 3] = x + 0.14;
          arr[idx + 4] = y + 1.35;
          arr[idx + 5] = z + 0.08;
        }
        posAttr.needsUpdate = true;
      }
    }

    // Fade snow opacity smoothly
    if (snowMatRef.current && snowRef.current) {
      const targetSnow = weather === "snow" ? 0.9 : 0;
      const nextOpacity = THREE.MathUtils.damp(
        snowMatRef.current.opacity,
        targetSnow,
        2.4,
        dt,
      );
      snowMatRef.current.opacity = nextOpacity;
      snowRef.current.visible = nextOpacity > 0.015;

      if (snowRef.current.visible) {
        const posAttr = snowGeom.attributes.position as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const t = elapsedRef.current;

        for (let i = 0; i < SNOW_COUNT; i++) {
          const idx = i * 3;
          const fallSpeed = snowMeta[i * 2];
          const phase = snowMeta[i * 2 + 1];

          let x = arr[idx] + Math.sin(t * 1.15 + phase) * 1.5 * dt;
          let y = arr[idx + 1] - fallSpeed * dt;
          let z = arr[idx + 2] + Math.cos(t * 0.9 + phase) * 1.2 * dt;

          if (y < 0) {
            y += MAX_HEIGHT;
            x = (Math.random() - 0.5) * VOLUME_SPAN;
            z = (Math.random() - 0.5) * VOLUME_SPAN;
          } else {
            if (x > HALF_SPAN) x -= VOLUME_SPAN;
            else if (x < -HALF_SPAN) x += VOLUME_SPAN;
            if (z > HALF_SPAN) z -= VOLUME_SPAN;
            else if (z < -HALF_SPAN) z += VOLUME_SPAN;
          }

          arr[idx] = x;
          arr[idx + 1] = y;
          arr[idx + 2] = z;
        }
        posAttr.needsUpdate = true;
      }
    }
  });

  return (
    <group>
      {/* Falling Rain Streaks */}
      <lineSegments ref={rainRef} geometry={rainGeom} frustumCulled={false} visible={false}>
        <lineBasicMaterial
          ref={rainMatRef}
          color="#cbdcf0"
          transparent
          opacity={0}
          depthWrite={false}
        />
      </lineSegments>

      {/* Drifting Snow Particles */}
      <points ref={snowRef} geometry={snowGeom} frustumCulled={false} visible={false}>
        <pointsMaterial
          ref={snowMatRef}
          map={snowflakeTex}
          color="#ffffff"
          size={0.55}
          sizeAttenuation
          transparent
          opacity={0}
          depthWrite={false}
        />
      </points>
    </group>
  );
}
