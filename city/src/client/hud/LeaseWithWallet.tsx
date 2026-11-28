import { useEffect, useMemo, useState } from "react";
import { address } from "@solana/kit";
import { useWallet } from "../wallet/WalletContext";
import {
  NotSentError,
  RENT_PER_DAY_ATOMIC,
  TREASURY_OWNER,
  TransactionFailedError,
  WalletRejectedError,
  ensureRentBalance,
  submitLease,
} from "../wallet/stoafrontInstructions";

interface ChainPlot {
  plotId: number;
  tenant: string | null;
  paidUntil: number;
}

interface LeaseWithWalletProps {
  plotId: number;
  onConfirmed: () => Promise<void>;
}

function formatUsdc(atomic: bigint): string {
  return (Number(atomic) / 1_000_000).toFixed(2);
}

function explorerUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${encodeURIComponent(signature)}?cluster=devnet`;
}

async function readPlot(plotId: number): Promise<ChainPlot | null> {
  const response = await fetch("/api/telemetry");
  const payload = await response.json() as {
    chain?: { ok: boolean; plots: ChainPlot[]; error?: string };
  };
  if (!response.ok || !payload.chain?.ok) {
    throw new Error(payload.chain?.error ?? "Chain read failed");
  }
  return payload.chain.plots.find((plot) => plot.plotId === plotId) ?? null;
}

// Browser-wallet flow for the Stoafront program. The key remains in the extension;
// this component only asks the wallet-standard feature to sign a serialized transaction.
export function LeaseWithWallet({ plotId, onConfirmed }: LeaseWithWalletProps) {
  const { connectedWallet, connectForLease, error: walletError } = useWallet();
  const [name, setName] = useState("My storefront");
  const [endpoint, setEndpoint] = useState("https://your-endpoint.example");
  const [pricePerCall, setPricePerCall] = useState("10000");
  const [days, setDays] = useState("1");
  const [payTo, setPayTo] = useState("");
  const [planOpen, setPlanOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [faucetNote, setFaucetNote] = useState<string | null>(null);

  // Starter USDC devnet from the city's faucet, for a browser wallet with no USDC yet.
  const getStarterUsdc = async () => {
    if (!connectedWallet) return;
    setFaucetNote("Requesting starter USDC…");
    try {
      const res = await fetch("/api/faucet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address: connectedWallet.address }),
      });
      const body = (await res.json()) as { error?: string; amountAtomic?: string };
      setFaucetNote(res.ok ? "0.05 USDC devnet sent to your wallet. It can take a few seconds to show." : (body.error ?? "Faucet failed."));
    } catch {
      setFaucetNote("Faucet unreachable.");
    }
  };

  useEffect(() => {
    if (!payTo && connectedWallet) setPayTo(connectedWallet.address);
  }, [connectedWallet, payTo]);

  const parsedDays = Number(days);
  const parsedPrice = useMemo(() => {
    try {
      return BigInt(pricePerCall);
    } catch {
      return null;
    }
  }, [pricePerCall]);
  const rent = Number.isInteger(parsedDays) && parsedDays > 0
    ? RENT_PER_DAY_ATOMIC * BigInt(parsedDays)
    : 0n;

  const openPlan = async () => {
    setMessage(null);
    setSignature(null);
    if (!connectedWallet) {
      const didConnect = await connectForLease();
      if (didConnect) setPlanOpen(true);
      return;
    }
    setPlanOpen(true);
  };

  const signLease = async () => {
    setMessage(null);
    setSignature(null);
    if (!connectedWallet) {
      setMessage("Connect wallet to lease.");
      return;
    }
    if (!connectedWallet.isDevnet) {
      setMessage("Switch the wallet to devnet before leasing.");
      return;
    }
    if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 365) {
      setMessage("Lease length must be between 1 and 365 days.");
      return;
    }
    if (!name.trim() || new TextEncoder().encode(name).length > 32) {
      setMessage("Name must be between 1 and 32 bytes.");
      return;
    }
    if (new TextEncoder().encode(endpoint).length > 200) {
      setMessage("Endpoint must be at most 200 bytes.");
      return;
    }
    if (parsedPrice === null || parsedPrice < 0n || parsedPrice > 18_446_744_073_709_551_615n) {
      setMessage("Price per call must be a valid u64 value.");
      return;
    }
    try {
      address(payTo);
    } catch {
      setMessage("Pay to must be a valid Solana address.");
      return;
    }

    setSubmitting(true);
    try {
      const currentPlot = await readPlot(plotId);
      if (currentPlot?.tenant && currentPlot.paidUntil > Date.now() / 1000) {
        setMessage(`This plot is leased until ${new Date(currentPlot.paidUntil * 1000).toLocaleString()}.`);
        return;
      }
      await ensureRentBalance(address(connectedWallet.address), parsedDays);
      setMessage("Awaiting wallet signature…");
      const submission = await submitLease(connectedWallet, plotId, {
        days: parsedDays,
        name: name.trim(),
        endpoint: endpoint.trim(),
        pricePerCall: parsedPrice,
        payTo,
      });
      setSignature(submission.signature);
      setMessage("Transaction sent. Waiting for finalization…");
      await submission.confirmed;
      await readPlot(plotId);
      await onConfirmed();
      setMessage(submission.sponsored ? "Lease finalized on devnet. Network fee paid by Kora." : "Lease finalized on devnet.");
    } catch (error) {
      if (error instanceof WalletRejectedError) {
        setMessage("Signature cancelled. Nothing was sent.");
      } else if (error instanceof NotSentError) {
        setMessage("Not sent. Try again.");
      } else if (error instanceof TransactionFailedError) {
        setSignature(error.signature);
        setMessage(`Transaction failed: ${JSON.stringify(error.programError)}`);
      } else if (error instanceof Error && error.message === "INSUFFICIENT_USDC") {
        setMessage(`You need ${formatUsdc(rent)} USDC devnet to lease for ${parsedDays} days.`);
      } else {
        setMessage(error instanceof Error ? error.message : "Unable to lease this plot.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="property-section wallet-lease" aria-label="Lease with wallet">
      <div className="property-section-title">Lease with wallet</div>
      {!planOpen ? (
        <button type="button" className="property-submit-btn" onClick={() => void openPlan()}>
          {connectedWallet ? "Lease with wallet" : "Connect wallet to lease"}
        </button>
      ) : (
        <>
          <div className="wallet-lease-fields">
            <label className="property-field">
              <span className="property-field-label">Name</span>
              <input className="property-input" value={name} maxLength={32} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="property-field">
              <span className="property-field-label">Endpoint</span>
              <input className="property-input" value={endpoint} maxLength={200} onChange={(event) => setEndpoint(event.target.value)} />
            </label>
            <label className="property-field">
              <span className="property-field-label">Price per call (atomic USDC)</span>
              <input className="property-input" inputMode="numeric" value={pricePerCall} onChange={(event) => setPricePerCall(event.target.value)} />
            </label>
            <label className="property-field">
              <span className="property-field-label">Days</span>
              <input className="property-input" type="number" min="1" max="365" value={days} onChange={(event) => setDays(event.target.value)} />
            </label>
            <label className="property-field">
              <span className="property-field-label">Pay to</span>
              <input className="property-input" value={payTo} onChange={(event) => setPayTo(event.target.value)} />
            </label>
          </div>

          <div className="wallet-lease-plan">
            <strong>Signing plan</strong>
            <dl>
              <dt>Plot</dt><dd>#{plotId}</dd>
              <dt>Name</dt><dd>{name || "(required)"}</dd>
              <dt>Endpoint</dt><dd>{endpoint || "(empty)"}</dd>
              <dt>Price/call</dt><dd>{pricePerCall || "0"} atomic USDC</dd>
              <dt>Days</dt><dd>{days || "0"}</dd>
              <dt>Rent</dt><dd>{formatUsdc(rent)} USDC devnet ({RENT_PER_DAY_ATOMIC.toString()} atomic/day × {days || "0"} days)</dd>
              <dt>Treasury</dt><dd><code>{TREASURY_OWNER}</code></dd>
              <dt>Pay to</dt><dd><code>{payTo || "Connect wallet"}</code></dd>
            </dl>
          </div>
          <p className="service-call-desc">Your wallet signs one devnet transaction. The city's fee sponsor pays the network fee, so you need USDC devnet but no SOL.</p>
          <p className="service-call-desc">
            No USDC devnet yet?{" "}
            <button type="button" className="wallet-btn" onClick={() => void getStarterUsdc()}>
              Get 0.05 starter USDC
            </button>
          </p>
          {faucetNote && <p className="service-call-desc" role="status">{faucetNote}</p>}
          <button type="button" className="property-submit-btn" disabled={submitting} onClick={() => void signLease()}>
            {submitting ? "Signing…" : "Sign lease"}
          </button>
        </>
      )}
      {(message || walletError) && <p role="alert" className="property-error-text">{message ?? walletError}</p>}
      {signature && (
        <p className="service-call-desc">
          Signature: <a href={explorerUrl(signature)} target="_blank" rel="noreferrer">{signature}</a>
        </p>
      )}
    </section>
  );
}
