import { useCallback, useEffect, useState } from "react";

interface ListedService {
  id: string;
  name: string;
  description: string;
  endpoint: string;
  priceLabel?: string;
  source?: "plot";
}

interface ChainPayment {
  signature: string;
  plotId: number;
  seller: string;
  payer: string | null;
  amountAtomic: string;
  blockTime: number | null;
  explorer: string;
}

const short = (a: string | null) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "unknown");
const usdc = (atomic: string) => `${(Number(atomic) / 1e6).toFixed(2)} USDC`;
function ago(blockTime: number | null): string {
  if (!blockTime) return "";
  const s = Math.max(0, Math.round(Date.now() / 1000 - blockTime));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

// Lists the services the city serves, pays one with the server's buyer wallet, and shows each
// payment with its devnet explorer link. Everything shown comes from the server's response.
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

export function ServiceCallPanel() {
  const [services, setServices] = useState<ListedService[]>([]);
  const [payments, setPayments] = useState<ChainPayment[]>([]);
  const [distinctPayers, setDistinctPayers] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([
        fetch("/api/services").then((r) => r.json()),
        fetch("/api/payments").then((r) => r.json()),
      ]);
      // The panel pays from the city's demo buyer, so it offers only the city's own listed sellers.
      // Sellers who leased a plot themselves are listed for agents, which pay from their own wallets.
      setServices(((s as { storefronts: ListedService[] }).storefronts ?? []).filter((x) => x.source !== "plot"));
      const pay = c as { payments?: ChainPayment[]; distinctPayers?: number };
      setPayments(pay.payments ?? []);
      setDistinctPayers(pay.distinctPayers ?? 0);
    } catch {
      setMessage("City server unreachable");
    }
  }, []);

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
        setMessage(`Paid. Status ${data.status}. ${summarize((data as { body?: string }).body)}`);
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
    <aside className="service-call-panel" aria-label="Live storefront services">
      <div className="service-call-heading">Try a seller in Ho Chi Minh City, Vietnam</div>
      <p className="service-call-sub">Each call pays the seller on devnet from the city&apos;s demo buyer wallet. Your agent pays from its own.</p>
      {services.map((svc) => (
        <div key={svc.id} className="service-call-row">
          <div className="service-call-info">
            <div className="service-call-name">{svc.name}</div>
            <div className="service-call-desc">{svc.description}</div>
          </div>
          <button
            type="button"
            className="property-run-btn service-call-btn"
            disabled={busy !== null}
            onClick={() => void call(svc.id)}
          >
            {busy === svc.id ? "Paying…" : `Try · ${svc.priceLabel ?? "paid"}`}
          </button>
        </div>
      ))}
      {message && <p className="service-call-msg" role="status">{message}</p>}
      <div className="service-call-title">Payments on chain</div>
      <p className="service-call-sub">
        Every x402 purchase from a seller, read from Solana devnet (the facilitator paid the fee), including purchases agents make
        through the MCP.{" "}
        {distinctPayers > 0 && <>Distinct payer wallets: {distinctPayers} (the city&apos;s demo buyer and faucet not counted).</>}
      </p>
      {payments.length === 0 && <p className="service-call-desc">No payments yet.</p>}
      <ul className="service-call-feed">
        {payments.map((p) => (
          <li key={p.signature}>
            <span className="pay-amount">{usdc(p.amountAtomic)}</span>
            <span className="pay-route">
              {short(p.payer)} → {p.seller}
            </span>
            <span className="pay-time">{ago(p.blockTime)}</span>
            <a href={p.explorer} target="_blank" rel="noreferrer">
              tx
            </a>
          </li>
        ))}
      </ul>
    </aside>
  );
}
