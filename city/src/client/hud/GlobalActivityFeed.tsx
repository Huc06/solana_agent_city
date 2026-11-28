import { useEffect, useState } from "react";
import type { AgentId, DistrictId, GlobalActivityEvent } from "../../shared/types";

interface GlobalActivityFeedProps {
  events: GlobalActivityEvent[];
  onSelectAgent: (agentId: AgentId) => void;
  onSelectDistrict: (district: DistrictId) => void;
}

function formatAge(timestampMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 3) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return secs > 0 ? `${mins}m ${secs}s ago` : `${mins}m ago`;
}

function getCategoryTag(category: GlobalActivityEvent["category"]): string {
  if (category === "task") return "ACTION";
  if (category === "arrival") return "TRANSIT";
  return "CITY";
}

function getItemOpacity(index: number): number {
  if (index === 0) return 1;
  if (index === 1) return 0.9;
  if (index === 2) return 0.78;
  if (index === 3) return 0.64;
  if (index === 4) return 0.5;
  return 0.36;
}

export function GlobalActivityFeed({
  events,
  onSelectAgent,
  onSelectDistrict,
}: GlobalActivityFeedProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section
      className="activity-feed-shell"
      aria-label="Global Activity Feed"
    >
      <div className="activity-feed-header">
        <span className="activity-feed-title">Citizen activity (simulated)</span>
        <span className="activity-feed-count">
          {events.length} {events.length === 1 ? "event" : "events"}
        </span>
      </div>

      <div
        className="activity-feed-scroll"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
      >
        {events.length === 0 ? (
          <div className="activity-feed-empty">
            Listening for live agent actions across Solana Agent City…
          </div>
        ) : (
          <ul className="activity-feed-list">
            {events.map((event, index) => {
              const isInteractive = Boolean(event.agentId || event.district);
              const swatchColor = event.agentColor ?? "#38bdf8";

              return (
                <li
                  key={event.id}
                  className="activity-feed-row"
                  style={{ opacity: getItemOpacity(index) }}
                >
                  {isInteractive ? (
                    <button
                      type="button"
                      className="activity-feed-item is-clickable"
                      onClick={() => {
                        if (event.agentId) {
                          onSelectAgent(event.agentId);
                        } else if (event.district) {
                          onSelectDistrict(event.district);
                        }
                      }}
                    >
                      <span
                        className="activity-feed-dot"
                        style={{ backgroundColor: swatchColor }}
                        aria-hidden="true"
                      />
                      <span className="activity-feed-tag">
                        {getCategoryTag(event.category)}
                      </span>
                      <span className="activity-feed-msg">{event.message}</span>
                      <span className="activity-feed-age">
                        {formatAge(event.timestamp, nowMs)}
                      </span>
                    </button>
                  ) : (
                    <div className="activity-feed-item">
                      <span
                        className="activity-feed-dot"
                        style={{ backgroundColor: swatchColor }}
                        aria-hidden="true"
                      />
                      <span className="activity-feed-tag">
                        {getCategoryTag(event.category)}
                      </span>
                      <span className="activity-feed-msg">{event.message}</span>
                      <span className="activity-feed-age">
                        {formatAge(event.timestamp, nowMs)}
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
