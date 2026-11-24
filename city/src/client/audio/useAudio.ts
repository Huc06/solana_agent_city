import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { DISTRICTS } from "../../shared/cityLayout";
import type { WeatherState } from "../../shared/types";

export type AudioZoneId =
  | "plaza"
  | "traffic"
  | "validator"
  | "defi"
  | "foundry"
  | "commons";

export interface SpatialAudioLevels {
  plaza: number;
  traffic: number;
  validator: number;
  defi: number;
  foundry: number;
  commons: number;
  dominantZone: AudioZoneId;
}

export interface UseAudioResult {
  enabled: boolean;
  volume: number;
  levels: SpatialAudioLevels;
  toggleAudio: () => void;
  setVolume: (vol: number) => void;
  playCelebrationChime: () => void;
  updateSpatialListener: (
    cameraPos: THREE.Vector3,
    cameraTarget: THREE.Vector3,
    weather: WeatherState,
  ) => void;
}

interface ZoneNodes {
  gain: GainNode;
  panner: StereoPannerNode;
  cleanup: () => void;
}

const INITIAL_LEVELS: SpatialAudioLevels = {
  plaza: 0,
  traffic: 0,
  validator: 0,
  defi: 0,
  foundry: 0,
  commons: 0,
  dominantZone: "plaza",
};

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _toZone = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function createPinkNoiseBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
    b6 = white * 0.115926;
    data[i] = Math.max(-0.95, Math.min(0.95, sample));
  }

  return buffer;
}

function buildCrowdPlazaZone(
  ctx: AudioContext,
  noiseBuffer: AudioBuffer,
  master: GainNode,
): ZoneNodes {
  const panner = ctx.createStereoPanner();
  const gain = ctx.createGain();
  gain.gain.value = 0;

  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  noise.loop = true;

  // Conversational crowd murmur bandpass
  const crowdFilter = ctx.createBiquadFilter();
  crowdFilter.type = "bandpass";
  crowdFilter.frequency.value = 520;
  crowdFilter.Q.value = 0.9;

  // Gentle organic LFO modulation for crowd cadence
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.28;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 110;
  lfo.connect(lfoGain);
  lfoGain.connect(crowdFilter.frequency);

  // Subtle sunlit plaza fountain/chime shimmer
  const shimmerOsc = ctx.createOscillator();
  shimmerOsc.type = "sine";
  shimmerOsc.frequency.value = 293.66; // D4
  const shimmerGain = ctx.createGain();
  shimmerGain.gain.value = 0.035;

  noise.connect(crowdFilter);
  crowdFilter.connect(gain);
  shimmerOsc.connect(shimmerGain);
  shimmerGain.connect(gain);

  gain.connect(panner);
  panner.connect(master);

  noise.start();
  lfo.start();
  shimmerOsc.start();

  return {
    gain,
    panner,
    cleanup: () => {
      noise.stop();
      lfo.stop();
      shimmerOsc.stop();
      noise.disconnect();
      lfo.disconnect();
      shimmerOsc.disconnect();
      gain.disconnect();
      panner.disconnect();
    },
  };
}

function buildTrafficZone(
  ctx: AudioContext,
  noiseBuffer: AudioBuffer,
  master: GainNode,
): ZoneNodes {
  const panner = ctx.createStereoPanner();
  const gain = ctx.createGain();
  gain.gain.value = 0;

  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  noise.loop = true;

  // Low-pass traffic rumble
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.value = 210;
  lowpass.Q.value = 0.7;

  // Slow passing-vehicle swell LFO
  const swellLfo = ctx.createOscillator();
  swellLfo.frequency.value = 0.17;
  const swellGain = ctx.createGain();
  swellGain.gain.value = 75;
  swellLfo.connect(swellGain);
  swellGain.connect(lowpass.frequency);

  noise.connect(lowpass);
  lowpass.connect(gain);
  gain.connect(panner);
  panner.connect(master);

  noise.start();
  swellLfo.start();

  return {
    gain,
    panner,
    cleanup: () => {
      noise.stop();
      swellLfo.stop();
      noise.disconnect();
      swellLfo.disconnect();
      gain.disconnect();
      panner.disconnect();
    },
  };
}

function buildDistrictZone(
  ctx: AudioContext,
  noiseBuffer: AudioBuffer,
  master: GainNode,
  freqs: number[],
  noiseCenterHz: number,
  oscType: OscillatorType,
): ZoneNodes {
  const panner = ctx.createStereoPanner();
  const gain = ctx.createGain();
  gain.gain.value = 0;

  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  noise.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = noiseCenterHz;
  filter.Q.value = 1.4;

  const noiseGain = ctx.createGain();
  noiseGain.gain.value = 0.35;

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(gain);

  const oscs: OscillatorNode[] = [];
  for (const hz of freqs) {
    const osc = ctx.createOscillator();
    osc.type = oscType;
    osc.frequency.value = hz;
    const oscGain = ctx.createGain();
    oscGain.gain.value = 0.045 / freqs.length;
    osc.connect(oscGain);
    oscGain.connect(gain);
    osc.start();
    oscs.push(osc);
  }

  gain.connect(panner);
  panner.connect(master);
  noise.start();

  return {
    gain,
    panner,
    cleanup: () => {
      noise.stop();
      noise.disconnect();
      for (const osc of oscs) {
        osc.stop();
        osc.disconnect();
      }
      gain.disconnect();
      panner.disconnect();
    },
  };
}

function proximityIntensity(distance: number, refDist: number, maxDist: number): number {
  if (distance >= maxDist) return 0;
  const norm = Math.max(0, 1 - distance / maxDist);
  const falloff = 1 / (1 + Math.pow(distance / refDist, 1.8));
  return Math.min(1, falloff * norm * 1.15);
}

function computeStereoPan(
  zoneX: number,
  zoneZ: number,
  camPos: THREE.Vector3,
  rightVec: THREE.Vector3,
): number {
  _toZone.set(zoneX - camPos.x, 0, zoneZ - camPos.z);
  const len = _toZone.length();
  if (len < 0.001) return 0;
  _toZone.divideScalar(len);
  return Math.max(-0.85, Math.min(0.85, _toZone.dot(rightVec)));
}

export function useAudio(): UseAudioResult {
  const [enabled, setEnabled] = useState(false);
  const [volume, setVolumeState] = useState(0.55);
  const [levels, setLevels] = useState<SpatialAudioLevels>(INITIAL_LEVELS);

  const enabledRef = useRef(false);
  const volumeRef = useRef(0.55);
  const ctxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const weatherGainRef = useRef<GainNode | null>(null);
  const weatherCleanupRef = useRef<(() => void) | null>(null);
  const zonesRef = useRef<Record<AudioZoneId, ZoneNodes> | null>(null);
  const lastUiLevelSyncRef = useRef(0);

  const teardownGraph = useCallback(() => {
    if (zonesRef.current) {
      Object.values(zonesRef.current).forEach((z) => z.cleanup());
      zonesRef.current = null;
    }
    if (weatherCleanupRef.current) {
      weatherCleanupRef.current();
      weatherCleanupRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close();
      ctxRef.current = null;
    }
    masterGainRef.current = null;
    weatherGainRef.current = null;
  }, []);

  const ensureAudioGraph = useCallback(async () => {
    if (!ctxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      ctxRef.current = ctx;

      const master = ctx.createGain();
      master.gain.value = enabledRef.current ? volumeRef.current : 0;
      master.connect(ctx.destination);
      masterGainRef.current = master;

      const noiseBuffer = createPinkNoiseBuffer(ctx, 4);

      zonesRef.current = {
        plaza: buildCrowdPlazaZone(ctx, noiseBuffer, master),
        traffic: buildTrafficZone(ctx, noiseBuffer, master),
        validator: buildDistrictZone(ctx, noiseBuffer, master, [110, 220], 340, "sine"),
        defi: buildDistrictZone(ctx, noiseBuffer, master, [329.63, 493.88], 680, "sine"),
        foundry: buildDistrictZone(ctx, noiseBuffer, master, [130.81, 196.0], 260, "triangle"),
        commons: buildDistrictZone(
          ctx,
          noiseBuffer,
          master,
          [174.61, 220.0, 261.63],
          390,
          "sine",
        ),
      };

      // Subtle rain/wind ambient bed modulated by active weather
      const weatherSource = ctx.createBufferSource();
      weatherSource.buffer = noiseBuffer;
      weatherSource.loop = true;
      const weatherFilter = ctx.createBiquadFilter();
      weatherFilter.type = "highpass";
      weatherFilter.frequency.value = 950;
      const weatherGain = ctx.createGain();
      weatherGain.gain.value = 0;

      weatherSource.connect(weatherFilter);
      weatherFilter.connect(weatherGain);
      weatherGain.connect(master);
      weatherSource.start();

      weatherGainRef.current = weatherGain;
      weatherCleanupRef.current = () => {
        weatherSource.stop();
        weatherSource.disconnect();
        weatherFilter.disconnect();
        weatherGain.disconnect();
      };
    }

    if (ctxRef.current.state === "suspended") {
      await ctxRef.current.resume();
    }
  }, []);

  const toggleAudio = useCallback(() => {
    const next = !enabledRef.current;
    enabledRef.current = next;
    setEnabled(next);

    if (next) {
      void ensureAudioGraph().then(() => {
        const ctx = ctxRef.current;
        const master = masterGainRef.current;
        if (ctx && master) {
          master.gain.setTargetAtTime(volumeRef.current, ctx.currentTime, 0.12);
        }
      });
    } else if (ctxRef.current && masterGainRef.current) {
      masterGainRef.current.gain.setTargetAtTime(0, ctxRef.current.currentTime, 0.1);
    }
  }, [ensureAudioGraph]);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    volumeRef.current = clamped;
    setVolumeState(clamped);
    if (enabledRef.current && ctxRef.current && masterGainRef.current) {
      masterGainRef.current.gain.setTargetAtTime(clamped, ctxRef.current.currentTime, 0.08);
    }
  }, []);

  const playCelebrationChime = useCallback(() => {
    const ctx = ctxRef.current;
    const master = masterGainRef.current;
    if (!enabledRef.current || !ctx || !master) return;

    const notes = [523.25, 659.25, 783.99, 1046.5];
    const base = ctx.currentTime + 0.02;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, base + idx * 0.065);
      gain.gain.setValueAtTime(0.0001, base + idx * 0.065);
      gain.gain.linearRampToValueAtTime(0.11, base + idx * 0.065 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, base + idx * 0.065 + 0.36);
      osc.connect(gain);
      gain.connect(master);
      osc.start(base + idx * 0.065);
      osc.stop(base + idx * 0.065 + 0.38);
    });
  }, []);

  const updateSpatialListener = useCallback(
    (
      cameraPos: THREE.Vector3,
      cameraTarget: THREE.Vector3,
      weather: WeatherState,
    ) => {
      // Compute camera horizontal right vector for stereo panning
      _forward.subVectors(cameraTarget, cameraPos);
      _forward.y = 0;
      if (_forward.lengthSq() < 0.0001) {
        _forward.set(0, 0, -1);
      } else {
        _forward.normalize();
      }
      _right.crossVectors(_forward, _up).normalize();

      // 1. Central Plaza crowd proximity (centered at 0, 2, 0)
      const plazaDist = Math.hypot(cameraPos.x, cameraPos.y * 0.75, cameraPos.z);
      const plazaLevel = proximityIntensity(plazaDist, 24, 92);

      // 2. Boulevard traffic proximity (ring avenues around r ~ 15..35, low altitude boosts road noise)
      const radialDist = Math.hypot(cameraPos.x, cameraPos.z);
      const distToRingRoad = Math.abs(radialDist - 22);
      const altFactor = Math.max(0.25, 1 - Math.max(0, cameraPos.y - 6) / 65);
      const trafficLevel =
        proximityIntensity(distToRingRoad, 18, 56) * altFactor * 0.85;

      // 3. Four specific districts
      const districtScores: Record<Exclude<AudioZoneId, "plaza" | "traffic">, number> = {
        validator: 0,
        defi: 0,
        foundry: 0,
        commons: 0,
      };
      const districtPans: Record<Exclude<AudioZoneId, "plaza" | "traffic">, number> = {
        validator: 0,
        defi: 0,
        foundry: 0,
        commons: 0,
      };

      for (const d of DISTRICTS) {
        const dist = Math.hypot(
          cameraPos.x - d.center.x,
          cameraPos.y * 0.7,
          cameraPos.z - d.center.z,
        );
        districtScores[d.id] = proximityIntensity(dist, 20, 68);
        districtPans[d.id] = computeStereoPan(d.center.x, d.center.z, cameraPos, _right);
      }

      // Identify dominant nearby acoustic zone
      const candidates: [AudioZoneId, number][] = [
        ["plaza", plazaLevel],
        ["traffic", trafficLevel],
        ["validator", districtScores.validator],
        ["defi", districtScores.defi],
        ["foundry", districtScores.foundry],
        ["commons", districtScores.commons],
      ];
      let dominantZone: AudioZoneId = "plaza";
      let maxScore = -1;
      for (const [id, score] of candidates) {
        if (score > maxScore) {
          maxScore = score;
          dominantZone = id;
        }
      }

      // Apply gains & stereo pan to active Web Audio graph
      const ctx = ctxRef.current;
      const zones = zonesRef.current;
      if (enabledRef.current && ctx && zones) {
        const t = ctx.currentTime;
        zones.plaza.gain.gain.setTargetAtTime(plazaLevel * 0.42, t, 0.12);
        zones.plaza.panner.pan.setTargetAtTime(
          computeStereoPan(0, 0, cameraPos, _right),
          t,
          0.1,
        );

        zones.traffic.gain.gain.setTargetAtTime(trafficLevel * 0.48, t, 0.12);
        zones.traffic.panner.pan.setTargetAtTime(0, t, 0.1);

        zones.validator.gain.gain.setTargetAtTime(districtScores.validator * 0.32, t, 0.12);
        zones.validator.panner.pan.setTargetAtTime(districtPans.validator, t, 0.1);

        zones.defi.gain.gain.setTargetAtTime(districtScores.defi * 0.34, t, 0.12);
        zones.defi.panner.pan.setTargetAtTime(districtPans.defi, t, 0.1);

        zones.foundry.gain.gain.setTargetAtTime(districtScores.foundry * 0.34, t, 0.12);
        zones.foundry.panner.pan.setTargetAtTime(districtPans.foundry, t, 0.1);

        zones.commons.gain.gain.setTargetAtTime(districtScores.commons * 0.36, t, 0.12);
        zones.commons.panner.pan.setTargetAtTime(districtPans.commons, t, 0.1);

        if (weatherGainRef.current) {
          const wGain = weather === "rain" ? 0.16 : weather === "snow" ? 0.04 : 0;
          weatherGainRef.current.gain.setTargetAtTime(wGain, t, 0.4);
        }
      }

      // Sync UI telemetry at ~4 Hz
      const now = performance.now();
      if (now - lastUiLevelSyncRef.current >= 220) {
        lastUiLevelSyncRef.current = now;
        setLevels({
          plaza: plazaLevel,
          traffic: trafficLevel,
          validator: districtScores.validator,
          defi: districtScores.defi,
          foundry: districtScores.foundry,
          commons: districtScores.commons,
          dominantZone,
        });
      }
    },
    [],
  );

  useEffect(() => {
    return () => {
      teardownGraph();
    };
  }, [teardownGraph]);

  return {
    enabled,
    volume,
    levels,
    toggleAudio,
    setVolume,
    playCelebrationChime,
    updateSpatialListener,
  };
}
