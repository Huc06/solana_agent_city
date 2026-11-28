import type { OnchainPlot } from "./chainPlots";

// Reads x402 purchases (USDC into a leased plot's payout wallet, fee paid by the facilitator) from devnet. Payments that agents make
// through the MCP go straight from buyer to seller and never touch this server, so the chain is the
// only place to see them. Read-only: one getSignaturesForAddress per payout token account per sync,
// and one getTransaction per new signature. Nothing here is invented: every event has a signature.

const RPC_URL = process.env.SOLANA_DEVNET_RPC ?? "https://api.devnet.solana.com";
const USDC_DEVNET = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const SYSTEM = "11111111111111111111111111111111";
const MAX_EVENTS = 40;
const SIGNATURES_PER_ACCOUNT = 10;
const ATA_RECHECK_MS = 5 * 60_000; // a wallet with no USDC account yet is checked again later
const PAUSE_MS = 250; // keeps the public devnet RPC under its rate limit
const MAX_TX_READS_PER_SYNC = 12; // the rest are read on the next sync

export interface ChainPayment {
  signature: string;
  plotId: number;
  seller: string;
  payTo: string;
  payer: string | null;
  amountAtomic: string;
  blockTime: number | null;
  explorer: string;
}

const events: ChainPayment[] = [];
const seen = new Set<string>();
const tokenAccountByOwner = new Map<string, { account: string | null; checkedAt: number }>();
let running = false;

const pause = () => new Promise((r) => setTimeout(r, PAUSE_MS));

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json()) as { result?: T; error?: { message: string } };
  if (json.error) throw new Error(`${method}: ${json.error.message}`);
  return json.result as T;
}

interface TokenBalance {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string };
}

// The payout wallet's USDC change in this transaction, and the wallet whose USDC went down most.
function readTransfer(
  meta: { preTokenBalances?: TokenBalance[]; postTokenBalances?: TokenBalance[] },
  payTo: string,
): { received: bigint; payer: string | null } {
  const change = new Map<string, bigint>();
  for (const b of meta.preTokenBalances ?? []) {
    if (b.mint !== USDC_DEVNET || !b.owner) continue;
    change.set(b.owner, (change.get(b.owner) ?? 0n) - BigInt(b.uiTokenAmount.amount));
  }
  for (const b of meta.postTokenBalances ?? []) {
    if (b.mint !== USDC_DEVNET || !b.owner) continue;
    change.set(b.owner, (change.get(b.owner) ?? 0n) + BigInt(b.uiTokenAmount.amount));
  }
  const received = change.get(payTo) ?? 0n;
  let payer: string | null = null;
  let lowest = 0n;
  for (const [owner, delta] of change) {
    if (owner !== payTo && delta < lowest) {
      lowest = delta;
      payer = owner;
    }
  }
  return { received, payer };
}

async function payoutTokenAccount(owner: string): Promise<string | null> {
  const cached = tokenAccountByOwner.get(owner);
  if (cached && (cached.account || Date.now() - cached.checkedAt < ATA_RECHECK_MS)) return cached.account;
  const res = await rpc<{ value: { pubkey: string }[] }>("getTokenAccountsByOwner", [
    owner,
    { mint: USDC_DEVNET },
    { encoding: "jsonParsed" },
  ]);
  const account = res.value[0]?.pubkey ?? null;
  tokenAccountByOwner.set(owner, { account, checkedAt: Date.now() });
  return account;
}

// Called after each chain sync. Overlapping runs are skipped. `notSales` lists wallets whose
// transfers are not sales (the city faucet sending starter USDC), so they are left out.
export async function refreshPayments(plots: OnchainPlot[], notSales: string[] = []): Promise<void> {
  if (running) return;
  running = true;
  try {
    const now = Date.now() / 1000;
    const leased = plots.filter((p) => p.tenant && p.paidUntil > now && p.payTo !== SYSTEM);
    let txReads = 0;
    const byPayTo = new Map<string, OnchainPlot>();
    for (const p of leased) if (!byPayTo.has(p.payTo)) byPayTo.set(p.payTo, p);

    for (const [payTo, plot] of byPayTo) {
      try {
        const account = await payoutTokenAccount(payTo);
        await pause();
        if (!account) continue;
        const sigs = await rpc<{ signature: string; err: unknown; blockTime: number | null }[]>(
          "getSignaturesForAddress",
          [account, { limit: SIGNATURES_PER_ACCOUNT }],
        );
        await pause();
        for (const s of sigs.reverse()) {
          if (s.err || seen.has(s.signature)) continue;
          if (txReads >= MAX_TX_READS_PER_SYNC) break;
          txReads += 1;
          const tx = await rpc<{
            meta: { preTokenBalances?: TokenBalance[]; postTokenBalances?: TokenBalance[] };
            transaction?: { message?: { accountKeys?: { pubkey: string }[] } };
          } | null>(
            "getTransaction",
            [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }],
          );
          await pause();
          if (!tx) continue; // not available yet; picked up on a later sync
          seen.add(s.signature);
          const { received, payer } = readTransfer(tx.meta, payTo);
          if (received <= 0n) continue; // outgoing, for example a withdrawal to the owner
          if (payer && notSales.includes(payer)) continue; // starter USDC from the city faucet
          // An x402 purchase is settled by the facilitator, which pays the fee. A payer that paid its
          // own fee made a direct transfer (for example funding a seller), so it is not counted as a sale.
          const feePayer = tx.transaction?.message?.accountKeys?.[0]?.pubkey;
          if (!feePayer || feePayer === payer) continue;
          events.push({
            signature: s.signature,
            plotId: plot.plotId,
            seller: plot.name || `Plot ${plot.plotId}`,
            payTo,
            payer,
            amountAtomic: received.toString(),
            blockTime: s.blockTime,
            explorer: `https://explorer.solana.com/tx/${s.signature}?cluster=devnet`,
          });
        }
      } catch (e) {
        console.error("[chain payments]", (e as Error).message);
      }
    }
    events.sort((a, b) => (b.blockTime ?? 0) - (a.blockTime ?? 0));
    events.splice(MAX_EVENTS);
  } finally {
    running = false;
  }
}

// Recent payments, newest first. `exclude` lists the city's own wallets (demo buyer, faucet), so
// the distinct-payer count only counts outside wallets.
export interface SellerStats {
  plotId: number;
  seller: string;
  purchases: number;
  amountAtomic: string;
  payers: number;
}

export function recentPayments(exclude: string[] = []): {
  payments: ChainPayment[];
  distinctPayers: number;
  totalPurchases: number;
  sellers: SellerStats[];
} {
  const outside = new Set(events.map((e) => e.payer).filter((p): p is string => Boolean(p) && !exclude.includes(p!)));
  // Totals per seller over the purchases kept here (the latest signatures of each seller's account),
  // ranked by number of purchases, then by USDC.
  const bySeller = new Map<number, { seller: string; purchases: number; amount: bigint; payers: Set<string> }>();
  for (const e of events) {
    const row = bySeller.get(e.plotId) ?? { seller: e.seller, purchases: 0, amount: 0n, payers: new Set<string>() };
    row.purchases += 1;
    row.amount += BigInt(e.amountAtomic);
    if (e.payer) row.payers.add(e.payer);
    bySeller.set(e.plotId, row);
  }
  const sellers = [...bySeller.entries()]
    .map(([plotId, r]) => ({ plotId, seller: r.seller, purchases: r.purchases, amountAtomic: r.amount.toString(), payers: r.payers.size }))
    .sort((a, b) => b.purchases - a.purchases || Number(BigInt(b.amountAtomic) - BigInt(a.amountAtomic)));
  return { payments: events.slice(0, 20), distinctPayers: outside.size, totalPurchases: events.length, sellers };
}
