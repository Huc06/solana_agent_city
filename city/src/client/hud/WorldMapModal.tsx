import { useEffect, useMemo, useRef, useState } from "react";
import {
  DISTRICTS,
  DISTRICT_BUILDINGS,
  KIOSK_LOTS,
  PLAZA_RADIUS,
  ROAD_SEGMENTS,
} from "../../shared/cityLayout";
import type {
  AgentId,
  AgentSnapshot,
  CityProperty,
  DistrictId,
  WeatherState,
} from "../../shared/types";
import {
  LIVE_CITY_ID,
  WORLD_CITIES,
  type WorldCitySpec,
  getWorldCityById,
} from "../../shared/worldCities";

export type WorldMapTab = "atlas" | "street";
// Same keys the camera presets use in App.tsx.
export type WorldMapPreset = "overview" | "plaza" | DistrictId;

interface WorldMapModalProps {
  initialTab?: WorldMapTab;
  agents: AgentSnapshot[];
  agentsRef: React.MutableRefObject<AgentSnapshot[]>;
  properties: CityProperty[];
  weather: WeatherState;
  timeOfDay: number;
  onClose: () => void;
  onSelectPreset: (preset: WorldMapPreset) => void;
  onSelectProperty: (property: CityProperty) => void;
  onSelectAgent: (agentId: AgentId) => void;
}

// ============================================================================
// Equirectangular projection for the 1000 x 500 world atlas
// ============================================================================
const ATLAS_W = 1000;
const ATLAS_H = 500;
const LON_MIN = -180;
const LON_MAX = 180;
const LAT_MAX = 82;
const LAT_MIN = -58;

function projectGeo(lat: number, lon: number): [number, number] {
  const x = ((lon - LON_MIN) / (LON_MAX - LON_MIN)) * ATLAS_W;
  const y = ((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * ATLAS_H;
  return [x, y];
}

function buildGeoPath(coords: [number, number][]): string {
  return (
    coords
      .map(([lat, lon], idx) => {
        const [x, y] = projectGeo(lat, lon);
        return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ") + " Z"
  );
}

// Rough continent silhouettes ([lat, lon] pairs). Decorative only.
const WORLD_LANDMASSES: { id: string; coords: [number, number][] }[] = [
  {
    id: "north-america",
    coords: [
      [65, -166], [71, -156], [70, -140], [69, -125], [72, -95], [63, -90],
      [54, -82], [60, -78], [58, -64], [52, -56], [45, -66], [41, -70],
      [40.7, -74], [35, -75.5], [25.5, -80.2], [29, -83], [30, -89],
      [26, -97], [21, -97], [21, -87], [16, -88], [14, -83], [9, -79],
      [8, -77.5], [8, -83], [14, -92], [17, -101], [23, -106], [31, -113],
      [24, -110], [32.5, -117], [34.1, -118.3], [37.8, -122.5], [48, -124.5],
      [58, -136], [60, -148], [55, -162], [61, -166],
    ],
  },
  {
    id: "greenland",
    coords: [
      [60, -44], [68, -53], [77, -68], [81.5, -34], [76, -19], [69, -23],
    ],
  },
  {
    id: "cuba-caribbean",
    coords: [
      [22, -84.5], [23, -80], [20, -74.5], [19.8, -77.5], [21.5, -83],
    ],
  },
  {
    id: "south-america",
    coords: [
      [11, -75], [12, -71], [10, -62], [6, -52], [0, -50], [-5, -35],
      [-13, -38.5], [-23, -42], [-24, -46.6], [-33, -52.5], [-41, -64],
      [-54, -68], [-53, -74], [-42, -74], [-30, -71.5], [-18, -71],
      [-5, -81], [2, -78], [8, -77],
    ],
  },
  {
    id: "europe",
    coords: [
      [36, -9], [43, -9], [43.5, -2], [48, -4.5], [51, 2], [54, 8.5],
      [56, 8.2], [58, 6], [63, 5], [70, 20], [71, 28], [66, 25],
      [60, 22], [59, 18], [55.5, 13], [54, 19], [59, 28], [68, 40],
      [68, 60], [50, 55], [45, 40], [46, 31], [41, 29], [38, 24],
      [40, 18], [44, 12.5], [40, 15], [38, 15.5], [44, 9], [43, 5],
      [41, 2], [36.5, -5.5],
    ],
  },
  {
    id: "great-britain",
    coords: [
      [50.2, -5.2], [53.2, -3.5], [58.5, -5], [58.5, -2], [53, 0.5], [51, 1.4],
    ],
  },
  {
    id: "ireland",
    coords: [
      [51.5, -10], [55, -8], [54, -5.5], [52, -6.5],
    ],
  },
  {
    id: "africa",
    coords: [
      [35.8, -5.5], [37, 10], [32, 15], [31, 32], [22, 37], [12, 43],
      [12, 51], [2, 45], [-10, 40.5], [-25, 35], [-34, 25], [-34.8, 18.4],
      [-22, 14], [-6, 12], [4, 9], [5, -4], [11, -15], [21, -17], [32, -9],
    ],
  },
  {
    id: "madagascar",
    coords: [
      [-12, 49.3], [-25, 47], [-25, 44], [-16, 45],
    ],
  },
  {
    id: "asia",
    coords: [
      [41, 29], [42, 41], [46, 48], [68, 60], [73, 78], [76, 105],
      [71, 140], [66, 172], [60, 164], [53, 141], [43, 132], [38, 128],
      [35, 129], [37, 126], [39, 122], [35, 120], [31, 122], [23, 116],
      [20, 107], [10, 106.5], [13, 101], [1.3, 103.8], [7, 99], [16, 97],
      [22, 91], [16, 81], [8, 77.5], [20, 72.5], [25, 67], [25, 56],
      [27, 50], [25.2, 55.3], [22, 59.5], [13, 45], [28, 34.5], [32, 34.8], [36, 36],
    ],
  },
  {
    id: "japan",
    coords: [
      [31, 130.5], [34, 131], [35.7, 139.7], [41, 141.5], [45, 142],
      [43, 145.5], [38, 141], [33.5, 136],
    ],
  },
  {
    id: "sumatra-java",
    coords: [
      [5.5, 95.5], [-5.8, 105.5], [-8.5, 114], [-7, 114], [0, 104],
    ],
  },
  {
    id: "borneo",
    coords: [
      [6.5, 116.5], [1, 118], [-3, 115], [-2, 110], [4, 114],
    ],
  },
  {
    id: "philippines",
    coords: [
      [18.5, 121], [14.5, 121], [7, 126], [8, 123], [15, 120],
    ],
  },
  {
    id: "australia",
    coords: [
      [-12, 131], [-12, 136.5], [-15, 136], [-11, 142.5], [-20, 149],
      [-28, 153.5], [-37.5, 150], [-38.5, 144], [-35, 136], [-32, 126],
      [-34, 115], [-22, 114], [-15, 124],
    ],
  },
  {
    id: "new-zealand",
    coords: [
      [-35, 174], [-38, 178], [-46, 168], [-44, 167], [-40, 175],
    ],
  },
];

// Label offsets so closely clustered European / East-Asian cities never collide
const CITY_LABEL_OFFSET: Record<string, { dx: number; dy: number; anchor: "start" | "end" | "middle" }> = {
  "solana-agent-city": { dx: 0, dy: -16, anchor: "middle" },
  "manhattan-terminal": { dx: 12, dy: 4, anchor: "start" },
  "sao-paulo-commons": { dx: 12, dy: 4, anchor: "start" },
  "zurich-citadel": { dx: -12, dy: 12, anchor: "end" },
  "berlin-lofi": { dx: 12, dy: -10, anchor: "start" },
  "dubai-oasis": { dx: 12, dy: 4, anchor: "start" },
  "singapore-port": { dx: 12, dy: 4, anchor: "start" },
  "neon-tokyo": { dx: -12, dy: -12, anchor: "end" },
};

function formatHour(hour: number): string {
  const wrapped = ((hour % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function formatWeather(weather: WeatherState): string {
  if (weather === "rain") return "Rain";
  if (weather === "snow") return "Snow";
  return "Clear";
}

// ============================================================================
// City street blueprint (1000 x 720), covering the live city's world XZ bounds
// ============================================================================
const STREET_W = 1000;
const STREET_H = 720;
const WORLD_MIN_X = -68;
const WORLD_MAX_X = 68;
const WORLD_MIN_Z = -70;
const WORLD_MAX_Z = 88;

function toStreetX(worldX: number): number {
  return ((worldX - WORLD_MIN_X) / (WORLD_MAX_X - WORLD_MIN_X)) * STREET_W;
}

function toStreetY(worldZ: number): number {
  return ((worldZ - WORLD_MIN_Z) / (WORLD_MAX_Z - WORLD_MIN_Z)) * STREET_H;
}

export function WorldMapModal({
  initialTab = "atlas",
  agents,
  agentsRef,
  properties,
  weather,
  timeOfDay,
  onClose,
  onSelectPreset,
  onSelectProperty,
  onSelectAgent,
}: WorldMapModalProps) {
  const [tab, setTab] = useState<WorldMapTab>(initialTab);
  const [selectedCityId, setSelectedCityId] = useState<string>(LIVE_CITY_ID);
  const [hoveredCityId, setHoveredCityId] = useState<string | null>(null);

  const agentDotRefs = useRef<Record<string, SVGGElement | null>>({});

  const liveCity = useMemo(() => getWorldCityById(LIVE_CITY_ID), []);
  const selectedCity = useMemo(() => getWorldCityById(selectedCityId), [selectedCityId]);
  const liveCount = WORLD_CITIES.filter((c) => c.live).length;
  const leasedCount = properties.filter((p) => Boolean(p.tenant)).length;

  const continentPaths = useMemo(
    () => WORLD_LANDMASSES.map((m) => ({ id: m.id, d: buildGeoPath(m.coords) })),
    [],
  );

  // Escape closes the modal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Live agent dots on the street map, read from the server-authoritative ref at 60 fps.
  useEffect(() => {
    if (tab !== "street") return;
    let frameId = 0;

    const tick = () => {
      for (const agent of agentsRef.current) {
        const el = agentDotRefs.current[agent.id];
        if (el) {
          el.setAttribute(
            "transform",
            `translate(${toStreetX(agent.position.x).toFixed(1)}, ${toStreetY(agent.position.z).toFixed(1)})`,
          );
        }
      }
      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [agentsRef, tab]);

  const enterLiveCity = () => {
    onSelectPreset("overview");
    onClose();
  };

  return (
    <div
      className="worldmap-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="worldmap-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="worldmap-shell">
        <header className="worldmap-header">
          <div className="worldmap-title-block">
            <h2 id="worldmap-modal-title" className="worldmap-title">
              World Atlas &amp; City Map
            </h2>
            <div className="worldmap-meta">
              <span>
                {liveCount} live · {WORLD_CITIES.length - liveCount} on the roadmap
              </span>
              <span aria-hidden="true">·</span>
              <span>{agents.length} agents in city</span>
              <span aria-hidden="true">·</span>
              <span>
                {formatHour(timeOfDay)} · {formatWeather(weather)}
              </span>
            </div>
          </div>

          <div className="worldmap-header-controls">
            <div className="worldmap-tabs" role="tablist" aria-label="Map view level">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "atlas"}
                className={`worldmap-tab-btn${tab === "atlas" ? " is-active" : ""}`}
                onClick={() => setTab("atlas")}
              >
                World Atlas ({WORLD_CITIES.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "street"}
                className={`worldmap-tab-btn${tab === "street" ? " is-active" : ""}`}
                onClick={() => setTab("street")}
              >
                City Street Map
              </button>
            </div>
            <button
              type="button"
              className="worldmap-close-btn"
              onClick={onClose}
              aria-label="Close world map"
            >
              Close (M)
            </button>
          </div>
        </header>

        {tab === "atlas" ? (
          <div className="worldmap-atlas-layout">
            <div className="worldmap-canvas-wrap">
              <svg
                className="worldmap-svg"
                viewBox={`0 0 ${ATLAS_W} ${ATLAS_H}`}
                role="img"
                aria-label={`World map with ${WORLD_CITIES.length} city markers; ${liveCount} is live`}
              >
                <defs>
                  <radialGradient id="ocean-vignette" cx="50%" cy="46%" r="65%">
                    <stop offset="0%" stopColor="#0f2036" />
                    <stop offset="100%" stopColor="#060d19" />
                  </radialGradient>
                </defs>

                <rect x={0} y={0} width={ATLAS_W} height={ATLAS_H} fill="url(#ocean-vignette)" />

                {[-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150].map((lon) => {
                  const [x] = projectGeo(0, lon);
                  return (
                    <line
                      key={`lon-${lon}`}
                      x1={x}
                      y1={0}
                      x2={x}
                      y2={ATLAS_H}
                      stroke={lon === 0 ? "rgba(148, 163, 184, 0.16)" : "rgba(148, 163, 184, 0.08)"}
                      strokeWidth={lon === 0 ? 1 : 0.75}
                    />
                  );
                })}
                {[-45, -30, -15, 0, 15, 30, 45, 60, 75].map((lat) => {
                  const [, y] = projectGeo(lat, 0);
                  return (
                    <line
                      key={`lat-${lat}`}
                      x1={0}
                      y1={y}
                      x2={ATLAS_W}
                      y2={y}
                      stroke={lat === 0 ? "rgba(56, 189, 248, 0.2)" : "rgba(148, 163, 184, 0.08)"}
                      strokeWidth={lat === 0 ? 1 : 0.75}
                      strokeDasharray={lat === 0 ? "5 4" : undefined}
                    />
                  );
                })}

                <g>
                  {continentPaths.map((land) => (
                    <path
                      key={land.id}
                      d={land.d}
                      fill="#18273c"
                      stroke="rgba(148, 163, 184, 0.34)"
                      strokeWidth={1.1}
                      strokeLinejoin="round"
                    />
                  ))}
                </g>

                {WORLD_CITIES.map((city) => {
                  const [cx, cy] = projectGeo(city.lat, city.lon);
                  const isLive = city.live;
                  const isSelected = city.id === selectedCityId;
                  const isHovered = city.id === hoveredCityId;
                  const labelCfg = CITY_LABEL_OFFSET[city.id] ?? { dx: 0, dy: -14, anchor: "middle" as const };

                  return (
                    <g
                      key={city.id}
                      transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`}
                      className="worldmap-city-pin"
                      onClick={() => setSelectedCityId(city.id)}
                      onMouseEnter={() => setHoveredCityId(city.id)}
                      onMouseLeave={() => setHoveredCityId(null)}
                    >
                      <title>{`${city.name} (${city.coordLabel})${isLive ? " — live" : " — roadmap, not connected"}`}</title>

                      {(isSelected || isHovered) && (
                        <circle
                          cx={0}
                          cy={0}
                          r={isSelected ? 14 : 11}
                          fill={city.accentColor}
                          fillOpacity={isSelected ? 0.18 : 0.12}
                          stroke={city.accentColor}
                          strokeWidth={1.1}
                        />
                      )}

                      <circle
                        cx={0}
                        cy={0}
                        r={isSelected || isLive ? 6 : 4.8}
                        fill={isLive ? city.accentColor : "transparent"}
                        stroke={city.accentColor}
                        strokeWidth={isLive ? 2 : 1.6}
                        strokeDasharray={isLive ? undefined : "2 2"}
                      />

                      <text
                        x={labelCfg.dx}
                        y={labelCfg.dy}
                        textAnchor={labelCfg.anchor}
                        className={`worldmap-city-label${isSelected || isLive ? " is-highlighted" : ""}`}
                      >
                        {city.name}
                      </text>
                    </g>
                  );
                })}
              </svg>

              <div className="worldmap-city-strip" aria-label="City selector">
                {WORLD_CITIES.map((city) => {
                  const isSel = city.id === selectedCityId;
                  return (
                    <button
                      key={`strip-${city.id}`}
                      type="button"
                      className={`worldmap-city-chip${isSel ? " is-selected" : ""}`}
                      onClick={() => setSelectedCityId(city.id)}
                    >
                      <span
                        className="worldmap-city-swatch"
                        style={{ backgroundColor: city.accentColor }}
                        aria-hidden="true"
                      />
                      <span>{city.name}</span>
                      {city.live && <span className="worldmap-live-tag">Live</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <aside className="worldmap-dossier" aria-label="Selected city details">
              <div className="worldmap-dossier-head">
                <div className="worldmap-dossier-meta">
                  <span>{selectedCity.region}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedCity.coordLabel}</span>
                </div>
                <h3 className="worldmap-dossier-title">{selectedCity.name}</h3>
                <p className="worldmap-dossier-tagline">{selectedCity.tagline}</p>
              </div>

              <div className="worldmap-stats-grid">
                <div className="worldmap-stat-cell">
                  <span className="worldmap-stat-label">Status</span>
                  <span className="worldmap-stat-val">
                    {selectedCity.live ? "Live" : "Roadmap"}
                  </span>
                </div>
                <div className="worldmap-stat-cell">
                  <span className="worldmap-stat-label">Storefronts</span>
                  <span className="worldmap-stat-val">
                    {selectedCity.live ? `${leasedCount}/${properties.length} leased` : "—"}
                  </span>
                </div>
                <div className="worldmap-stat-cell">
                  <span className="worldmap-stat-label">Agents</span>
                  <span className="worldmap-stat-val">
                    {selectedCity.live ? `${agents.length} in city` : "—"}
                  </span>
                </div>
                <div className="worldmap-stat-cell">
                  <span className="worldmap-stat-label">Local Time</span>
                  <span className="worldmap-stat-val">
                    {selectedCity.live
                      ? `${formatHour(timeOfDay)} · ${formatWeather(weather)}`
                      : "—"}
                  </span>
                </div>
              </div>

              {selectedCity.live && (
                <div className="worldmap-section">
                  <span className="worldmap-section-title">Districts</span>
                  <ul className="worldmap-landmarks">
                    <li>Central Plaza</li>
                    {DISTRICTS.map((d) => (
                      <li key={d.id}>{d.name}</li>
                    ))}
                    <li>Del Perro Pier</li>
                  </ul>
                </div>
              )}

              <div className="worldmap-dossier-actions">
                {selectedCity.live ? (
                  <>
                    <button type="button" className="worldmap-primary-btn" onClick={enterLiveCity}>
                      Enter {liveCity.name}
                    </button>
                    <button
                      type="button"
                      className="worldmap-secondary-btn"
                      onClick={() => setTab("street")}
                    >
                      Open street map
                    </button>
                  </>
                ) : (
                  <button type="button" className="worldmap-primary-btn" disabled>
                    Not connected yet
                  </button>
                )}
              </div>
            </aside>
          </div>
        ) : (
          <div className="worldmap-street-layout">
            <div className="worldmap-street-toolbar">
              <div className="worldmap-street-meta">
                <span>
                  Click a district, storefront, kiosk, plaza or agent to jump there.
                </span>
              </div>
            </div>

            <div className="worldmap-street-canvas-wrap">
              <svg
                className="worldmap-street-svg"
                viewBox={`0 0 ${STREET_W} ${STREET_H}`}
                role="img"
                aria-label="Street map of the live city: districts, storefronts, kiosks and agents"
              >
                <rect x={0} y={0} width={STREET_W} height={STREET_H} fill="#141f2e" />

                <rect
                  x={toStreetX(-60)}
                  y={toStreetY(-68)}
                  width={toStreetX(60) - toStreetX(-60)}
                  height={toStreetY(-50) - toStreetY(-68)}
                  rx={12}
                  fill="#192e28"
                  stroke="rgba(74, 222, 128, 0.2)"
                />
                <text x={toStreetX(0)} y={toStreetY(-60)} textAnchor="middle" className="street-hill-label">
                  S O L A N A &nbsp; H I L L S
                </text>

                <rect x={0} y={toStreetY(51)} width={STREET_W} height={STREET_H - toStreetY(51)} fill="#0d293e" />

                <rect
                  x={toStreetX(-50)}
                  y={toStreetY(-50)}
                  width={toStreetX(50) - toStreetX(-50)}
                  height={toStreetY(50) - toStreetY(-50)}
                  rx={6}
                  fill="#1b2824"
                  stroke="rgba(255,255,255,0.12)"
                />

                {ROAD_SEGMENTS.map((seg, i) => (
                  <g key={`st-road-${i}`}>
                    <rect
                      x={toStreetX(seg.x - seg.w / 2)}
                      y={toStreetY(seg.z - seg.d / 2)}
                      width={toStreetX(seg.x + seg.w / 2) - toStreetX(seg.x - seg.w / 2)}
                      height={toStreetY(seg.z + seg.d / 2) - toStreetY(seg.z - seg.d / 2)}
                      fill="#2d3748"
                    />
                    {seg.axis === "x" ? (
                      <line
                        x1={toStreetX(seg.x - seg.w / 2)}
                        y1={toStreetY(seg.z)}
                        x2={toStreetX(seg.x + seg.w / 2)}
                        y2={toStreetY(seg.z)}
                        stroke="#64748b"
                        strokeWidth={1}
                        strokeDasharray="6 5"
                      />
                    ) : (
                      <line
                        x1={toStreetX(seg.x)}
                        y1={toStreetY(seg.z - seg.d / 2)}
                        x2={toStreetX(seg.x)}
                        y2={toStreetY(seg.z + seg.d / 2)}
                        stroke="#64748b"
                        strokeWidth={1}
                        strokeDasharray="6 5"
                      />
                    )}
                  </g>
                ))}

                {/* Del Perro Pier & Ferris Wheel: drawn for orientation, not a camera preset */}
                <g>
                  <rect
                    x={toStreetX(-3.2)}
                    y={toStreetY(48)}
                    width={toStreetX(3.2) - toStreetX(-3.2)}
                    height={toStreetY(80) - toStreetY(48)}
                    rx={4}
                    fill="#6b4f3a"
                    stroke="#38bdf8"
                    strokeWidth={1.4}
                  />
                  <circle cx={toStreetX(0)} cy={toStreetY(77.5)} r={12} fill="none" stroke="#22d3ee" strokeWidth={2} />
                  <text x={toStreetX(7.5)} y={toStreetY(68)} className="street-landmark-label">
                    Del Perro Pier &amp; Ferris Wheel
                  </text>
                </g>

                {DISTRICTS.map((d) => {
                  const x = toStreetX(d.bounds.minX);
                  const y = toStreetY(d.bounds.minZ);
                  const w = toStreetX(d.bounds.maxX) - x;
                  const h = toStreetY(d.bounds.maxZ) - y;
                  const buildings = DISTRICT_BUILDINGS[d.id];

                  return (
                    <g key={`st-dist-${d.id}`}>
                      <rect
                        x={x}
                        y={y}
                        width={w}
                        height={h}
                        rx={6}
                        fill="#222d3d"
                        stroke={d.accentColor}
                        strokeOpacity={0.5}
                        strokeWidth={1.5}
                        className="street-clickable"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectPreset(d.id);
                          onClose();
                        }}
                      >
                        <title>{`${d.name} — jump to district`}</title>
                      </rect>
                      <text
                        x={toStreetX(d.center.x)}
                        y={toStreetY(d.center.z) + 4}
                        textAnchor="middle"
                        className="street-district-label"
                        style={{ fill: d.accentColor }}
                      >
                        {d.name}
                      </text>

                      {buildings.map((b, bIdx) => {
                        const propId = `tower:${d.id}:${bIdx}`;
                        const prop = properties.find((p) => p.id === propId);
                        const bx = toStreetX(d.center.x + b.dx - b.w / 2);
                        const by = toStreetY(d.center.z + b.dz - b.d / 2);
                        const bw = toStreetX(b.w) - toStreetX(0);
                        const bh = toStreetY(b.d) - toStreetY(0);
                        const tenant = prop?.tenant;

                        return (
                          <g
                            key={propId}
                            className="street-clickable"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (prop) {
                                onSelectProperty(prop);
                                onClose();
                              }
                            }}
                          >
                            <title>
                              {prop
                                ? `${prop.name} — ${tenant ? `${tenant.projectName} (leased)` : `vacant (${prop.rentEstimate})`}`
                                : d.name}
                            </title>
                            <rect
                              x={bx}
                              y={by}
                              width={bw}
                              height={bh}
                              rx={3}
                              fill={tenant ? tenant.brandColor : "#334155"}
                              fillOpacity={tenant ? 0.34 : 0.72}
                              stroke={tenant ? tenant.brandColor : d.accentColor}
                              strokeWidth={tenant ? 1.8 : 1}
                              strokeDasharray={tenant ? undefined : "3 2"}
                            />
                            <text
                              x={bx + bw * 0.5}
                              y={by + bh * 0.5 + 3}
                              textAnchor="middle"
                              className="street-building-label"
                            >
                              {tenant ? tenant.projectName.slice(0, 10) : "Vacant"}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  );
                })}

                {KIOSK_LOTS.map((lot) => {
                  const prop = properties.find((p) => p.id === lot.id);
                  const kx = toStreetX(lot.x - lot.w / 2);
                  const ky = toStreetY(lot.z - lot.d / 2);
                  const kw = toStreetX(lot.w) - toStreetX(0);
                  const kh = toStreetY(lot.d) - toStreetY(0);
                  const tenant = prop?.tenant;
                  return (
                    <g
                      key={lot.id}
                      className="street-clickable"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (prop) {
                          onSelectProperty(prop);
                          onClose();
                        }
                      }}
                    >
                      <title>{prop ? `${prop.name} (${tenant ? tenant.projectName : "vacant"})` : lot.name}</title>
                      <rect
                        x={kx}
                        y={ky}
                        width={kw}
                        height={kh}
                        rx={3}
                        fill={tenant ? tenant.brandColor : "#1e293b"}
                        fillOpacity={tenant ? 0.42 : 0.85}
                        stroke={tenant ? tenant.brandColor : "#38bdf8"}
                        strokeWidth={1.3}
                      />
                      <text
                        x={toStreetX(lot.x)}
                        y={toStreetY(lot.z) - 14}
                        textAnchor="middle"
                        className="street-landmark-label"
                      >
                        {tenant ? tenant.projectName : "Kiosk"}
                      </text>
                    </g>
                  );
                })}

                <g
                  className="street-clickable"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectPreset("plaza");
                    onClose();
                  }}
                >
                  <title>Central Plaza — jump here</title>
                  <circle
                    cx={toStreetX(0)}
                    cy={toStreetY(0)}
                    r={(PLAZA_RADIUS / (WORLD_MAX_X - WORLD_MIN_X)) * STREET_W}
                    fill="#3a414c"
                    stroke="#14f195"
                    strokeWidth={1.8}
                  />
                  <circle cx={toStreetX(0)} cy={toStreetY(0)} r={6} fill="#e2e8f0" />
                  <text x={toStreetX(0)} y={toStreetY(0) + 18} textAnchor="middle" className="street-landmark-label">
                    Central Plaza
                  </text>
                </g>

                {agents.map((agent) => (
                  <g
                    key={`st-ag-${agent.id}`}
                    ref={(el) => {
                      agentDotRefs.current[agent.id] = el;
                    }}
                    transform={`translate(${toStreetX(agent.position.x)}, ${toStreetY(agent.position.z)})`}
                    className="street-clickable"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectAgent(agent.id);
                      onClose();
                    }}
                  >
                    <title>{`${agent.name} (${agent.role})`}</title>
                    <circle cx={0} cy={0} r={6.5} fill={agent.color} stroke="#0f172a" strokeWidth={2} />
                    <text x={0} y={-10} textAnchor="middle" className="street-agent-label">
                      {agent.name}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
