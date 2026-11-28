import { useEffect, useState } from "react";

interface ChainPlot {
  plotId: number;
  tenant: string | null;
  payTo: string;
  paidUntil: number;
  name: string;
  endpoint: string;
  address: string;
  verification?: { verified: boolean; reason: string };
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

// Reads this plot's state from the Stoafront program on devnet (through the city's telemetry)
// and shows how to lease it from an agent. Nothing here is local state.
export function PlotOnchain({
  plotId,
  refreshKey = 0,
  onStatus,
}: {
  plotId: number;
  refreshKey?: number;
  /** Tells the panel whether the plot is leased on devnet right now. */
  onStatus?: (leased: boolean) => void;
}) {
  const [plot, setPlot] = useState<ChainPlot | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  // Re-read while the panel is open, so a lease made by an agent shows up without reopening.
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/telemetry")
        .then((r) => r.json())
        .then((d: { chain?: { ok: boolean; plots: ChainPlot[]; error?: string } }) => {
          if (!alive) return;
          if (!d.chain?.ok) {
            setError(d.chain?.error ?? "Chain read failed");
            return;
          }
          setError(null);
          setPlot(d.chain.plots.find((p) => p.plotId === plotId) ?? null);
        })
        .catch(() => alive && setError("City server unreachable"));
    void load();
    const timer = window.setInterval(() => void load(), 10_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [plotId, refreshKey]);

  const [service, setService] = useState<{
    id: string;
    name: string;
    priceLabel?: string;
    description: string;
    verified?: boolean;
    verificationReason?: string;
    source?: "plot";
  } | null>(null);
  const [buyNote, setBuyNote] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/services")
      .then((r) => r.json())
      .then((d: { storefronts: { id: string; name: string; priceLabel?: string; description: string; plotId?: number; verified?: boolean; verificationReason?: string; source?: "plot" }[] }) => {
        if (alive) setService(d.storefronts.find((s) => s.plotId === plotId) ?? null);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [plotId]);
  const buy = async () => {
    if (!service) return;
    setBuyNote("Paying on devnet…");
    try {
      const res = await fetch("/api/services/call", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ serviceId: service.id }),
      });
      const d = (await res.json()) as { status?: number; body?: string; explorer?: string | null; error?: string };
      if (!res.ok || d.error) return setBuyNote(d.error ?? "Call failed");
      let ref = "";
      try {
        const j = JSON.parse(d.body ?? "{}") as Record<string, unknown>;
        ref = String(j.confirmation ?? j.booking ?? "");
      } catch {
        /* not JSON */
      }
      setBuyNote(d.explorer ? `Paid. ${ref} · ${d.explorer}` : `No payment settled. Status ${d.status}.`);
    } catch {
      setBuyNote("Call failed");
    }
  };

  const now = Date.now() / 1000;
  const leased = Boolean(plot && plot.tenant && plot.paidUntil > now);
  useEffect(() => {
    if (plot !== undefined) onStatus?.(leased);
  }, [plot, leased, onStatus]);
  const prompt = `Use the stoafront tools. Lease plot ${plotId} in Solana Agent City for 1 day for my shop "My shop". My x402 endpoint is https://your-endpoint; use its price, and pay to the wallet in its 402. Make a devnet wallet and get starter USDC first if you have none. Do a dry run and show me the plan before you sign.`;
  const command = [
    "lease_plot({",
    `  plotId: ${plotId},`,
    '  name: "My shop",',
    '  endpoint: "https://your-endpoint",',
    '  pricePerCallAtomic: "10000",   // 0.01 USDC per call',
    '  payTo: "<your wallet>",        // where sales are paid',
    "  days: 1,                        // 0.01 USDC rent per day",
    "  dryRun: false",
    "})",
  ].join("\n");
  const [copied, setCopied] = useState(false);
  // This seller's recent on-chain sales, from the same read-back the purchases list uses.
  const [sales, setSales] = useState<{ purchases: number; amountAtomic: string; payers: number } | null>(null);
  useEffect(() => {
    let stop = false;
    fetch("/api/payments")
      .then((r) => r.json())
      .then((d: { sellers?: { plotId: number; purchases: number; amountAtomic: string; payers: number }[] }) => {
        if (stop) return;
        const row = (d.sellers ?? []).find((x) => x.plotId === plotId);
        setSales(row ? { purchases: row.purchases, amountAtomic: row.amountAtomic, payers: row.payers } : null);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [plotId, refreshKey]);
  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="property-section">
      <div className="property-section-title">On-chain plot #{plotId}</div>
      {error && <p className="property-error-text">{error}</p>}
      {plot === undefined && !error && <p className="service-call-desc">Reading devnet…</p>}
      {plot !== undefined && !error && (
        leased ? (
          <>
          <dl className="plot-facts">
            <dt>Tenant</dt>
            <dd><code>{short(plot!.tenant!)}</code></dd>
            <dt>Lease ends</dt>
            <dd>{new Date(plot!.paidUntil * 1000).toLocaleString()}</dd>
            {sales && (
              <>
                <dt>Recent sales</dt>
                <dd>
                  {sales.purchases} {sales.purchases === 1 ? "purchase" : "purchases"} · {(Number(sales.amountAtomic) / 1e6).toFixed(2)} USDC ·{" "}
                  {sales.payers} {sales.payers === 1 ? "payer" : "payers"}
                </dd>
              </>
            )}
            <dt>Account</dt>
            <dd>
              <a href={`https://explorer.solana.com/address/${plot!.address}?cluster=devnet`} target="_blank" rel="noreferrer">
                Open in Solana Explorer
              </a>
            </dd>
          </dl>
          {plot!.verification && (
            <p className="plot-status">
              <span className={plot!.verification.verified ? "chip chip-success" : "chip chip-warning"}>
                {plot!.verification.verified ? "Verified" : "Not verified"}
              </span>
              <span className="plot-status-reason">{plot!.verification.reason}</span>
            </p>
          )}
          {service && (
            <div className="property-service-card">
              <div className="property-service-head">
                <span className="property-service-name">{service.name}</span>
                <span className="property-service-price">{service.priceLabel ?? ""}</span>
              </div>
              <p className="property-service-desc">{service.description}</p>
              {service.verified !== true ? (
                <p className="refusal-note" role="note">
                  <strong>Agents won&apos;t pay this storefront.</strong>{" "}
                  {service.verificationReason ?? "Its offer does not match its plot."}. A buyer&apos;s agent checks this before paying.
                </p>
              ) : service.source === "plot" ? (
                <p className="service-call-desc">
                  Verified. Buy with your own agent: <code>call_service {service.id}</code>.
                </p>
              ) : (
                <>
                  <button type="button" className="property-run-btn" onClick={() => void buy()}>
                    Try it (pays on devnet)
                  </button>
                  {buyNote && <p className="service-call-desc">{buyNote}</p>}
                </>
              )}
            </div>
          )}
          </>
        ) : (
          <p className="plot-free">This plot is free. Rent is 0.01 USDC a day, and your agent can lease it in two steps.</p>
        )
      )}
      {!leased && plot !== undefined && !error && (
        <div className="lease-steps">
          <div className="lease-step">
            <span className="lease-step-num">1</span>
            <div>
              <div className="lease-step-title">Connect your agent</div>
              <div className="lease-step-body">
                One command adds the tools to Claude Code or Cursor.{" "}
                <a href="/connect.html" target="_blank" rel="noreferrer">Open the Connect page</a>
              </div>
            </div>
          </div>
          <div className="lease-step">
            <span className="lease-step-num">2</span>
            <div className="lease-step-main">
              <div className="lease-step-title">Paste this into your agent</div>
              <div className="prompt-card">
                <p className="prompt-text">{prompt}</p>
                <button type="button" className="btn-primary-soft prompt-copy" onClick={() => void copyPrompt()}>
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <details className="raw-call">
                <summary>Or call the tool directly</summary>
                <pre className="plot-command">{command}</pre>
              </details>
            </div>
          </div>
          <p className="lease-step-foot">This panel updates by itself when the lease lands on devnet.</p>
        </div>
      )}
    </div>
  );
}
