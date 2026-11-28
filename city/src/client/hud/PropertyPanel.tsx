import { useEffect, useState } from "react";
import { DISTRICTS } from "../../shared/cityLayout";
import type { AgentId, CityProperty } from "../../shared/types";
import { PlotOnchain } from "./PlotOnchain";

interface PropertyPanelProps {
  property: CityProperty;
  onClose: () => void;
  onFocusAgent: (agentId: AgentId) => void;
  onLease: (input: {
    propertyId: string;
    projectName: string;
    tagline: string;
    brandColor: string;
    serviceName: string;
    serviceDescription: string;
    billboardImageUrl?: string;
  }) => void;
  onVacate: (propertyId: string) => void;
  onInvokeService: (propertyId: string, serviceId: string) => void;
  getOwnerToken: (propertyId: string) => string | undefined;
}

interface LeasePreset {
  projectName: string;
  tagline: string;
  brandColor: string;
  serviceName: string;
  serviceDescription: string;
}

const LEASE_PRESETS: LeasePreset[] = [
  {
    projectName: "Kamino Vault",
    tagline: "Automated Solana liquidity & yield loops",
    brandColor: "#38bdf8",
    serviceName: "Auto-Rebalance",
    serviceDescription: "Rebalance concentrated LP positions into the active range.",
  },
  {
    projectName: "Tensor Desk",
    tagline: "Real-time compressed NFT sweeps & bids",
    brandColor: "#14f195",
    serviceName: "Sweep Floor",
    serviceDescription: "Execute an instant collection floor sweep for visitors.",
  },
  {
    projectName: "Drift Perps",
    tagline: "Zero-latency perpetuals & vault strategies",
    brandColor: "#f59e0b",
    serviceName: "Hedge Delta",
    serviceDescription: "Deploy a delta-neutral funding hedge across perp markets.",
  },
  {
    projectName: "Orca Pool",
    tagline: "Whirlpool routing & fair-fee market making",
    brandColor: "#9945ff",
    serviceName: "Open Whirlpool",
    serviceDescription: "Spin up a concentrated liquidity pool quote in seconds.",
  },
];

const BRAND_SWATCHES = [
  "#14f195",
  "#38bdf8",
  "#f59e0b",
  "#9945ff",
  "#fb7185",
  "#22d3ee",
];

export function PropertyPanel({
  property,
  onClose,
  onFocusAgent,
  onLease,
  onVacate,
  onInvokeService,
  getOwnerToken,
}: PropertyPanelProps) {
  const district = DISTRICTS.find((d) => d.id === property.districtId);
  const [projectName, setProjectName] = useState("Kamino Vault");
  const [tagline, setTagline] = useState("Automated Solana liquidity & yield loops");
  const [brandColor, setBrandColor] = useState(
    district?.accentColor ?? "#14f195",
  );
  const [serviceName, setServiceName] = useState("Auto-Rebalance");
  const [serviceDescription, setServiceDescription] = useState(
    "Rebalance concentrated LP positions into the active range.",
  );
  const [customPrompt, setCustomPrompt] = useState("");
  const [draftBillboardUrl, setDraftBillboardUrl] = useState<string | undefined>(
    undefined,
  );
  const [generatingBillboard, setGeneratingBillboard] = useState(false);
  const [billboardError, setBillboardError] = useState<string | null>(null);
  const [invokedId, setInvokedId] = useState<string | null>(null);
  // Lease state read from the program: undefined while loading, then true or false.
  const [chainLeased, setChainLeased] = useState<boolean | undefined>(undefined);
  useEffect(() => setChainLeased(undefined), [property.plotId]);
  const [plotRefreshKey, setPlotRefreshKey] = useState(0);

  useEffect(() => {
    setBrandColor(district?.accentColor ?? "#14f195");
    setInvokedId(null);
    setDraftBillboardUrl(undefined);
    setBillboardError(null);
  }, [property.id, district?.accentColor]);

  useEffect(() => {
    if (!invokedId) return;
    const timer = window.setTimeout(() => setInvokedId(null), 950);
    return () => window.clearTimeout(timer);
  }, [invokedId]);

  const applyPreset = (preset: LeasePreset) => {
    setProjectName(preset.projectName);
    setTagline(preset.tagline);
    setBrandColor(preset.brandColor);
    setServiceName(preset.serviceName);
    setServiceDescription(preset.serviceDescription);
    setDraftBillboardUrl(undefined);
  };

  const tenant = property.tenant;

  const handleGenerateBillboard = async () => {
    setGeneratingBillboard(true);
    setBillboardError(null);

    try {
      const res = await fetch("/api/billboards/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId: property.id,
          projectName: tenant ? tenant.projectName : projectName.trim() || "Agent Project",
          tagline: tenant ? tenant.tagline : tagline.trim() || "Solana Agent Storefront",
          brandColor: tenant ? tenant.brandColor : brandColor,
          customPrompt: customPrompt.trim() || undefined,
          ownerToken: getOwnerToken(property.id),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        imageUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.imageUrl) {
        throw new Error(data.error || `Billboard request failed (${res.status})`);
      }

      if (!tenant) {
        setDraftBillboardUrl(data.imageUrl);
      }
    } catch (err) {
      setBillboardError(
        err instanceof Error ? err.message : "Failed to generate billboard image.",
      );
    } finally {
      setGeneratingBillboard(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectName.trim()) return;
    onLease({
      propertyId: property.id,
      projectName: projectName.trim(),
      tagline: tagline.trim() || "Solana Agent Storefront",
      brandColor,
      serviceName: serviceName.trim() || "Agent Service",
      serviceDescription:
        serviceDescription.trim() || "Run interactive service on Solana.",
      billboardImageUrl: draftBillboardUrl,
    });
    setDraftBillboardUrl(undefined);
  };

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

          <div className="property-section">
            <div className="property-section-title">Available Agent Services</div>
            <div className="property-services-list">
              {tenant.services.map((svc) => {
                const justTriggered = invokedId === svc.id;
                return (
                  <div key={svc.id} className="property-service-card">
                    <div className="property-service-head">
                      <span className="property-service-name">{svc.name}</span>
                      <span className="property-service-price">{svc.priceLabel}</span>
                    </div>
                    <p className="property-service-desc">{svc.description}</p>
                    <div className="property-service-foot">
                      
                      <button
                        type="button"
                        className={`property-run-btn${justTriggered ? " is-triggered" : ""}`}
                        onClick={() => {
                          setInvokedId(svc.id);
                          onInvokeService(property.id, svc.id);
                        }}
                      >
                        {justTriggered ? "Running FX…" : "Run Service"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="property-footer-actions">
            <button
              type="button"
              className="property-vacate-btn"
              onClick={() => onVacate(property.id)}
            >
              Release lease (demo, local)
            </button>
          </div>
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
