import { useEffect, useState } from "react";
import { DISTRICTS } from "../../shared/cityLayout";
import type { AgentId, CityProperty } from "../../shared/types";
import { PlotOnchain } from "./PlotOnchain";

interface PropertyPanelProps {
  property: CityProperty;
  onClose: () => void;
  onFocusAgent: (agentId: AgentId) => void;
}

// Leasing happens on chain: an agent calls `lease_plot` through the MCP, or the owner uses
// "Lease with wallet" in PlotOnchain. This panel shows the plot as the program records it.
export function PropertyPanel({ property, onClose, onFocusAgent }: PropertyPanelProps) {
  const district = DISTRICTS.find((d) => d.id === property.districtId);
  // Lease state read from the program: undefined while loading, then true or false.
  const [chainLeased, setChainLeased] = useState<boolean | undefined>(undefined);
  useEffect(() => setChainLeased(undefined), [property.plotId]);
  const [plotRefreshKey] = useState(0);

  const tenant = property.tenant;

  return (
    <aside
      className="property-panel"
      aria-label={`${property.name} storefront inspector`}
    >
      <div className="property-panel-header">
        <div>
          <div className="property-panel-kicker">
            <span className="property-kind-tag">
              {property.kind === "kiosk" ? "Avenue Kiosk" : "District Tower"}
            </span>
            <span className="property-district-name">
              {district?.name ?? property.districtId}
            </span>
          </div>
          <h2 className="property-panel-title">{property.name}</h2>
          <div className="property-panel-submeta">
            <span>{property.tierLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="property-rent-mono">{property.rentEstimate}</span>
          </div>
        </div>
        <button
          type="button"
          className="property-close-btn"
          onClick={onClose}
          aria-label="Close storefront panel"
        >
          ×
        </button>
      </div>

      {tenant ? (
        <div className="property-panel-body">
          <div className="property-brand-card">
            <div className="property-brand-top">
              <span
                className="property-brand-swatch"
                style={{ backgroundColor: tenant.brandColor }}
                aria-hidden="true"
              />
              <span className="property-brand-name">{tenant.projectName}</span>
              <span className="property-status-badge is-leased">Leased</span>
            </div>
            <p className="property-brand-tagline">{tenant.tagline}</p>

            {tenant.agentId && (
              <button
                type="button"
                className="property-concierge-btn"
                onClick={() => onFocusAgent(tenant.agentId!)}
              >
                Focus Concierge Agent
              </button>
            )}
          </div>

          <PlotOnchain plotId={property.plotId} refreshKey={plotRefreshKey} onStatus={setChainLeased} />
        </div>
      ) : (
        <div className="property-panel-body">
          <div className="property-vacant-banner">
            {chainLeased === true ? (
              <span className="property-status-badge is-leased">Leased on devnet</span>
            ) : (
              <span className="property-status-badge is-vacant">For Lease</span>
            )}
          </div>
          <PlotOnchain plotId={property.plotId} refreshKey={plotRefreshKey} onStatus={setChainLeased} />
          {chainLeased === false && (
            <p className="service-call-desc">
              Leasing is done by your agent, not here. Ask it to call <code>lease_plot</code> for plot #{property.plotId}, and set
              <code> payTo</code> to your own wallet so sales go straight to you. Connect your wallet to see your earnings.
            </p>
          )}
        </div>
      )}
    </aside>
  );
}
