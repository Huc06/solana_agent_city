import { lookup } from "node:dns/promises";
import net from "node:net";
import { decodePaymentRequiredHeader } from "@x402/core/http";

// Checks that a leased plot's endpoint really charges what the plot records on chain: the
// devnet USDC price and the payout wallet. It reads the 402 only and never pays.
// Endpoints come from the chain, so anyone can set one: only public https hosts are fetched,
// with no redirects, a short timeout, and a cache.
const DEVNET = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
const USDC = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const TTL_MS = 60_000;

export interface Verification {
  verified: boolean;
  reason: string;
  checkedAt: number;
}

const cache = new Map<string, Verification>();

function isPrivate(ip: string): boolean {
  const block = new net.BlockList();
  for (const [a, p] of [["10.0.0.0", 8], ["172.16.0.0", 12], ["192.168.0.0", 16], ["127.0.0.0", 8], ["169.254.0.0", 16], ["100.64.0.0", 10], ["0.0.0.0", 8]] as const) block.addSubnet(a, p, "ipv4");
  for (const [a, p] of [["::1", 128], ["fc00::", 7], ["fe80::", 10], ["::", 128]] as const) block.addSubnet(a, p, "ipv6");
  return block.check(ip, net.isIPv6(ip) ? "ipv6" : "ipv4");
}

async function check(endpoint: string, payTo: string, price: string): Promise<Verification> {
  const done = (verified: boolean, reason: string) => ({ verified, reason, checkedAt: Date.now() });
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return done(false, "endpoint is not a URL");
  }
  if (url.protocol !== "https:") return done(false, "endpoint is not https");
  try {
    const addrs = await Promise.race([
      lookup(url.hostname, { all: true }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("dns timeout")), 3_000)),
    ]);
    if (addrs.length === 0 || addrs.some((a) => isPrivate(a.address))) return done(false, "endpoint is not a public host");
  } catch {
    return done(false, "endpoint host does not resolve");
  }
  let res: Response;
  try {
    res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(6_000) });
  } catch {
    return done(false, "endpoint unreachable");
  }
  if (res.status !== 402) return done(false, `endpoint answered ${res.status}, not 402`);
  let accepts: { network?: string; asset?: string; payTo?: string; amount?: string; scheme?: string }[] = [];
  try {
    accepts = (decodePaymentRequiredHeader(res.headers.get("payment-required") ?? "") as { accepts?: typeof accepts }).accepts ?? [];
  } catch {
    return done(false, "402 has no readable payment terms");
  }
  const option = accepts.find((a) => a.network === DEVNET && a.asset === USDC && a.scheme === "exact");
  if (!option) return done(false, "402 has no devnet USDC option");
  if (option.payTo !== payTo) return done(false, "402 pays a different wallet than the plot records");
  if (option.amount !== price) return done(false, `402 asks ${option.amount}, the plot records ${price}`);
  return done(true, "endpoint charges the plot's price and pays the plot's wallet");
}

type PlotKeyed = { plotId: number; endpoint: string; payTo: string; pricePerCall: string };
const keyOf = (p: PlotKeyed) => `${p.plotId}|${p.endpoint}|${p.payTo}|${p.pricePerCall}`;

/** Cached result only. Request handlers use this and never trigger a network check. */
export function getCachedVerification(plot: PlotKeyed): Verification {
  return cache.get(keyOf(plot)) ?? { verified: false, reason: "not checked yet", checkedAt: 0 };
}

let running = false;
/**
 * Background refresh: one check at a time, skipped while a run is in progress, and only for
 * plots whose cached result is older than the TTL. Called from the chain sync timer.
 */
export async function refreshVerifications(plots: PlotKeyed[]): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (const plot of plots) {
      const hit = cache.get(keyOf(plot));
      if (hit && Date.now() - hit.checkedAt < TTL_MS) continue;
      cache.set(keyOf(plot), await check(plot.endpoint, plot.payTo, plot.pricePerCall));
    }
  } finally {
    running = false;
  }
}
