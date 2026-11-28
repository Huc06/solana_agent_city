import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CAMERA_PRESETS, DISTRICTS } from "../shared/cityLayout";
import type { AgentId, CityProperty, DistrictId, WeatherState } from "../shared/types";
import { AgentTooltip } from "./agents/AgentTooltip";
import { type AudioZoneId, useAudio } from "./audio/useAudio";
import { CityIntroOverlay, type IntroSpawnPreset } from "./hud/CityIntroOverlay";
import { GlobalActivityFeed } from "./hud/GlobalActivityFeed";
import { PropertyPanel } from "./hud/PropertyPanel";
import { WalletButton } from "./wallet/WalletButton";
import { WalletProvider } from "./wallet/WalletContext";
import { ServiceCallPanel } from "./hud/ServiceCallPanel";
import { YourEarnings } from "./hud/YourEarnings";
import { WorldMapModal } from "./hud/WorldMapModal";
import { useCitySocket } from "./net/useCitySocket";
import { type CameraFocusTarget, CityScene } from "./scene/CityScene";
import { Minimap } from "./scene/Minimap";

type CameraPresetKey = "overview" | "plaza" | DistrictId;

const AUDIO_ZONE_LABELS: Record<AudioZoneId, string> = {
  plaza: "Plaza Crowds",
  traffic: "Boulevard Traffic",
  validator: "Validator Core",
  defi: "DeFi Exchange",
  foundry: "Builder Foundry",
  commons: "Lofi Quarter",
};

const WEATHER_OPTIONS: { id: WeatherState; label: string }[] = [
  { id: "clear", label: "Clear" },
  { id: "rain", label: "Rain" },
  { id: "snow", label: "Snow" },
];

const TIME_PRESETS: { label: string; hour: number }[] = [
  { label: "Dawn", hour: 6.2 },
  { label: "Noon", hour: 12.0 },
  { label: "Dusk", hour: 18.0 },
  { label: "Night", hour: 23.5 },
];

function formatHour(hour: number): string {
  const wrapped = ((hour % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function App() {
  return (
    <WalletProvider>
      <CityApp />
    </WalletProvider>
  );
}

function CityApp() {
  const {
    connected,
    clientId,
    agents,
    clients,
    weather,
    timeOfDay,
    partyMode,
    lastConfettiBurst,
    activityFeed,
    properties,
    agentsRef,
    timeOfDayRef,
    buildingImpactsRef,
    confettiBurstsRef,
    sendClientState,
    setWeather,
    setTimeOfDay,
    setPartyMode,
    triggerConfetti,
    leaseProperty,
    vacateProperty,
    getOwnerToken,
    invokePropertyService,
  } = useCitySocket();
  const {
    enabled: audioEnabled,
    volume: audioVolume,
    levels: audioLevels,
    toggleAudio,
    setVolume: setAudioVolume,
    playCelebrationChime,
    updateSpatialListener,
  } = useAudio();
  const [activePreset, setActivePreset] = useState<CameraPresetKey>("overview");
  const [cameraFocus, setCameraFocus] = useState<CameraFocusTarget | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [hoveredAgentId, setHoveredAgentId] = useState<AgentId | null>(null);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [introOpen, setIntroOpen] = useState(true);
  const [introPreset, setIntroPreset] = useState<IntroSpawnPreset>("overview");
  const [worldMapOpen, setWorldMapOpen] = useState(false);
  const closeTooltipTimerRef = useRef<number | null>(null);

  const cancelTooltipClose = useCallback(() => {
    if (closeTooltipTimerRef.current !== null) {
      window.clearTimeout(closeTooltipTimerRef.current);
      closeTooltipTimerRef.current = null;
    }
  }, []);

  const openAgentTooltip = useCallback(
    (agentId: AgentId) => {
      cancelTooltipClose();
      setHoveredAgentId(agentId);
    },
    [cancelTooltipClose],
  );

  const scheduleCloseAgentTooltip = useCallback(() => {
    cancelTooltipClose();
    closeTooltipTimerRef.current = window.setTimeout(() => {
      setHoveredAgentId(null);
      closeTooltipTimerRef.current = null;
    }, 130);
  }, [cancelTooltipClose]);

  const closeAgentTooltipImmediate = useCallback(() => {
    cancelTooltipClose();
    setHoveredAgentId(null);
  }, [cancelTooltipClose]);

  useEffect(() => {
    return () => {
      if (closeTooltipTimerRef.current !== null) {
        window.clearTimeout(closeTooltipTimerRef.current);
      }
    };
  }, []);

  const jumpToPreset = useCallback((presetKey: CameraPresetKey) => {
    const preset = CAMERA_PRESETS[presetKey];
    setActivePreset(presetKey);
    setCameraFocus({
      id: Date.now(),
      position: { ...preset.position },
      target: { ...preset.target },
    });
  }, []);

  const enterCity = useCallback(() => {
    setIntroOpen(false);
    jumpToPreset(introPreset);
  }, [introPreset, jumpToPreset]);

  const replayIntro = useCallback(() => {
    setSelectedPropertyId(null);
    setIntroOpen(true);
  }, []);

  const focusOnAgent = useCallback(
    (agentId: AgentId) => {
      const liveAgent =
        agentsRef.current.find((a) => a.id === agentId) ??
        agents.find((a) => a.id === agentId);
      if (!liveAgent) return;

      setCameraFocus({
        id: Date.now(),
        position: {
          x: liveAgent.position.x + 12,
          y: liveAgent.position.y + 10,
          z: liveAgent.position.z + 14,
        },
        target: {
          x: liveAgent.position.x,
          y: liveAgent.position.y + 1.2,
          z: liveAgent.position.z,
        },
      });
    },
    [agents, agentsRef],
  );

  const selectedProperty = useMemo(
    () => properties.find((p) => p.id === selectedPropertyId) ?? null,
    [properties, selectedPropertyId],
  );

  useEffect(() => {
    if (lastConfettiBurst) {
      playCelebrationChime();
    }
  }, [lastConfettiBurst?.id, playCelebrationChime]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedPropertyId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // M toggles the world map, unless the user is typing in a field.
  useEffect(() => {
    if (introOpen) return;
    const onMapKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "m" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      setWorldMapOpen((open) => !open);
    };
    window.addEventListener("keydown", onMapKey);
    return () => window.removeEventListener("keydown", onMapKey);
  }, [introOpen]);

  const focusOnProperty = useCallback((prop: CityProperty) => {
    setSelectedPropertyId(prop.id);
    const sx = prop.position.x >= 0 ? -1 : 1;
    const sz = prop.position.z >= 0 ? -1 : 1;
    const dist = prop.kind === "kiosk" ? 13 : 19;
    const height = prop.kind === "kiosk" ? 9.5 : Math.max(13, prop.size.h * 0.95);
    setCameraFocus({
      id: Date.now(),
      position: {
        x: prop.position.x + sx * dist * 0.72,
        y: height,
        z: prop.position.z + sz * dist * 0.9,
      },
      target: {
        x: prop.position.x,
        y: prop.kind === "kiosk" ? 1.8 : Math.max(2.6, prop.size.h * 0.36),
        z: prop.position.z,
      },
    });
  }, []);

  const browseNextVacantLot = useCallback(() => {
    const vacant = properties.filter((p) => !p.tenant);
    const pool = vacant.length > 0 ? vacant : properties;
    if (pool.length === 0) return;
    const currentIdx = pool.findIndex((p) => p.id === selectedPropertyId);
    const next = pool[(currentIdx + 1) % pool.length];
    focusOnProperty(next);
  }, [properties, selectedPropertyId, focusOnProperty]);

  const leasedCount = properties.filter((p) => Boolean(p.tenant)).length;
  const vacantCount = properties.length - leasedCount;

  const viewerCount = Math.max(1, clients.length);

  return (
    <main>
      <CityScene
        agents={agents}
        agentsRef={agentsRef}
        clients={clients}
        localClientId={clientId}
        weather={weather}
        timeOfDayRef={timeOfDayRef}
        partyMode={partyMode}
        buildingImpactsRef={buildingImpactsRef}
        confettiBurstsRef={confettiBurstsRef}
        properties={properties}
        selectedPropertyId={selectedPropertyId}
        cameraFocus={cameraFocus}
        introActive={introOpen}
        onSelectAgent={focusOnAgent}
        onSelectProperty={focusOnProperty}
        sendClientState={sendClientState}
        onUpdateAudioListener={updateSpatialListener}
      />

      {!introOpen && <ServiceCallPanel />}
      {!introOpen && <YourEarnings />}

      {introOpen && (
        <CityIntroOverlay
          connected={connected}
          agentCount={agents.length}
          leasedCount={leasedCount}
          totalProperties={properties.length}
          selectedPreset={introPreset}
          onSelectPreset={setIntroPreset}
          onEnterCity={enterCity}
        />
      )}

      {!introOpen && selectedProperty && (
        <PropertyPanel
          property={selectedProperty}
          onClose={() => setSelectedPropertyId(null)}
          onFocusAgent={focusOnAgent}
          onLease={leaseProperty}
          onVacate={vacateProperty}
          getOwnerToken={getOwnerToken}
          onInvokeService={invokePropertyService}
        />
      )}

      {!introOpen && (
      <>
      {/* Minimal top-left identity & live sync summary */}
      <header className="hud-header">
        <h1 className="hud-title">Solana Agent City</h1>
        <div className="hud-meta">
          <span className={connected ? "hud-meta-live" : "hud-meta-offline"}>
            {connected ? "Live Sync" : "Reconnecting"}
          </span>
          <span aria-hidden="true">/</span>
          <span>
            {viewerCount} {viewerCount === 1 ? "viewer" : "viewers"}
          </span>
          <span aria-hidden="true">/</span>
          <span>{formatHour(timeOfDay)}</span>
          <span aria-hidden="true">·</span>
          <span>
            {WEATHER_OPTIONS.find((w) => w.id === weather)?.label ?? "Clear"}
          </span>
          <span aria-hidden="true">/</span>
          <span>Drag to orbit, scroll to zoom</span>
          <span aria-hidden="true">/</span>
          <WalletButton />
        </div>
      </header>

      {/* Top-right 2D top-down city minimap */}
      <Minimap
        agents={agents}
        agentsRef={agentsRef}
        clients={clients}
        localClientId={clientId}
        onSelectAgent={focusOnAgent}
        onSelectDistrict={jumpToPreset}
        onOpenWorldMap={() => setWorldMapOpen(true)}
      />

      {worldMapOpen && (
        <WorldMapModal
          agents={agents}
          agentsRef={agentsRef}
          properties={properties}
          weather={weather}
          timeOfDay={timeOfDay}
          onClose={() => setWorldMapOpen(false)}
          onSelectPreset={jumpToPreset}
          onSelectProperty={(prop) => {
            focusOnProperty(prop);
            setWorldMapOpen(false);
          }}
          onSelectAgent={focusOnAgent}
        />
      )}

      {/* Collapsible bottom-center navigation & agent roster */}
      <div className="dock-wrapper">
        <button
          type="button"
          className="dock-toggle"
          onClick={() => {
            closeAgentTooltipImmediate();
            setDockCollapsed((prev) => !prev);
          }}
        >
          {dockCollapsed ? "Show Controls" : "Hide Controls"}
        </button>

        <section
          className={`dock-panel${dockCollapsed ? " is-hidden" : ""}`}
          aria-label="City navigation and live agents"
        >
          <div className="dock-row">
            <div className="dock-group">
              <span className="dock-group-label">Districts</span>
              <button
                type="button"
                className={`nav-btn${activePreset === "overview" ? " is-active" : ""}`}
                onClick={() => jumpToPreset("overview")}
              >
                Overview
              </button>
              <button
                type="button"
                className={`nav-btn${activePreset === "plaza" ? " is-active" : ""}`}
                onClick={() => jumpToPreset("plaza")}
              >
                Central Plaza
              </button>
              {DISTRICTS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={`nav-btn${activePreset === d.id ? " is-active" : ""}`}
                  onClick={() => jumpToPreset(d.id)}
                >
                  {d.name}
                </button>
              ))}
            </div>

            <div className="dock-group">
              <span className="dock-group-label">Tour</span>
              <button
                type="button"
                className="nav-btn"
                onClick={replayIntro}
                title="Show the intro flyover again"
              >
                Replay Intro
              </button>
            </div>

            <div className="dock-group">
              <span className="dock-group-label">Weather</span>
              {WEATHER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`nav-btn${weather === opt.id ? " is-active" : ""}`}
                  onClick={() => setWeather(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="dock-divider" />

          <div className="dock-row">
            <div className="dock-group">
              <span className="dock-group-label">Sun Cycle</span>
              {TIME_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="nav-btn"
                  onClick={() => setTimeOfDay(preset.hour)}
                >
                  {preset.label}
                </button>
              ))}
              <input
                type="range"
                min={0}
                max={23.75}
                step={0.25}
                value={Number(timeOfDay.toFixed(2))}
                onChange={(e) => setTimeOfDay(Number(e.target.value))}
                className="time-slider"
                aria-label="Time of day"
              />
              <span className="time-readout">{formatHour(timeOfDay)}</span>
            </div>

            <div className="dock-group">
              <span className="dock-group-label">Audio</span>
              <button
                type="button"
                className={`nav-btn${audioEnabled ? " is-active" : ""}`}
                onClick={toggleAudio}
                aria-pressed={audioEnabled}
              >
                {audioEnabled ? "Sound On" : "Sound Off"}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audioVolume}
                onChange={(e) => setAudioVolume(Number(e.target.value))}
                className="audio-slider"
                aria-label="Master audio volume"
              />
              <span className="audio-zone-readout">
                {AUDIO_ZONE_LABELS[audioLevels.dominantZone]}
              </span>
            </div>

            <div className="dock-group">
              <span className="dock-group-label">Party</span>
              <button
                type="button"
                className={`nav-btn${partyMode ? " is-party" : ""}`}
                onClick={() => setPartyMode(!partyMode)}
                aria-pressed={partyMode}
                title="Turn on city-wide disco lighting and plaza dancing"
              >
                {partyMode ? "🎉 Party On" : "🎉 Party Mode"}
              </button>
              <button
                type="button"
                className="nav-btn"
                onClick={() => triggerConfetti()}
                title="Launch a synced 3D confetti cannon in Central Plaza"
              >
                🎊 Confetti
              </button>
            </div>

            {properties.length > 0 && (
              <div className="dock-group">
                <span className="dock-group-label">Real Estate</span>
                <button
                  type="button"
                  className={`nav-btn${selectedProperty ? " is-active" : ""}`}
                  onClick={browseNextVacantLot}
                  title="Jump camera to an available tower or avenue kiosk pad"
                >
                  For Lease ({vacantCount}/{properties.length})
                </button>
              </div>
            )}
          </div>

          <div className="dock-divider" />

          <div className="dock-row">
            <div className="dock-group dock-agents-group">
              <span className="dock-group-label">Agents ({agents.length})</span>
              {agents.map((agent, index) => {
                const isTooltipOpen = hoveredAgentId === agent.id && !dockCollapsed;
                const tooltipId = `agent-tooltip-${agent.id}`;
                const align =
                  index <= 1
                    ? "left"
                    : index >= agents.length - 2
                      ? "right"
                      : "center";

                return (
                  <div
                    key={agent.id}
                    className="agent-btn-wrap"
                    onMouseEnter={() => openAgentTooltip(agent.id)}
                    onMouseLeave={scheduleCloseAgentTooltip}
                    onFocusCapture={() => openAgentTooltip(agent.id)}
                    onBlurCapture={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        closeAgentTooltipImmediate();
                      }
                    }}
                  >
                    {isTooltipOpen && (
                      <AgentTooltip
                        agent={agent}
                        align={align}
                        tooltipId={tooltipId}
                        onMouseEnter={() => openAgentTooltip(agent.id)}
                        onMouseLeave={scheduleCloseAgentTooltip}
                        onFocusAgent={(id) => {
                          focusOnAgent(id);
                        }}
                        onFocusDistrict={(district) => {
                          jumpToPreset(district);
                        }}
                        onClose={closeAgentTooltipImmediate}
                      />
                    )}
                    <button
                      type="button"
                      className={`agent-btn${isTooltipOpen ? " is-hovered" : ""}`}
                      onClick={() => focusOnAgent(agent.id)}
                      aria-describedby={isTooltipOpen ? tooltipId : undefined}
                    >
                      <span
                        className="agent-swatch"
                        style={{ backgroundColor: agent.color }}
                        aria-hidden="true"
                      />
                      <span className="agent-name">{agent.name}</span>
                      <span className="agent-status">
                        {agent.state === "walking"
                          ? "🚶"
                          : agent.state === "dancing"
                            ? "🎉"
                            : agent.state === "working"
                              ? "✨"
                              : "💤"}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="dock-divider" />

          <GlobalActivityFeed
            events={activityFeed}
            onSelectAgent={focusOnAgent}
            onSelectDistrict={jumpToPreset}
          />
        </section>
      </div>
      </>
      )}
    </main>
  );
}
