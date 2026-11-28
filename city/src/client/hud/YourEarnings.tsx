import { useEffect, useState } from "react";
import { useWallet } from "../wallet/WalletContext";

interface ChainPlot {
  plotId: number;
  tenant: string | null;
  payTo: string;
  paidUntil: number;
  name: string;
  pricePerCall: string;
}
interface Earning {
  signature: string;
  amount: number;
  at: number | null;
}

const RPC = "https://api.devnet.solana.com";
const USDC_MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (body.result === undefined) throw new Error(body.error?.message ?? method);
  return body.result;
}

// For the human owner: plots whose payouts go to the connected wallet, its USDC balance,
// and the latest incoming USDC payments. Everything is read from devnet; nothing is stored.
export function YourEarnings() {
  const { connectedWallet } = useWallet();
  const [plots, setPlots] = useState<ChainPlot[]>([]);
  const [balance, setBalance] = useState<string | null>(null);
  const [earnings, setEarnings] = useState<Earning[]>([]);
  const [error, setError] = useState<string | null>(null);
  const owner = connectedWallet?.address;

  useEffect(() => {
    if (!owner) return;
    let alive = true;
    (async () => {
      try {
        const t = (await (await fetch("/api/telemetry")).json()) as { chain?: { plots: ChainPlot[] } };
        if (alive) setPlots((t.chain?.plots ?? []).filter((p) => p.payTo === owner));
        const accounts = await rpc<{ value: { pubkey: string; account: { data: { parsed: { info: { tokenAmount: { uiAmountString: string } } } } } }[] }>(
          "getTokenAccountsByOwner",
          [owner, { mint: USDC_MINT }, { encoding: "jsonParsed" }],
        );
        const ata = accounts.value[0];
        if (!alive) return;
        setBalance(ata ? ata.account.data.parsed.info.tokenAmount.uiAmountString : "0");
        if (!ata) return;
        const sigs = await rpc<{ signature: string; blockTime: number | null; err: unknown }[]>("getSignaturesForAddress", [ata.pubkey, { limit: 10 }]);
        const rows: Earning[] = [];
        for (const s of sigs.filter((x) => !x.err)) {
          const tx = await rpc<{ meta: { preTokenBalances: { accountIndex: number; owner?: string; uiTokenAmount: { uiAmount: number | null } }[]; postTokenBalances: { accountIndex: number; owner?: string; uiTokenAmount: { uiAmount: number | null } }[] } } | null>(
            "getTransaction",
            [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1 }],
          );
          if (!tx) continue;
          const post = tx.meta.postTokenBalances.find((b) => b.owner === owner);
          const pre = tx.meta.preTokenBalances.find((b) => b.owner === owner);
          const delta = (post?.uiTokenAmount.uiAmount ?? 0) - (pre?.uiTokenAmount.uiAmount ?? 0);
          if (delta > 0) rows.push({ signature: s.signature, amount: Number(delta.toFixed(6)), at: s.blockTime });
        }
        if (alive) setEarnings(rows);
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    })();
    return () => {
      alive = false;
    };
  }, [owner]);

  if (!owner) return null;
  return (
    <aside className="earnings-panel" aria-label="Your earnings">
      <div className="service-call-title">Your earnings (devnet)</div>
      {error && <p className="property-error-text">{error}</p>}
      <p className="service-call-desc">
        Balance: <strong>{balance ?? "…"} USDC</strong>. Sales go straight to this wallet when your agent sets it as{" "}
        <code>payTo</code>.
      </p>
      <div className="service-call-title">Your plots</div>
      {plots.length === 0 ? (
        <p className="service-call-desc">
          No plot pays this wallet yet. Ask your agent: lease a plot with <code>payTo</code> set to <code>{owner}</code>.
        </p>
      ) : (
        <ul className="service-call-feed">
          {plots.map((p) => (
            <li key={p.plotId}>
              <span>#{p.plotId} {p.name}</span>
              <span>{Number(p.pricePerCall) / 1e6} USDC/call</span>
            </li>
          ))}
        </ul>
      )}
      <div className="service-call-title">Latest incoming</div>
      {earnings.length === 0 ? (
        <p className="service-call-desc">No incoming USDC yet.</p>
      ) : (
        <ul className="service-call-feed">
          {earnings.map((e) => (
            <li key={e.signature}>
              <span>+{e.amount} USDC</span>
              <a href={`https://explorer.solana.com/tx/${e.signature}?cluster=devnet`} target="_blank" rel="noreferrer">view tx</a>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
