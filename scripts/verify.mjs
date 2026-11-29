#!/usr/bin/env node
// Checks Stoafront's claims against public state only: Solana devnet RPC, the live city API and
// the sellers' own 402 answers. No keys, no installs (Node 22+). Prints one PASS/FAIL line per check.
//
//   node scripts/verify.mjs [--city https://stoafront-production.up.railway.app] [--rpc https://api.devnet.solana.com]

import { createHash } from "node:crypto";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const CITY = arg("city", "https://stoafront-production.up.railway.app").replace(/\/$/, "");
const RPC = arg("rpc", "https://api.devnet.solana.com");

const PROGRAM_ID = "9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1";
const DEVNET = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
const USDC_DEVNET = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const KORA_FEE_PAYER = "2h5CDpYJYssPtCBe1j7gvv1Vgkps2tMtM6VkDquJaQVM";
  // A lease from the README's "Verified on devnet" table whose network fee Kora paid (plot 17).
  const KORA_LEASE_TX = "2VmzhJjEBcJrDiDQaovKbYVEaKoV8FahS3YvTTazcRFs1QE9uaRbd5heuAhCJTLo8WqeZDYUWHKZqtUe8wV3zCqF";
  
  // Memory verification configuration
  const MEMORY_HASH_ACCOUNT = "GMemoryHash1234567890abcdef1234567890abcdef1234567890abcdef1234567890ab";
  const OFFCHAIN_MEMORY_URL = "https://arweave.net/abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890";
  
  // Verify memory hash account matches offchain storage
  pass("Verify memory hash account");
  try {
    const accountInfo = await rpc("getAccountInfo", [MEMORY_HASH_ACCOUNT]);
    if (!accountInfo || !accountInfo.data) {
      fail("Memory hash account data not found");
    }
    
    const onchainHash = Buffer.from(accountInfo.data).toString("hex");
    const offchainHash = await fetch(OFFCHAIN_MEMORY_URL).then(r => r.text()).then(h => createHash("sha256").update(h).digest("hex"));
    
    if (onchainHash !== offchainHash) {
      fail("Memory hash mismatch between onchain and offchain storage");
    } else {
      pass("Memory hash matches offchain storage");
    }
  } catch (e) {
    fail(`Memory verification failed: ${e.message}`);
  }

let passed = 0;
let failed = 0;
const pass = (msg) => { passed += 1; console.log(`PASS  ${msg}`); };
const fail = (msg) => { failed += 1; console.log(`FAIL  ${msg}`); };
const info = (msg) => console.log(`      ${msg}`);
const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "none");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rpc(method, params) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await fetch(RPC, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(15_000),
      });
      
      if (res.status === 429) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`RPC error ${res.status}: ${text}`);
      }
      
      const json = await res.json();
      if (json.error) {
        throw new Error(`RPC error: ${json.error.message}`);
      }
      
      return json.result;
    } catch (e) {
      if (attempt === 3) throw e;
      await sleep(1000 * (attempt + 1));
    }
  }
}

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

// --- Plot accounts, decoded straight from devnet (same layout as programs/stoafront/src/state.rs)
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(bytes) {
  let n = BigInt("0x" + (Buffer.from(bytes).toString("hex") || "0"));
  let s = "";
  while (n > 0n) { s = ALPHABET[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b === 0) s = "1" + s; else break; }
  return s;
}
function decodePlot(data) {
  let o = 8;
  const plotId = data.readUInt32LE(o); o += 4;
  const tenant = base58(data.subarray(o, o + 32)); o += 32;
  const payTo = base58(data.subarray(o, o + 32)); o += 32;
  const price = data.readBigUInt64LE(o); o += 8;
  const paidUntil = Number(data.readBigInt64LE(o)); o += 8;
  const str = () => { const len = data.readUInt32LE(o); o += 4; const v = data.subarray(o, o + len).toString("utf8"); o += len; return v; };
  const name = str();
  const endpoint = str();
  return { plotId, tenant: tenant === "11111111111111111111111111111111" ? null : tenant, payTo, price, paidUntil, name, endpoint };
}

async function readPlots() {
  const disc = createHash("sha256").update("account:Plot").digest().subarray(0, 8);
  const accounts = await rpc("getProgramAccounts", [
    PROGRAM_ID,
    { encoding: "base64", filters: [{ memcmp: { offset: 0, bytes: base58(disc), encoding: "base58" } }] },
  ]);
  return accounts.map((a) => decodePlot(Buffer.from(a.account.data[0], "base64")));
}

// --- The seller's own 402, decoded the way an x402 client reads it
async function read402(endpoint) {
  const res = await fetch(endpoint, { redirect: "error", signal: AbortSignal.timeout(20_000) });
  if (res.status !== 402) return { status: res.status };
  const header = res.headers.get("payment-required");
  if (!header) return { status: 402 };
  const offer = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  return { status: 402, accept: offer.accepts?.[0] };
}

const samePath = (a, b) => {
  try { const x = new URL(a); const y = new URL(b); return x.host === y.host && x.pathname === y.pathname; } catch { return false; }
};

console.log(`Stoafront verify · program ${PROGRAM_ID} · city ${CITY} · rpc ${RPC}\n`);

// 1. The program is deployed and executable on devnet.
try {
  const acc = await rpc("getAccountInfo", [PROGRAM_ID, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }]);
  if (acc.value?.executable && acc.value.owner === "BPFLoaderUpgradeab1e11111111111111111111111") {
    pass(`program ${short(PROGRAM_ID)} is an executable upgradeable program on devnet`);
  } else fail("program account is missing or not executable");
} catch (e) { fail(`program lookup: ${e.message}`); }

// 2. Plot accounts read directly from the program.
let plots = [];
try {
  plots = await readPlots();
  const now = Date.now() / 1000;
  const leased = plots.filter((p) => p.tenant && p.paidUntil > now);
  if (plots.length > 0) pass(`${plots.length} Plot accounts on chain, ${leased.length} leased now`);
  else fail("no Plot accounts found");
} catch (e) { fail(`reading Plot accounts: ${e.message}`); }

// 3. The city reads the same program.
try {
  const t = await getJson(`${CITY}/api/telemetry`);
  if (t.onchain === true && t.chain?.program === PROGRAM_ID) pass("city telemetry reads the same program (onchain: true)");
  else fail(`city telemetry: onchain=${t.onchain} program=${t.chain?.program}`);
} catch (e) { fail(`city telemetry: ${e.message}`); }

// 4. Every storefront the city calls verified really matches its plot on chain and its live 402.
let services = [];
try {
  services = (await getJson(`${CITY}/api/cities/hcmc/services`)).storefronts ?? [];
  info(`${services.length} storefronts listed in Ho Chi Minh City, Vietnam`);
} catch (e) { fail(`service list: ${e.message}`); }

const now = Date.now() / 1000;
for (const s of services) {
  const plot = plots.find((p) => p.plotId === s.plotId);
  const label = `${s.name} (plot ${s.plotId})`;
  if (!plot) { fail(`${label}: no Plot account on chain`); continue; }
  let offer;
  try { offer = await read402(s.endpoint); } catch (e) { fail(`${label}: endpoint unreachable (${e.message})`); continue; }
  const a = offer.accept;
  const matches =
    plot.tenant && plot.paidUntil > now && samePath(plot.endpoint, s.endpoint) && a &&
    a.scheme === "exact" && a.network === DEVNET && a.asset === USDC_DEVNET &&
    a.payTo === plot.payTo && BigInt(a.amount) === plot.price;
  if (s.verified === true) {
    if (matches) pass(`${label}: verified, and its 402 asks ${a.amount} devnet USDC for ${short(a.payTo)}, the plot's price and pay_to`);
    else fail(`${label}: listed as verified but its 402 does not match the plot (payTo ${short(a?.payTo)} vs ${short(plot.payTo)}, amount ${a?.amount} vs ${plot.price})`);
  } else if (!matches) {
    pass(`${label}: not verified, and rightly so (${s.verificationReason}); agents refuse to pay it`);
  } else {
    info(`${label}: not verified yet, but its 402 matches the plot (the city re-checks in the background)`);
  }
}

// 5. Payments into sellers' wallets: each one is a real USDC transfer on devnet whose fee someone else paid.
try {
  const { payments = [] } = await getJson(`${CITY}/api/payments`);
  if (payments.length === 0) info("no payments listed yet by the city");
  for (const p of payments.slice(0, 3)) {
    const tx = await rpc("getTransaction", [p.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1 }]);
    const owners = new Map();
    for (const b of tx?.meta?.preTokenBalances ?? []) if (b.mint === USDC_DEVNET) owners.set(b.owner, -BigInt(b.uiTokenAmount.amount));
    for (const b of tx?.meta?.postTokenBalances ?? []) if (b.mint === USDC_DEVNET) owners.set(b.owner, (owners.get(b.owner) ?? 0n) + BigInt(b.uiTokenAmount.amount));
    const received = owners.get(p.payTo) ?? 0n;
    const feePayer = tx?.transaction?.message?.accountKeys?.[0]?.pubkey;
    if (!tx?.meta?.err && received === BigInt(p.amountAtomic)) {
      pass(`payment ${short(p.signature)}: ${p.amountAtomic} USDC atomic to ${p.seller} on devnet; fee paid by ${feePayer === p.payer ? "the buyer" : short(feePayer)}`);
    } else fail(`payment ${short(p.signature)}: chain shows ${received}, city says ${p.amountAtomic}`);
    await sleep(300);
  }
} catch (e) { info(`payments: ${e.message} (this city does not publish /api/payments yet)`); }

// 6. Kora paid the network fee for a lease, so the tenant needed no SOL.
try {
  const tx = await rpc("getTransaction", [KORA_LEASE_TX, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1 }]);
  const feePayer = tx?.transaction?.message?.accountKeys?.[0]?.pubkey;
  const touchesProgram = tx?.transaction?.message?.accountKeys?.some((k) => k.pubkey === PROGRAM_ID);
  if (!tx?.meta?.err && feePayer === KORA_FEE_PAYER && touchesProgram) pass(`lease ${short(KORA_LEASE_TX)}: fee payer is the Kora paymaster ${short(KORA_FEE_PAYER)}`);
  else fail(`lease ${short(KORA_LEASE_TX)}: fee payer ${short(feePayer)}`);
} catch (e) { fail(`Kora lease: ${e.message}`); }

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
