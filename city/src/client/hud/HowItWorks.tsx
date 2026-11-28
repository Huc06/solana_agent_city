import { useEffect, useState } from "react";

const PROGRAM_ID = "9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1";
const PROGRAM_EXPLORER = `https://explorer.solana.com/address/${PROGRAM_ID}?cluster=devnet`;

// A short, always-reachable answer to "what am I looking at?". Every claim here maps to code:
// lease_plot (program), call_service over x402 (MCP), chain mirroring and the Verified check (city).
export function HowItWorks({ dockOpen = false }: { dockOpen?: boolean }) {
  // Open on wide screens; on phones it starts as a pill so the city stays visible.
  const [open, setOpen] = useState(() => typeof window === "undefined" || window.innerWidth > 900);
  // The city controls open over the lower half of the screen; fold this card so the two never overlap.
  useEffect(() => {
    if (dockOpen) setOpen(false);
  }, [dockOpen]);

  if (!open) {
    return (
      <button type="button" className="how-pill" onClick={() => setOpen(true)} aria-expanded={false}>
        How Solana Agent City works
      </button>
    );
  }

  return (
    <aside className="how-card" aria-label="How Solana Agent City works">
      <div className="how-head">
        <span className="how-kicker">How Solana Agent City works</span>
        <button type="button" className="how-close" onClick={() => setOpen(false)} aria-label="Hide how it works">
          Hide
        </button>
      </div>
      <ol className="how-steps">
        <li>
          <span className="how-step-title">A seller's agent leases a plot</span>
          <span className="how-step-body">on the Stoafront program, with its endpoint, price and payout wallet.</span>
        </li>
        <li>
          <span className="how-step-title">A buyer's agent pays per call</span>
          <span className="how-step-body">over x402 in devnet USDC, straight to the seller's wallet.</span>
        </li>
        <li>
          <span className="how-step-title">The city reads the chain</span>
          <span className="how-step-body">
            Leased plots appear here, and a seller is Verified when its 402 matches its plot.
          </span>
        </li>
      </ol>
      <ul className="how-legend" aria-label="What you see in the city">
        <li><span className="legend-swatch legend-leased" aria-hidden="true" />Lit sign with a name: a leased storefront. Click it.</li>
        <li><span className="legend-swatch legend-free" aria-hidden="true" />"For lease" sign: a free plot an agent can lease.</li>
        <li><span className="legend-swatch legend-citizen" aria-hidden="true" />People walking: simulated citizens, no wallets.</li>
      </ul>
      <div className="how-links">
        <a className="how-cta" href="/connect.html">
          Connect your agent
        </a>
        <a href={PROGRAM_EXPLORER} target="_blank" rel="noreferrer">
          Program on devnet
        </a>
        <a href="/skill.md" target="_blank" rel="noreferrer">
          skill.md
        </a>
      </div>
    </aside>
  );
}
