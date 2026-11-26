import { useEffect, useState } from "react";
import { getDistrictLabel } from "../../shared/cityLayout";
import type {
  AgentActionEntry,
  AgentId,
  AgentMotionState,
  AgentSnapshot,
  DistrictId,
} from "../../shared/types";

interface AgentTooltipProps {
  agent: AgentSnapshot;
  align: "left" | "center" | "right";
  tooltipId: string;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onFocusAgent: (agentId: AgentId) => void;
  onFocusDistrict: (district: DistrictId) => void;
  onClose: () => void;
}

function formatRelativeAge(timestampMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 3) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return secs > 0 ? `${mins}m ${secs}s ago` : `${mins}m ago`;
}

function getStateEmoji(state: AgentMotionState): string {
  if (state === "dancing") return "🎉";
  if (state === "working") return "✨";
  if (state === "walking") return "🚶";
  return "💤";
}

function getSparklineColor(state: AgentMotionState): string {
  if (state === "dancing") return "#fb7185";
  if (state === "working") return "#fde047";
  if (state === "walking") return "#14f195";
  return "#94a3b8";
}

function getSparklineY(state: AgentMotionState): number {
  if (state === "dancing") return 2;
  if (state === "working") return 5;
  if (state === "walking") return 9;
  return 13;
}

function ActivitySparkline({
  recentActions,
  currentState,
  accentColor,
}: {
  recentActions: AgentActionEntry[];
  currentState: AgentMotionState;
  accentColor: string;
}) {
  const chronologicalStates: AgentMotionState[] = [
    ...[...recentActions].reverse().map((a) => a.state),
    currentState,
  ];
  const width = 64;
  const height = 16;
  const padX = 5;
  const count = chronologicalStates.length;
  const stepX = count > 1 ? (width - padX * 2) / (count - 1) : 0;

  const points = chronologicalStates.map((state, idx) => ({
    x: count > 1 ? padX + idx * stepX : width / 2,
    y: getSparklineY(state),
    state,
  }));

  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <svg
      className="agent-tooltip-sparkline"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Recent agent activity sparkline"
    >
      <line
        x1={padX}
        y1={8}
        x2={width - padX}
        y2={8}
        stroke="rgba(148, 163, 184, 0.2)"
        strokeWidth="1"
        strokeDasharray="2 2"
      />
      {points.length > 1 && (
        <polyline
          fill="none"
          stroke={accentColor}
          strokeOpacity={0.75}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylinePoints}
        />
      )}
      {points.map((pt, idx) => (
        <circle
          key={`${idx}-${pt.state}`}
          cx={pt.x}
          cy={pt.y}
          r={idx === points.length - 1 ? 2.6 : 2}
          fill={getSparklineColor(pt.state)}
          stroke="#0f172a"
          strokeWidth="0.9"
        />
      ))}
    </svg>
  );
}

export function AgentTooltip({
  agent,
  align,
  tooltipId,
  onMouseEnter,
  onMouseLeave,
  onFocusAgent,
  onFocusDistrict,
  onClose,
}: AgentTooltipProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const districtLabel = getDistrictLabel(agent.district);
  const isWalking = agent.state === "walking";
  const isWorking = agent.state === "working";
  const isDancing = agent.state === "dancing";
  const stateBadge = isWalking
    ? { label: "🚶 Walking", className: "is-walking" }
    : isDancing
      ? { label: "🎉 Dancing", className: "is-dancing" }
      : isWorking
        ? { label: "✨ Productive", className: "is-working" }
        : { label: "💤 Idle", className: "is-idle" };
  const etaSeconds =
    isWalking && agent.speed > 0.1
      ? Math.max(1, Math.ceil(agent.distanceRemaining / agent.speed))
      : 0;

  const recentActions: AgentActionEntry[] =
    agent.recentActions && agent.recentActions.length > 0
      ? agent.recentActions.slice(0, 3)
      : [
          {
            label: agent.lastAction,
            state: agent.state,
            district: agent.district,
            timestamp: agent.lastActionAt,
          },
        ];

  return (
    <div
      id={tooltipId}
      role="dialog"
      aria-label={`${agent.name} status details`}
      className={`agent-tooltip agent-tooltip-${align}`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="agent-tooltip-header">
        <div className="agent-tooltip-identity">
          <span
            className="agent-tooltip-swatch"
            style={{ backgroundColor: agent.color }}
            aria-hidden="true"
          />
          <div>
            <div className="agent-tooltip-name">{agent.name}</div>
            <div className="agent-tooltip-role">{agent.role}</div>
          </div>
        </div>
        <span className={`agent-tooltip-badge ${stateBadge.className}`}>
          {stateBadge.label}
        </span>
      </div>

      <div className="agent-tooltip-section">
        <div className="agent-tooltip-label-row">
          <span className="agent-tooltip-label">Current Status</span>
          <span className="agent-tooltip-meta">{districtLabel}</span>
        </div>
        <p className="agent-tooltip-text">{agent.currentAction}</p>
        <div className="agent-tooltip-telemetry">
          {isWalking ? (
            <>
              <span>
                {agent.originLabel ? `${agent.originLabel} -> ` : ""}
                {agent.targetLabel}
              </span>
              <span className="agent-tooltip-mono">
                {agent.distanceRemaining.toFixed(1)}m · ~{etaSeconds}s ·{" "}
                {agent.speed.toFixed(1)} m/s
              </span>
            </>
          ) : (
            <>
              <span>At {agent.targetLabel}</span>
              <span className="agent-tooltip-mono">
                ({Math.round(agent.position.x)}, {Math.round(agent.position.z)}) ·{" "}
                {agent.speed.toFixed(1)} m/s
              </span>
            </>
          )}
        </div>
      </div>

      <div className="agent-tooltip-section">
        <div className="agent-tooltip-label-row">
          <span className="agent-tooltip-label">
            Last {recentActions.length}{" "}
            {recentActions.length === 1 ? "Action" : "Actions"}
          </span>
          <ActivitySparkline
            recentActions={recentActions}
            currentState={agent.state}
            accentColor={agent.color}
          />
        </div>
        <ul className="agent-tooltip-history">
          {recentActions.map((entry, idx) => (
            <li
              key={`${entry.timestamp}-${idx}`}
              className={`agent-tooltip-history-item${idx === 0 ? " is-latest" : ""}`}
            >
              <span className="agent-tooltip-history-icon" aria-hidden="true">
                {getStateEmoji(entry.state)}
              </span>
              <span className="agent-tooltip-history-label">{entry.label}</span>
              <span className="agent-tooltip-history-age agent-tooltip-mono">
                {formatRelativeAge(entry.timestamp, nowMs)}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="agent-tooltip-actions">
        <button
          type="button"
          className="agent-tooltip-action-btn is-primary"
          onClick={() => onFocusAgent(agent.id)}
        >
          Focus Camera
        </button>
        <button
          type="button"
          className="agent-tooltip-action-btn"
          onClick={() => onFocusDistrict(agent.district)}
        >
          View {districtLabel}
        </button>
      </div>
    </div>
  );
}
