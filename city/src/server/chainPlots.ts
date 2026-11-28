import { createHash } from "node:crypto";

// Reads the Stoafront program's Plot accounts from devnet, so the city shows on-chain leases.
// Read-only. Cached for 20 seconds. If the RPC is unreachable, the caller gets an error, not stale data.
export const STOAFRONT_PROGRAM_ID = "9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1";
const RPC_URL = process.env.SOLANA_DEVNET_RPC ?? "https://api.devnet.solana.com";
const CACHE_MS = 20_000;

export interface OnchainPlot {
  plotId: number;
  tenant: string | null;
  payTo: string;
  pricePerCall: string;
  paidUntil: number;
  name: string;
  endpoint: string;
  billboardUri: string;
  address: string;
}

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(bytes: Uint8Array): string {
  let n = BigInt("0x" + (Buffer.from(bytes).toString("hex") || "0"));
  let s = "";
  while (n > 0n) {
    s = ALPHABET[Number(n % 58n)] + s;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b === 0) s = "1" + s;
    else break;
  }
  return s;
}

const accountDisc = createHash("sha256").update("account:Plot").digest().subarray(0, 8);

function decode(pubkey: string, data: Buffer): OnchainPlot {
  let o = 8;
  const plotId = data.readUInt32LE(o); o += 4;
  const tenantRaw = base58(data.subarray(o, o + 32)); o += 32;
  const payTo = base58(data.subarray(o, o + 32)); o += 32;
  const pricePerCall = data.readBigUInt64LE(o); o += 8;
  const paidUntil = Number(data.readBigInt64LE(o)); o += 8;
  const str = () => {
    const len = data.readUInt32LE(o); o += 4;
    const v = data.subarray(o, o + len).toString("utf8"); o += len;
    return v;
  };
  const name = str();
  const endpoint = str();
  const billboardUri = str();
  const tenant = tenantRaw === "11111111111111111111111111111111" ? null : tenantRaw;
  return { plotId, tenant, payTo, pricePerCall: pricePerCall.toString(), paidUntil, name, endpoint, billboardUri, address: pubkey };
}

let cache: { at: number; plots: OnchainPlot[] } | null = null;

export async function readOnchainPlots(): Promise<OnchainPlot[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.plots;
  const res = await fetch(RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getProgramAccounts",
      params: [
        STOAFRONT_PROGRAM_ID,
        { encoding: "base64", filters: [{ memcmp: { offset: 0, bytes: base58(accountDisc), encoding: "base58" } }] },
      ],
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json()) as { result?: Array<{ pubkey: string; account: { data: [string, string] } }>; error?: { message: string } };
  if (!body.result) throw new Error(body.error?.message ?? "RPC error");
  const plots = body.result.map((a) => decode(a.pubkey, Buffer.from(a.account.data[0], "base64")));
  cache = { at: Date.now(), plots };
  return plots;
}
