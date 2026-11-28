import { useCallback, useEffect, useRef, useState } from "react";

interface ListedService {
  id: string;
  name: string;
  description: string;
  endpoint: string;
  priceLabel?: string;
  plotId?: number;
  verified?: boolean;
  source?: "plot";
}

interface SellerStats {
  plotId: number;
  seller: string;
  purchases: number;
  amountAtomic: string;
  payers: number;
}

export interface ChainPayment {
  signature: string;
  plotId: number;
  seller: string;
  payer: string | null;
  amountAtomic: string;
  blockTime: number | null;
  explorer: string;
}

const short = (a: string | null) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "unknown");
const usdc = (atomic: string) => `${(Number(atomic) / 1e6).toFixed(2)}`;
function ago(blockTime: number | null): string {
  if (!blockTime) return "";
  const s = Math.max(0, Math.round(Date.now() / 1000 - blockTime));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

// Shows the seller's confirmation code or quote in one line, if the answer has one.
function summarize(body?: string): string {
  try {
    const j = JSON.parse(body ?? "{}") as Record<string, unknown>;
    const ref = j.confirmation ?? j.booking;
    return ref ? `${String(j.seller ?? "")}: ${String(ref)}` : "";
  } catch {
    return "";
  }
}

// Sellers in the city and the x402 purchases the chain recorded for them. The panel collapses to
// its header, and it collapses on its own while the city controls are open so the two never overlap.
export function ServiceCallPanel({
  dockOpen = false,
  onLocate,
  onNewPurchase,
}: {
  dockOpen?: boolean;
  onLocate?: (plotId: number) => void;
  onNewPurchase?: (payment: ChainPayment) => void;
}) {
  // Signatures already shown, so only purchases that land while the page is open light up the city.
  const seenRef = useRef<Set<string> | null>(null);
  const [open, setOpen] = useState(true);
  const [services, setServices] = useState<ListedService[]>([]);
  const [payments, setPayments] = useState<ChainPayment[]>([]);
  const [distinctPayers, setDistinctPayers] = useState(0);
  const [leaders, setLeaders] = useState<SellerStats[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (dockOpen) setOpen(false);
  }, [dockOpen]);

  const refresh = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([
        fetch("/api/services").then((r) => r.json()),
        fetch("/api/payments").then((r) => r.json()),
      ]);
      // The panel pays from the city's demo buyer, so it offers only the city's own listed sellers.
      // Sellers who leased a plot themselves are listed for agents, which pay from their own wallets.
      setServices(((s as { storefronts: ListedService[] }).storefronts ?? []).filter((x) => x.source !== "plot"));
      const pay = c as { payments?: ChainPayment[]; distinctPayers?: number; sellers?: SellerStats[] };
      setLeaders(pay.sellers ?? []);
      const list = pay.payments ?? [];
      if (seenRef.current === null) {
        seenRef.current = new Set(list.map((x) => x.signature));
      } else {
        for (const x of list) {
          if (!seenRef.current.has(x.signature)) {
            seenRef.current.add(x.signature);
            onNewPurchase?.(x);
          }
        }
      }
      setPayments(list);
      setDistinctPayers(pay.distinctPayers ?? 0);
    } catch {
      setMessage("City server unreachable");
    }
  }, [onNewPurchase]);

  useEffect(() => {
    void refresh();
    // The server reads chain payments every 20 s; poll a little faster so new ones show promptly.
    const timer = window.setInterval(() => void refresh(), 10_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function call(serviceId: string) {
    setBusy(serviceId);
    setMessage(null);
    try {
      const res = await fetch("/api/services/call", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ serviceId }),
      });
      const data = (await res.json()) as { status: number; signature: string | null; error?: string; body?: string };
      if (!res.ok || data.error) {
        setMessage(data.error ?? "Call failed");
      } else if (data.signature) {
        setMessage(`Paid. Status ${data.status}. ${summarize(data.body)}`);
      } else {
        setMessage(`No payment settled. Status ${data.status}.`);
      }
      await refresh();
    } catch {
      setMessage("Call failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <aside className={`service-call-panel${open ? "" : " is-collapsed"}`} aria-label="Sellers and on-chain purchases">
      <div className="panel-head">
        <div className="panel-head-text">
          <div className="service-call-heading">Sellers in Ho Chi Minh City, Vietnam</div>
          {!open && (
            <div className="panel-head-meta">
              {services.length} sellers · {payments.length} purchases on chain
            </div>
          )}
        </div>
        <button
          type="button"
          className="panel-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Hide" : "Show"}
        </button>
      </div>

      {open && (
        <div className="panel-body">
          <p className="service-call-sub">
            Try one here: the city&apos;s demo buyer pays on devnet. Your own agent pays from its wallet.
          </p>
          <ul className="seller-list">
            {services.map((svc) => (
              <li key={svc.id} className="seller-row">
                <div className="seller-info">
                  {svc.plotId != null && onLocate ? (
                    <button type="button" className="seller-name seller-locate" onClick={() => onLocate(svc.plotId!)} title="Show this storefront in the city">
                      {svc.name}
                      <svg viewBox="0 0 16 16" aria-hidden="true" className="chip-icon">
                        <path d="M8 1.8a4.4 4.4 0 0 0-4.4 4.4c0 3.3 4.4 8 4.4 8s4.4-4.7 4.4-8A4.4 4.4 0 0 0 8 1.8zm0 6a1.6 1.6 0 1 1 0-3.2 1.6 1.6 0 0 1 0 3.2z" fill="currentColor" />
                      </svg>
                    </button>
                  ) : (
                    <div className="seller-name">{svc.name}</div>
                  )}
                  <div className="seller-chips">
                    {svc.plotId != null && <span className="chip">Plot {svc.plotId}</span>}
                    {svc.verified === true ? (
                      <span className="chip chip-success">
                        <svg viewBox="0 0 16 16" aria-hidden="true" className="chip-icon">
                          <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        Verified
                      </span>
                    ) : (
                      <span className="chip chip-warning">Not verified</span>
                    )}
                  </div>
                  <div className="seller-desc">{svc.description}</div>
                </div>
                <button
                  type="button"
                  className="btn-primary-soft"
                  disabled={busy !== null}
                  onClick={() => void call(svc.id)}
                >
                  {busy === svc.id ? "Paying…" : `Try · ${svc.priceLabel ?? "paid"}`}
                </button>
              </li>
            ))}
          </ul>
          {message && <p className="service-call-msg" role="status">{message}</p>}

          {leaders.length > 0 && (
            <>
              <div className="section-title">Top sellers right now</div>
              <p className="service-call-sub">Ranked by recent purchases on chain.</p>
              <ol className="leaderboard">
                {leaders.slice(0, 5).map((l, i) => {
                  const top = leaders[0]?.purchases || 1;
                  return (
                    <li key={l.plotId}>
                      <span className="lb-rank">{i + 1}</span>
                      <span className="lb-main">
                        <button type="button" className="lb-name" onClick={() => onLocate?.(l.plotId)} title="Show in city">
                          {l.seller}
                        </button>
                        <span className="lb-bar" aria-hidden="true"><span style={{ width: `${Math.max(8, (l.purchases / top) * 100)}%` }} /></span>
                      </span>
                      <span className="lb-stats">
                        {l.purchases} · {usdc(l.amountAtomic)} USDC · {l.payers} {l.payers === 1 ? "payer" : "payers"}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </>
          )}

          <div className="section-title">Purchases on chain</div>
          <p className="service-call-sub">
            x402 purchases read from Solana devnet, including ones agents make through the MCP. Each links to its
            transaction.
            {distinctPayers > 0 && <> {distinctPayers} distinct payer wallets (the city&apos;s demo buyer and faucet not counted).</>}
          </p>
          {payments.length === 0 && <p className="seller-desc">No purchases yet.</p>}
          <ul className="receipt-list">
            {payments.map((p) => (
              <li key={p.signature}>
                <a className="receipt" href={p.explorer} target="_blank" rel="noreferrer" title="Open the transaction in Solana Explorer (devnet)">
                  <span className="receipt-amount">
                    {usdc(p.amountAtomic)}
                    <span className="receipt-unit">USDC</span>
                  </span>
                  <span className="receipt-route">
                    <span className="receipt-seller">{p.seller}</span>
                    <span className="receipt-payer">from {short(p.payer)}</span>
                  </span>
                  <span className="receipt-time">{ago(p.blockTime)}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
