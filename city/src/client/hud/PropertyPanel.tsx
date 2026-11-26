import { useEffect, useState } from "react";
import { DISTRICTS } from "../../shared/cityLayout";
import type { AgentId, CityProperty } from "../../shared/types";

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
            <div className="property-section-title">3D Building Billboard</div>
            <div className="property-billboard-box">
              {tenant.billboardImageUrl && (
                <img
                  src={tenant.billboardImageUrl}
                  alt={`${tenant.projectName} 3D billboard`}
                  className="property-billboard-preview"
                  referrerPolicy="no-referrer"
                />
              )}
              <input
                type="text"
                className="property-input"
                maxLength={140}
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Optional art style (e.g. neon grid, 3D vault crest)"
                aria-label="Billboard visual direction"
              />
              <button
                type="button"
                className="property-generate-btn"
                disabled={generatingBillboard}
                onClick={() => void handleGenerateBillboard()}
              >
                {generatingBillboard
                  ? "Generating Billboard…"
                  : tenant.billboardImageUrl
                    ? "Regenerate Billboard"
                    : "Generate Billboard"}
              </button>
              {billboardError && (
                <p className="property-error-text" role="alert">
                  {billboardError}
                </p>
              )}
            </div>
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
                      <span className="property-effect-tag">
                        3D FX: {svc.effect}
                      </span>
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
              Release Lease (Set For Lease)
            </button>
          </div>
        </div>
      ) : (
        <form className="property-panel-body" onSubmit={handleSubmit}>
          <div className="property-vacant-banner">
            <span className="property-status-badge is-vacant">For Lease</span>
            <span>
              Claim this {property.kind === "kiosk" ? "boulevard pad" : "tower"} to
              deploy a 3D billboard &amp; storefront live for all viewers.
            </span>
          </div>

          <div className="property-section">
            <div className="property-section-title">Quick-Fill Project Presets</div>
            <div className="property-presets-grid">
              {LEASE_PRESETS.map((preset) => (
                <button
                  key={preset.projectName}
                  type="button"
                  className="property-preset-btn"
                  onClick={() => applyPreset(preset)}
                >
                  <span
                    className="property-preset-dot"
                    style={{ backgroundColor: preset.brandColor }}
                    aria-hidden="true"
                  />
                  {preset.projectName}
                </button>
              ))}
            </div>
          </div>

          <label className="property-field">
            <span className="property-field-label">Agent / Project Name</span>
            <input
              type="text"
              className="property-input"
              maxLength={32}
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="e.g. Kamino Vault"
              required
            />
          </label>

          <label className="property-field">
            <span className="property-field-label">Billboard Tagline</span>
            <input
              type="text"
              className="property-input"
              maxLength={72}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Short pitch shown on 3D sign"
            />
          </label>

          <div className="property-field">
            <span className="property-field-label">Brand Accent Color</span>
            <div className="property-swatches">
              {BRAND_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`property-swatch-btn${brandColor === hex ? " is-selected" : ""}`}
                  style={{ backgroundColor: hex }}
                  onClick={() => setBrandColor(hex)}
                  aria-label={`Select color ${hex}`}
                />
              ))}
            </div>
          </div>

          <div className="property-section">
            <div className="property-section-title">AI Branded Billboard</div>
            <div className="property-billboard-box">
              {draftBillboardUrl && (
                <img
                  src={draftBillboardUrl}
                  alt="Generated billboard preview"
                  className="property-billboard-preview"
                  referrerPolicy="no-referrer"
                />
              )}
              <input
                type="text"
                className="property-input"
                maxLength={140}
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Optional art style (e.g. neon cyber grid)"
                aria-label="Billboard visual direction"
              />
              <button
                type="button"
                className="property-generate-btn"
                disabled={generatingBillboard}
                onClick={() => void handleGenerateBillboard()}
              >
                {generatingBillboard
                  ? "Generating Billboard…"
                  : draftBillboardUrl
                    ? "Regenerate Billboard"
                    : "Generate Billboard"}
              </button>
              {billboardError && (
                <p className="property-error-text" role="alert">
                  {billboardError}
                </p>
              )}
            </div>
          </div>

          <label className="property-field">
            <span className="property-field-label">Featured Service</span>
            <input
              type="text"
              className="property-input"
              maxLength={32}
              value={serviceName}
              onChange={(e) => setServiceName(e.target.value)}
              placeholder="e.g. Auto-Rebalance"
            />
          </label>

          <label className="property-field">
            <span className="property-field-label">Service Description</span>
            <input
              type="text"
              className="property-input"
              maxLength={90}
              value={serviceDescription}
              onChange={(e) => setServiceDescription(e.target.value)}
              placeholder="What this service executes for users"
            />
          </label>

          <button type="submit" className="property-submit-btn">
            Claim Lot &amp; Deploy 3D Sign
          </button>
        </form>
      )}
    </aside>
  );
}
