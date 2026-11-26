import { useEffect, useRef, useState } from "react";
import {
  DISTRICTS,
  DISTRICT_BUILDINGS,
  PLAZA_RADIUS,
  ROAD_SEGMENTS,
} from "../../shared/cityLayout";
import type {
  AgentId,
  AgentSnapshot,
  ClientPresenceState,
  DistrictId,
} from "../../shared/types";

interface MinimapProps {
  agents: AgentSnapshot[];
  agentsRef: React.MutableRefObject<AgentSnapshot[]>;
  clients: ClientPresenceState[];
  localClientId: string | null;
  onSelectAgent: (agentId: AgentId) => void;
  onSelectDistrict: (districtId: DistrictId) => void;
  onOpenWorldMap: () => void;
}

const VIEWBOX_SIZE = 220;
const HALF = VIEWBOX_SIZE / 2;
const SCALE = 2; // Maps [-55, +55] world XZ cleanly into [0, 220]

function toMapX(worldX: number): number {
  return HALF + worldX * SCALE;
}

function toMapY(worldZ: number): number {
  return HALF + worldZ * SCALE;
}

const DISTRICT_SHORT_LABELS: Record<Exclude<DistrictId, "plaza">, string> = {
  validator: "Validator",
  defi: "DeFi",
  foundry: "Foundry",
  commons: "Lofi",
};

function shortestAngleDiff(from: number, to: number): number {
  const diff = (to - from + Math.PI) % (Math.PI * 2);
  return diff < 0 ? diff + Math.PI : diff - Math.PI;
}

export function Minimap({
  agents,
  agentsRef,
  clients,
  localClientId,
  onSelectAgent,
  onSelectDistrict,
  onOpenWorldMap,
}: MinimapProps) {
  const [collapsed, setCollapsed] = useState(false);

  const markerRefs = useRef<Record<string, SVGGElement | null>>({});
  const headingRefs = useRef<Record<string, SVGGElement | null>>({});
  const smoothPosRef = useRef<
    Record<string, { x: number; z: number; yaw: number }>
  >({});

  // Smoothly update agent marker coordinates at 60fps from server-authoritative agentsRef
  useEffect(() => {
    if (collapsed) return;

    let frameId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const list = agentsRef.current;
      for (const agent of list) {
        let cur = smoothPosRef.current[agent.id];
        if (!cur) {
          cur = {
            x: agent.position.x,
            z: agent.position.z,
            yaw: agent.yaw,
          };
          smoothPosRef.current[agent.id] = cur;
        } else {
          const alpha = 1 - Math.exp(-14 * dt);
          cur.x += (agent.position.x - cur.x) * alpha;
          cur.z += (agent.position.z - cur.z) * alpha;
          cur.yaw += shortestAngleDiff(cur.yaw, agent.yaw) * alpha;
        }

        const groupEl = markerRefs.current[agent.id];
        if (groupEl) {
          groupEl.setAttribute(
            "transform",
            `translate(${toMapX(cur.x).toFixed(2)}, ${toMapY(cur.z).toFixed(2)})`,
          );
        }

        const headingEl = headingRefs.current[agent.id];
        if (headingEl) {
          const deg = (-cur.yaw * 180) / Math.PI;
          headingEl.setAttribute("transform", `rotate(${deg.toFixed(1)})`);
          headingEl.style.opacity = agent.state === "walking" ? "1" : "0.35";
        }
      }

      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [agentsRef, collapsed]);

  return (
    <aside className="minimap-card" aria-label="2D top-down city minimap">
      <div className="minimap-header">
        <div className="minimap-title-group">
          <span className="minimap-title">City Map</span>
          <span className="minimap-compass" title="North is up">
            N ↑
          </span>
        </div>
        <div className="minimap-actions">
          <button
            type="button"
            className="minimap-toggle"
            onClick={onOpenWorldMap}
            title="Open world map (M)"
          >
            World Map
          </button>
          <button
            type="button"
            className="minimap-toggle"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand minimap" : "Collapse minimap"}
          >
            {collapsed ? "Show" : "Hide"}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="minimap-body">
          <svg
            className="minimap-svg"
            viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
            role="img"
            aria-label="Top-down view of Solana Agent City districts, roads, plaza, and live agents"
          >
            {/* Outer terrain plateau */}
            <rect
              x={0}
              y={0}
              width={VIEWBOX_SIZE}
              height={VIEWBOX_SIZE}
              rx={10}
              fill="#192434"
            />

            {/* Subtle southern coastal water edge */}
            <rect
              x={0}
              y={toMapY(50)}
              width={VIEWBOX_SIZE}
              height={VIEWBOX_SIZE - toMapY(50)}
              fill="#1d3b4e"
              opacity={0.75}
            />

            {/* City plateau lawn grid */}
            <rect
              x={toMapX(-50)}
              y={toMapY(-50)}
              width={100 * SCALE}
              height={100 * SCALE}
              rx={4}
              fill="#22312a"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth={1}
            />

            {/* Paved roads & avenues */}
            {ROAD_SEGMENTS.map((seg, i) => (
              <g key={`mm-road-${i}`}>
                <rect
                  x={toMapX(seg.x - seg.w / 2)}
                  y={toMapY(seg.z - seg.d / 2)}
                  width={seg.w * SCALE}
                  height={seg.d * SCALE}
                  fill="#374151"
                />
                {seg.axis === "x" ? (
                  <line
                    x1={toMapX(seg.x - seg.w / 2)}
                    y1={toMapY(seg.z)}
                    x2={toMapX(seg.x + seg.w / 2)}
                    y2={toMapY(seg.z)}
                    stroke="#64748b"
                    strokeWidth={0.75}
                    strokeDasharray="3 3"
                  />
                ) : (
                  <line
                    x1={toMapX(seg.x)}
                    y1={toMapY(seg.z - seg.d / 2)}
                    x2={toMapX(seg.x)}
                    y2={toMapY(seg.z + seg.d / 2)}
                    stroke="#64748b"
                    strokeWidth={0.75}
                    strokeDasharray="3 3"
                  />
                )}
              </g>
            ))}

            {/* Four Rectangular Districts & Buildings */}
            {DISTRICTS.map((district) => {
              const padX = toMapX(district.bounds.minX);
              const padY = toMapY(district.bounds.minZ);
              const padW = (district.bounds.maxX - district.bounds.minX) * SCALE;
              const padH = (district.bounds.maxZ - district.bounds.minZ) * SCALE;
              const buildings = DISTRICT_BUILDINGS[district.id];

              return (
                <g
                  key={`mm-dist-${district.id}`}
                  className="minimap-clickable"
                  onClick={() => onSelectDistrict(district.id)}
                >
                  <title>{`Jump to ${district.name}`}</title>
                  <rect
                    x={padX}
                    y={padY}
                    width={padW}
                    height={padH}
                    rx={2.5}
                    fill="#2b3648"
                    stroke={district.accentColor}
                    strokeOpacity={0.55}
                    strokeWidth={1.1}
                  />

                  {/* Courtyard cross walkways */}
                  <rect
                    x={toMapX(district.center.x - 3.2)}
                    y={padY + 1}
                    width={6.4 * SCALE}
                    height={padH - 2}
                    fill="#384457"
                    opacity={0.7}
                  />
                  <rect
                    x={padX + 1}
                    y={toMapY(district.center.z - 3.2)}
                    width={padW - 2}
                    height={6.4 * SCALE}
                    fill="#384457"
                    opacity={0.7}
                  />

                  {/* Buildings inside district */}
                  {buildings.map((b, bIdx) => (
                    <rect
                      key={`mm-b-${district.id}-${bIdx}`}
                      x={toMapX(district.center.x + b.dx - b.w / 2)}
                      y={toMapY(district.center.z + b.dz - b.d / 2)}
                      width={b.w * SCALE}
                      height={b.d * SCALE}
                      rx={1.5}
                      fill={district.primaryColor}
                      stroke={district.accentColor}
                      strokeOpacity={0.45}
                      strokeWidth={0.8}
                    />
                  ))}

                  {/* District label centered in open courtyard */}
                  <text
                    x={toMapX(district.center.x)}
                    y={toMapY(district.center.z) + 3}
                    textAnchor="middle"
                    className="minimap-district-label"
                  >
                    {DISTRICT_SHORT_LABELS[district.id]}
                  </text>
                </g>
              );
            })}

            {/* New Urban Blocks & Southern Pier */}
            {[
              { x: -7.5, z: -40.5, w: 8.2, d: 13.4, c: "#334155", b: "#38bdf8" },
              { x: 7.5, z: -40.5, w: 8.2, d: 13.4, c: "#475569", b: "#ef4444" },
              { x: -7.5, z: 40.5, w: 8.2, d: 13.4, c: "#374151", b: "#f97316" },
              { x: 7.5, z: 40.5, w: 8.2, d: 13.4, c: "#1e1b4b", b: "#f472b6" },
              { x: -23.4, z: -7.7, w: 9.0, d: 7.8, c: "#7f1d1d", b: "#facc15" },
              { x: -23.4, z: 7.7, w: 9.0, d: 7.8, c: "#9a3412", b: "#f97316" },
              { x: -40.5, z: -7.5, w: 13.2, d: 8.2, c: "#7f1d1d", b: "#ef4444" },
              { x: -40.5, z: 7.5, w: 13.2, d: 8.2, c: "#334155", b: "#eab308" },
              { x: 23.4, z: -7.7, w: 9.0, d: 7.8, c: "#78350f", b: "#14f195" },
              { x: 23.4, z: 7.7, w: 9.0, d: 7.8, c: "#155e75", b: "#22d3ee" },
              { x: 40.5, z: -7.5, w: 13.2, d: 8.2, c: "#0c4a6e", b: "#38bdf8" },
              { x: 40.5, z: 7.5, w: 13.2, d: 8.2, c: "#57534e", b: "#facc15" },
            ].map((blk, i) => (
              <rect
                key={`mm-block-${i}`}
                x={toMapX(blk.x - blk.w / 2)}
                y={toMapY(blk.z - blk.d / 2)}
                width={blk.w * SCALE}
                height={blk.d * SCALE}
                rx={1.5}
                fill={blk.c}
                stroke={blk.b}
                strokeOpacity={0.55}
                strokeWidth={0.75}
              />
            ))}
            {/* Southern Boardwalk Pier */}
            <rect
              x={toMapX(-3.2)}
              y={toMapY(48)}
              width={6.4 * SCALE}
              height={32 * SCALE}
              rx={1.5}
              fill="#6b4f3a"
              stroke="#38bdf8"
              strokeOpacity={0.5}
              strokeWidth={0.75}
            />

            {/* Central Plaza */}
            <g
              className="minimap-clickable"
              onClick={() => onSelectDistrict("plaza")}
            >
              <title>Jump to Central Plaza</title>
              <circle
                cx={toMapX(0)}
                cy={toMapY(0)}
                r={PLAZA_RADIUS * SCALE}
                fill="#474c54"
                stroke="#cbd5e1"
                strokeOpacity={0.55}
                strokeWidth={1.2}
              />
              <circle
                cx={toMapX(0)}
                cy={toMapY(0)}
                r={4.7 * SCALE}
                fill="none"
                stroke="#14f195"
                strokeOpacity={0.7}
                strokeWidth={1}
              />
              <circle
                cx={toMapX(0)}
                cy={toMapY(0)}
                r={3.8 * SCALE}
                fill="none"
                stroke="#9945ff"
                strokeOpacity={0.7}
                strokeWidth={1}
              />
              <circle cx={toMapX(0)} cy={toMapY(0)} r={2.4} fill="#e2e8f0" />
            </g>

            {/* Remote Connected Viewer Cursors */}
            {clients
              .filter((c) => c.clientId !== localClientId && c.cursorWorld !== null)
              .map((c) => (
                <circle
                  key={`mm-peer-${c.clientId}`}
                  cx={toMapX(c.cursorWorld!.x)}
                  cy={toMapY(c.cursorWorld!.z)}
                  r={3.4}
                  fill="none"
                  stroke={c.color}
                  strokeWidth={1.4}
                  opacity={0.85}
                />
              ))}

            {/* Live Agent Markers (positions updated smoothly at 60fps via ref) */}
            {agents.map((agent) => (
              <g
                key={`mm-agent-${agent.id}`}
                ref={(el) => {
                  markerRefs.current[agent.id] = el;
                }}
                transform={`translate(${toMapX(agent.position.x)}, ${toMapY(agent.position.z)})`}
                className="minimap-clickable"
                onClick={() => onSelectAgent(agent.id)}
              >
                <title>{`Focus camera on ${agent.name} (${agent.state})`}</title>

                {/* Directional heading chevron */}
                <g
                  ref={(el) => {
                    headingRefs.current[agent.id] = el;
                  }}
                >
                  <polygon
                    points="0,9.5 -3,4.8 3,4.8"
                    fill={agent.color}
                  />
                </g>

                {/* Agent body dot */}
                <circle
                  cx={0}
                  cy={0}
                  r={4.8}
                  fill={agent.color}
                  stroke="#0f172a"
                  strokeWidth={1.8}
                />

                {/* Agent name label */}
                <text
                  x={0}
                  y={-7.5}
                  textAnchor="middle"
                  className="minimap-agent-label"
                >
                  {agent.name}
                </text>
              </g>
            ))}
          </svg>
        </div>
      )}
    </aside>
  );
}
