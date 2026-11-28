import { createKeyPairSignerFromBytes } from "@solana/kit";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { registerExactSvmScheme } from "@x402/svm/exact/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Server-side buyer for storefront services. The buyer key is an env secret, never returned.
// Only services the city lists are callable, so this cannot be pointed at an arbitrary URL.
const DEVNET = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
const USDC_DEVNET = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const PER_CALL_CAP = 100_000n; // 0.10 USDC
const HOURLY_CAP = 1_000_000n; // 1.00 USDC
const TIMEOUT_MS = 20_000;

const here = path.dirname(fileURLToPath(import.meta.url));

export interface ServiceEntry {
  id: string;
  city: string;
  name: string;
  description: string;
  endpoint: string;
}

export function listedServices(): ServiceEntry[] {
  // Interim: the same file /api/services serves. Plot endpoints join in when lease is wired to chain.
  const raw = JSON.parse(readFileSync(path.join(here, "..", "..", "data", "storefronts.json"), "utf8"));
  return (raw.storefronts ?? []) as ServiceEntry[];
}

export interface CallRecord {
  at: number;
  serviceId: string;
  name: string;
  status: number;
  amountAtomic: string;
  signature: string | null;
  ok: boolean;
  explorer?: string | null;
}

const recent: CallRecord[] = [];
let spentWindow: { start: number; spent: bigint } = { start: Date.now(), spent: 0n };
let signerPromise: ReturnType<typeof createKeyPairSignerFromBytes> | null = null;

function buyerSigner() {
  const raw = process.env.SOLANA_BUYER_KEYPAIR;
  if (!raw) throw new Error("SOLANA_BUYER_KEYPAIR is not set on this server");
  if (!signerPromise) {
    signerPromise = createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(raw) as number[]));
  }
  return signerPromise;
}

function decodeSignature(res: Response): string | null {
  const header = res.headers.get("payment-response");
  if (!header) return null;
  try {
    const json = JSON.parse(Buffer.from(header, "base64").toString("utf8")) as { transaction?: string };
    return json.transaction ?? null;
  } catch {
    return null;
  }
}

// expected: the payout wallet and price verified on chain; the payment must match them exactly.
export async function callService(
  serviceId: string,
  expected: { payTo: string; amount: string },
): Promise<CallRecord & { body: string; explorer: string | null }> {
  const service = listedServices().find((s) => s.id === serviceId);
  if (!service) throw new Error("unknown service");
  const now = Date.now();
  if (now - spentWindow.start > 3_600_000) spentWindow = { start: now, spent: 0n };

  // Reserve the most one call can cost before paying, so the hourly cap holds under concurrency.
  if (spentWindow.spent + PER_CALL_CAP > HOURLY_CAP) throw new Error("hourly spend cap reached on this server");
  spentWindow.spent += PER_CALL_CAP;
  let reserved = true;
  try {
  const signer = await buyerSigner();
  const client = new x402Client();
  registerExactSvmScheme(client, { signer, networks: [DEVNET] });
  // Pay only USDC devnet, on devnet, at most the per-call cap, and only what was checked.
  client.registerPolicy((_v, reqs) =>
    reqs.filter(
      (r) =>
        r.network === DEVNET &&
        r.asset === USDC_DEVNET &&
        r.payTo === expected.payTo &&
        r.amount === expected.amount &&
        BigInt(r.amount) > 0n &&
        BigInt(r.amount) <= PER_CALL_CAP,
    ),
  );
  const payingFetch = wrapFetchWithPayment(fetch as unknown as typeof globalThis.fetch, client);

  const res = await payingFetch(service.endpoint, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "error" });
  const body = (await res.text()).slice(0, 8_000);
  const signature = decodeSignature(res);
  // Nothing was settled unless the server returned a payment receipt, so give the reservation back.
  if (!signature) {
    spentWindow.spent -= PER_CALL_CAP;
    reserved = false;
  }
  const record = {
    at: now,
    serviceId,
    name: service.name,
    status: res.status,
    amountAtomic: signature ? "per 402 terms (<= cap)" : "0",
    signature,
    ok: res.status === 200,
    body,
    explorer: signature ? `https://explorer.solana.com/tx/${signature}?cluster=devnet` : null,
  };
  const { body: _body, ...summary } = record;
  recent.unshift(summary);
  recent.splice(50);
  return record;
  } catch (e) {
    if (reserved) spentWindow.spent -= PER_CALL_CAP;
    throw e;
  }
}

export function recentCalls(): CallRecord[] {
  return recent.map(({ ...r }) => r);
}

export async function buyerStatus(): Promise<{ configured: boolean; address: string | null }> {
  if (!process.env.SOLANA_BUYER_KEYPAIR) return { configured: false, address: null };
  const signer = await buyerSigner();
  return { configured: true, address: signer.address };
}

