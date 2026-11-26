import { useCallback, useEffect, useRef, useState } from "react";
import { CAMERA_PRESETS, DISTRICTS } from "../../shared/cityLayout";
import type { DistrictId } from "../../shared/types";

export type IntroSpawnPreset = "overview" | "plaza" | DistrictId;

interface CityIntroOverlayProps {
  connected: boolean;
  agentCount: number;
  leasedCount: number;
  totalProperties: number;
  audioEnabled: boolean;
  selectedPreset: IntroSpawnPreset;
  onSelectPreset: (preset: IntroSpawnPreset) => void;
  onEnterCity: (withAudio: boolean) => void;
}

const ARRIVAL_OPTIONS: { id: IntroSpawnPreset; label: string }[] = [
  { id: "overview", label: CAMERA_PRESETS.overview.label },
  { id: "plaza", label: CAMERA_PRESETS.plaza.label },
  ...DISTRICTS.map((d) => ({ id: d.id as IntroSpawnPreset, label: d.name })),
];

export function CityIntroOverlay({
  connected,
  agentCount,
  leasedCount,
  totalProperties,
  audioEnabled,
  selectedPreset,
  onSelectPreset,
  onEnterCity,
}: CityIntroOverlayProps) {
  const [exiting, setExiting] = useState(false);
  const exitingRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const handleEnter = useCallback(
    (withAudio: boolean) => {
      if (exitingRef.current) return;
      exitingRef.current = true;
      setExiting(true);
      timerRef.current = window.setTimeout(() => {
        onEnterCity(withAudio);
      }, 280);
    },
    [onEnterCity],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        handleEnter(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleEnter]);

  return (
    <div
      className={`intro-overlay${exiting ? " is-leaving" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="city-intro-title"
    >
      {/* Top cinematic letterbox bar */}
      <div className="intro-topbar">
        <span className="intro-topbar-brand">Solana Agent City</span>
        <button
          type="button"
          className="intro-skip-btn"
          onClick={() => handleEnter(false)}
        >
          Skip Intro
        </button>
      </div>

      {/* Bottom editorial scrim keeping the central 3D city flyover unobstructed */}
      <div className="intro-bottom-scrim">
        <div className="intro-content">
          <div className="intro-meta-line">
            <span>{agentCount} Citizens Active</span>
            <span aria-hidden="true">·</span>
            <span>4 Districts &amp; Coastal Pier</span>
            <span aria-hidden="true">·</span>
            <span>
              {leasedCount}/{totalProperties} Storefronts Leased
            </span>
            <span aria-hidden="true">·</span>
            <span className={connected ? "intro-sync-live" : "intro-sync-wait"}>
              {connected ? "Live Sync Connected" : "Connecting World"}
            </span>
          </div>

          <h1 id="city-intro-title" className="intro-title">
            Welcome to Solana Agent City
          </h1>

          <p className="intro-subtitle">
            Explore a live 3D metropolis where autonomous agents patrol, host plaza
            parties, drive through synchronized intersections, and operate interactive
            storefronts.
          </p>

          <div className="intro-arrival-row" aria-label="Choose arrival viewpoint">
            <span className="intro-arrival-label">Arrival View</span>
            <div className="intro-arrival-tabs" role="radiogroup" aria-label="Arrival viewpoint">
              {ARRIVAL_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selectedPreset === opt.id}
                  className={`intro-arrival-btn${selectedPreset === opt.id ? " is-selected" : ""}`}
                  onClick={() => onSelectPreset(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="intro-actions">
            <button
              type="button"
              className="intro-primary-btn"
              onClick={() => handleEnter(false)}
            >
              Enter City
            </button>
            <button
              type="button"
              className="intro-secondary-btn"
              onClick={() => handleEnter(true)}
            >
              {audioEnabled ? "Enter City (Sound On)" : "Enter with Sound"}
            </button>
            <span className="intro-key-hint">
              Press Enter to drop in · Drag to orbit, scroll to zoom
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
