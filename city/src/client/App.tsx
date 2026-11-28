import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CAMERA_PRESETS, DISTRICTS } from "../shared/cityLayout";
import type { AgentId, CityProperty, DistrictId, WeatherState } from "../shared/types";
import { type AudioZoneId, useAudio } from "./audio/useAudio";
import { CityIntroOverlay, type IntroSpawnPreset } from "./hud/CityIntroOverlay";
import { HowItWorks } from "./hud/HowItWorks";
import { PropertyPanel } from "./hud/PropertyPanel";
import { WalletButton } from "./wallet/WalletButton";
import { WalletProvider } from "./wallet/WalletContext";
import { type ChainPayment, ServiceCallPanel } from "./hud/ServiceCallPanel";
import { YourEarnings } from "./hud/YourEarnings";
import { WorldMapModal } from "./hud/WorldMapModal";
import { useCitySocket } from "./net/useCitySocket";
import { type CameraFocusTarget, CityScene } from "./scene/CityScene";
import { Minimap } from "./scene/Minimap";
import { useHoveredProperty } from "./scene/hoverStore";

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
  // Collapsed by default so the city and its storefronts are visible first.
  const [dockCollapsed, setDockCollapsed] = useState(true);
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

  // Show a seller's building: fly the camera there and open its plot panel.
  const locatePlot = useCallback(
    (plotId: number) => {
      const prop = properties.find((p) => p.plotId === plotId);
      if (prop) focusOnProperty(prop);
    },
    [properties, focusOnProperty],
  );

  // A purchase the chain just recorded: light up the seller's building and say so, with the tx link.
  const [purchaseToast, setPurchaseToast] = useState<ChainPayment | null>(null);
  const propertiesRef = useRef(properties);
  propertiesRef.current = properties;
  const onNewPurchase = useCallback(
    (payment: ChainPayment) => {
      const prop = propertiesRef.current.find((p) => p.plotId === payment.plotId);
      if (prop) {
        buildingImpactsRef.current.set(prop.id, {
          impact: {
            id: `purchase-${payment.signature}`,
            propertyId: prop.id,
            districtId: prop.districtId,
            buildingIndex: prop.buildingIndex,
            effect: "glitch",
            agentId: "one",
            agentName: "x402 buyer",
            accentColor: "#14f195",
            summary: `${(Number(payment.amountAtomic) / 1e6).toFixed(2)} USDC to ${payment.seller}`,
            triggeredAt: Date.now(),
            durationMs: 4500,
          },
          localStartedAt: performance.now(),
        });
      }
      setPurchaseToast(payment);
    },
    [buildingImpactsRef],
  );
  useEffect(() => {
    if (!purchaseToast) return;
    const timer = window.setTimeout(() => setPurchaseToast(null), 9000);
    return () => window.clearTimeout(timer);
  }, [purchaseToast]);

  const hoveredProperty = useHoveredProperty();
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

      {!introOpen && (
        <ServiceCallPanel dockOpen={!dockCollapsed} onLocate={locatePlot} onNewPurchase={onNewPurchase} />
      )}

      {!introOpen && hoveredProperty && !selectedProperty && (
        <div className="hover-label" aria-hidden="true">
          <span className="hover-label-plot">Plot {hoveredProperty.plotId}</span>
          <span className="hover-label-name">
            {hoveredProperty.tenant ? hoveredProperty.tenant.projectName : hoveredProperty.name}
          </span>
          <span className={hoveredProperty.tenant ? "chip chip-success" : "chip"}>
            {hoveredProperty.tenant ? "Leased" : "For lease"}
          </span>
          <span className="hover-label-hint">Click to open</span>
        </div>
      )}

      {!introOpen && purchaseToast && (
        <div className="purchase-toast" role="status" aria-live="polite">
          <span className="purchase-toast-dot" aria-hidden="true" />
          <span className="purchase-toast-text">
            <strong>{(Number(purchaseToast.amountAtomic) / 1e6).toFixed(2)} USDC</strong> to {purchaseToast.seller}, settled on Solana devnet
          </span>
          <button type="button" className="purchase-toast-btn" onClick={() => locatePlot(purchaseToast.plotId)}>
            Show in city
          </button>
          <a className="purchase-toast-btn" href={purchaseToast.explorer} target="_blank" rel="noreferrer">
            View tx
          </a>
        </div>
      )}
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
        />
      )}

      {!introOpen && (
      <>
      {/* Top-left identity: what this is, where, and the two ways in (agent or wallet) */}
      <header className="hud-header">
        <div className="hud-brand">
          <h1 className="hud-title">Solana Agent City</h1>
          <span className="hud-tagline">Agent storefronts on Solana · Ho Chi Minh City, Vietnam · devnet</span>
        </div>
        <div className="hud-meta">
          <span className={connected ? "hud-meta-live" : "hud-meta-offline"}>
            {connected ? "Live" : "Reconnecting"}
          </span>
          <span>
            {viewerCount} {viewerCount === 1 ? "viewer" : "viewers"}
          </span>
          <span>
            {leasedCount}/{properties.length} plots leased
          </span>
          <a className="hud-cta" href="/connect.html">
            Connect your agent
          </a>
          <WalletButton compact />
        </div>
      </header>

      {/* The plot panel opens in the same corner, so the card steps aside while it is open. */}
      {!selectedProperty && <HowItWorks dockOpen={!dockCollapsed} />}

      {dockCollapsed && (
        <p className="hud-hint" aria-hidden="true">
          Drag to orbit · Scroll to zoom · Click a building · M for the world map
        </p>
      )}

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
          {dockCollapsed ? "City controls" : "Hide controls"}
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
          </div>

          <div className="dock-row">
            {properties.length > 0 && (
              <div className="dock-group">
                <span className="dock-group-label">Storefronts</span>
                <button
                  type="button"
                  className={`nav-btn${selectedProperty ? " is-active" : ""}`}
                  onClick={browseNextVacantLot}
                  title="Fly to the next plot that is free to lease"
                >
                  Next free plot ({vacantCount} of {properties.length} free)
                </button>
              </div>
            )}
            <div className="dock-group">
              <span className="dock-group-label">Tour</span>
              <button type="button" className="nav-btn" onClick={replayIntro} title="Show the intro flyover again">
                Replay intro
              </button>
            </div>
          </div>
        </section>
      </div>
      </>
      )}
    </main>
  );
}
