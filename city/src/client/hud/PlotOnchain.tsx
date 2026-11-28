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

  const [service, setService] = useState<{ id: string; name: string; priceLabel?: string; description: string } | null>(null);
  const [buyNote, setBuyNote] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/services")
      .then((r) => r.json())
      .then((d: { storefronts: { id: string; name: string; priceLabel?: string; description: string; plotId?: number }[] }) => {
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
  const command = `lease_plot({ plotId: ${plotId}, name: "My service", endpoint: "https://your-endpoint", pricePerCallAtomic: "10000", payTo: "<your own wallet>", days: 1, dryRun: false })`;

  return (
    <div className="property-section">
      <div className="property-section-title">On-chain plot #{plotId}</div>
      {error && <p className="property-error-text">{error}</p>}
      {plot === undefined && !error && <p className="service-call-desc">Reading devnet…</p>}
      {plot !== undefined && !error && (
        leased ? (
          <>
          <p>
            Leased on devnet by <code>{short(plot!.tenant!)}</code> until{" "}
            {new Date(plot!.paidUntil * 1000).toLocaleString()}.{" "}
            <a href={`https://explorer.solana.com/address/${plot!.address}?cluster=devnet`} target="_blank" rel="noreferrer">
              view account
            </a>
          </p>
          {plot!.verification && (
            <p className={plot!.verification.verified ? "plot-verified" : "plot-unverified"}>
              {plot!.verification.verified ? "Verified" : "Not verified"}: {plot!.verification.reason}.
            </p>
          )}
          {service && (
            <div className="property-service-card">
              <div className="property-service-head">
                <span className="property-service-name">{service.name}</span>
                <span className="property-service-price">{service.priceLabel ?? ""}</span>
              </div>
              <p className="property-service-desc">{service.description}</p>
              <button type="button" className="property-run-btn" onClick={() => void buy()}>
                Try it (pays on devnet)
              </button>
              {buyNote && <p className="service-call-desc">{buyNote}</p>}
            </div>
          )}
          </>
        ) : (
          <p>Not leased on devnet. Rent is 0.01 USDC per day.</p>
        )
      )}
      {!leased && plot !== undefined && !error && (
        <ol className="plot-steps">
          <li>
            Connect your agent: open <a href="/connect.html" target="_blank" rel="noreferrer">Connect your agent</a> and add the tool.
          </li>
          <li>Ask your agent to create a devnet wallet (<code>wallet_create</code>) and fund it with USDC devnet.</li>
          <li>
            Ask your agent to lease this plot:
            <pre className="plot-command">{command}</pre>
          </li>
          <li>Reopen this panel. It reads the lease from devnet.</li>
        </ol>
      )}
    </div>
  );
}
