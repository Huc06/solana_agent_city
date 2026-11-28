import { useCallback, useEffect, useState } from "react";

interface ListedService {
  id: string;
  name: string;
  description: string;
  endpoint: string;
  priceLabel?: string;
}

interface CallRecord {
  at: number;
  serviceId: string;
  name: string;
  status: number;
  ok: boolean;
  signature: string | null;
  explorer?: string | null;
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
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([
        fetch("/api/services").then((r) => r.json()),
        fetch("/api/services/calls").then((r) => r.json()),
      ]);
      setServices((s as { storefronts: ListedService[] }).storefronts ?? []);
      setCalls((c as { calls: CallRecord[] }).calls ?? []);
    } catch {
      setMessage("City server unreachable");
    }
  }, []);

  useEffect(() => {
    void refresh();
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
      const data = (await res.json()) as CallRecord & { error?: string };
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
      <div className="service-call-heading">Try a seller in Ho Chi Minh City</div>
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
      <div className="service-call-title">Recent payments</div>
      {calls.length === 0 && <p className="service-call-desc">No payments yet.</p>}
      <ul className="service-call-feed">
        {calls.map((c) => (
          <li key={`${c.at}-${c.serviceId}`}>
            <span>{c.name}</span>
            <span>{c.status}</span>
            {c.explorer ? (
              <a href={c.explorer} target="_blank" rel="noreferrer">
                view tx
              </a>
            ) : (
              <span>no settlement</span>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}
