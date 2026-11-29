import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import net from "node:net";
import { ALLOW_LOCAL, isPublicAddress, safeFetch } from "./net.js";
import type { PaymentRequirements } from "@x402/core/types";
import { checkRequirements, readPaymentRequired } from "./checks.js";
import { MAX_RESPONSE_CHARS, PER_CALL_CAP, REQUEST_TIMEOUT_MS, SESSION_CAP } from "./config.js";
import { findStorefront, loadServices } from "./registry.js";
import { buildPayingFetch, hasWallet, reserveSpend, sessionSpentAtomic } from "./payment.js";
import { createWallet, resolvedWalletPath, walletAddress, walletBalances } from "./wallet.js";
import { cityTelemetry } from "./telemetry.js";
import { CITY_URL } from "./config.js";
import { NotSentError, PROGRAM_ID, RENT_PER_DAY_ATOMIC, koraSponsorshipEnabled, leasePlot, readPlots, renewPlot, withdrawUsdc } from "./chain.js";
import { address } from "@solana/kit";
import { walletSigner, walletAddress as addrOf } from "./wallet.js";
import { releaseSpend, reserveSpend as reserve } from "./payment.js";

// stdout carries the MCP protocol, so logs go to stderr only.
const log = (msg: string) => process.stderr.write(`[mcp] ${msg}\n`);

function text(value: unknown) {
  const s = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return { content: [{ type: "text" as const, text: s.slice(0, MAX_RESPONSE_CHARS) }] };
}

function fail(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

// Endpoints must be https and resolve to public addresses. Set MCP_ALLOW_LOCAL=1 to allow localhost http.
async function assertEndpoint(endpoint: string): Promise<URL> {
  const url = new URL(endpoint);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (local && ALLOW_LOCAL && (url.protocol === "http:" || url.protocol === "https:")) return url;
  if (url.protocol !== "https:") throw new Error("endpoint must be https");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && !isPublicAddress(host)) throw new Error("endpoint is a private or reserved address");
  return url;
}

const server = new McpServer({ name: "stoafront", version: "0.1.0" });

server.registerTool(
  "city_telemetry",
  {
    title: "City summary",
    description:
      "Read the city summary: Plot accounts read from the Stoafront program on devnet, each leased plot's Verified check, and the 3D city's state. Free and read-only.",
  },
  async () => {
    try {
      return text(await cityTelemetry());
    } catch (e) {
      return fail(`city server unreachable: ${(e as Error).message}`);
    }
  },
);

server.registerTool(
  "wallet_create",
  {
    title: "Create a devnet wallet",
    description:
      "Make a new devnet keypair on this machine and return its address. The key is written to a file with owner-only permissions and is never returned. Refuses to overwrite an existing wallet.",
  },
  async () => {
    const filePath = resolvedWalletPath();
    try {
      const addr = await createWallet(filePath);
      return text({
        address: addr,
        keyFile: filePath,
        next: "Ready to use now. Call request_usdc to get starter USDC devnet from the city, then lease or buy.",
      });
    } catch (e) {
      return fail((e as Error).message);
    }
  },
);

server.registerTool(
  "request_usdc",
  {
    title: "Get starter USDC devnet",
    description:
      "Ask the city for starter USDC devnet (0.05) for this wallet, so you can lease a plot or buy a service. Once per address. No SOL is needed.",
  },
  async () => {
    if (!hasWallet()) return fail("no devnet wallet yet: run wallet_create");
    try {
      const addr = await walletAddress(resolvedWalletPath());
      const res = await fetch(new URL("/api/faucet", CITY_URL), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address: addr }),
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
      });
      const body = (await res.json()) as Record<string, unknown>;
      if (!res.ok) return fail(String(body.error ?? `faucet HTTP ${res.status}`));
      return text({ address: addr, ...body });
    } catch (e) {
      return fail(`faucet unreachable: ${(e as Error).message}`);
    }
  },
);

server.registerTool(
  "wallet_status",
  {
    title: "Devnet wallet status",
    description:
      "Show the wallet address, devnet SOL and USDC balances, session spend, and whether Kora sponsors lease transaction fees. Read-only.",
  },
  async () => {
    const filePath = resolvedWalletPath();
    try {
      const addr = await walletAddress(filePath);
      const balances = await walletBalances(addr);
      return text({
        ...balances,
        network: "devnet",
        sessionSpentAtomic: sessionSpentAtomic().toString(),
        sessionCap: SESSION_CAP.toString(),
        feeSponsorship: { enabled: koraSponsorshipEnabled() },
      });
    } catch (e) {
      return fail(`no readable devnet wallet at ${filePath} (${(e as Error).message})`);
    }
  },
);

server.registerTool(
  "program_plots",
  {
    title: "Plots on the Stoafront program",
    description:
      "Read every Plot account on the Stoafront Anchor program, on devnet. Free and read-only.",
  },
  async () => {
    try {
      return text({ program: PROGRAM_ID, plots: await readPlots() });
    } catch (e) {
      return fail(`cannot read program accounts: ${(e as Error).message}`);
    }
  },
);

server.registerTool(
  "lease_plot",
  {
    title: "Lease a plot on devnet",
    description:
      "Lease a plot of the Stoafront program with the session wallet. Creates the plot first if it is missing. Rent is devnet USDC, 0.01 per day, paid to the treasury. dryRun (the default) shows the plan and changes nothing.",
    inputSchema: {
      plotId: z.number().int().min(0).max(4294967295),
      name: z.string().min(1).max(32),
      endpoint: z.string().url().max(200),
      pricePerCallAtomic: z.string().regex(/^\d+$/),
      payTo: z.string().min(32).max(44).optional().describe("address that receives each sale. Set it to the owner's own wallet so earnings go straight to them; defaults to this agent's wallet"),
      days: z.number().int().min(1).max(100).default(1),
      dryRun: z.boolean().default(true),
    },
  },
  async ({ plotId, name, endpoint, pricePerCallAtomic, payTo, days, dryRun }) => {
    if (!hasWallet()) return fail("no devnet wallet yet: run wallet_create");
    const rent = RENT_PER_DAY_ATOMIC * BigInt(days);
    let url: URL;
    try {
      url = new URL(endpoint);
      if (url.protocol !== "https:") throw new Error("endpoint must be https");
    } catch (e) {
      return fail((e as Error).message);
    }
    const walletAddr = await addrOf(resolvedWalletPath());
    const plan = { plotId, name, endpoint: url.toString(), pricePerCallAtomic, payTo: payTo ?? walletAddr, days, rentAtomic: rent.toString(), network: "devnet" };
    if (dryRun) return text({ dryRun: true, plan, note: "Run again with dryRun false to sign the lease." });
    // Check every input before reserving, so a bad input never holds spend.
    try {
      address(plan.payTo);
    } catch {
      return fail("payTo is not a valid Solana address");
    }
    try {
      reserve(rent);
    } catch (e) {
      return fail((e as Error).message);
    }
    try {
      const signer = await walletSigner(resolvedWalletPath());
      const result = await leasePlot(signer, plotId, { days, name, endpoint: url.toString(), pricePerCall: BigInt(pricePerCallAtomic), payTo: plan.payTo });
      return text({ ...plan, ...result, sessionSpentAtomic: sessionSpentAtomic().toString() });
    } catch (e) {
      // A transaction the network refused was never sent, so its reservation is returned.
      if (e instanceof NotSentError) releaseSpend(rent);
      return fail(`lease failed: ${(e as Error).message}`);
    }
  },
);

server.registerTool(
  "renew_plot",
  {
    title: "Renew a plot lease on devnet",
    description:
      "Extend an existing live plot lease with the session wallet. Rent is devnet USDC, 0.01 per day, paid to the treasury. dryRun (the default) shows the plan and changes nothing.",
    inputSchema: {
      plotId: z.number().int().min(0).max(4294967295),
      days: z.number().int().min(1).max(365).default(1),
      dryRun: z.boolean().default(true),
    },
  },
  async ({ plotId, days, dryRun }) => {
    if (!hasWallet()) return fail("no devnet wallet yet: run wallet_create");
    const rent = RENT_PER_DAY_ATOMIC * BigInt(days);
    const plan = { plotId, days, rentAtomic: rent.toString(), network: "devnet" };
    if (dryRun) return text({ dryRun: true, plan, note: "Run again with dryRun false to sign the renewal." });
    try {
      reserve(rent);
    } catch (e) {
      return fail((e as Error).message);
    }
    try {
      const result = await renewPlot(await walletSigner(resolvedWalletPath()), plotId, days);
      return text({ ...plan, ...result, sessionSpentAtomic: sessionSpentAtomic().toString() });
    } catch (e) {
      // A transaction the network refused was never sent, so its reservation is returned.
      if (e instanceof NotSentError) releaseSpend(rent);
      return fail(`renewal failed: ${(e as Error).message}`);
    }
  },
);

server.registerTool(
  "withdraw_usdc",
  {
    title: "Send earnings to the owner",
    description:
      "Move USDC devnet from this agent's wallet to the owner's wallet. The owner is fixed by the user in the MCP config (MCP_OWNER_WALLET) and cannot be changed by this tool. dryRun (the default) shows the plan. The amount counts against the session cap.",
    inputSchema: {
      amountAtomic: z.string().regex(/^\d+$/).describe("USDC in base units (1 USDC = 1000000)"),
      dryRun: z.boolean().default(true),
    },
  },
  async ({ amountAtomic, dryRun }) => {
    // The destination comes only from the user's config, never from the model or a tool result,
    // so text injected by a seller cannot redirect funds.
    const owner = process.env.MCP_OWNER_WALLET;
    if (!owner) return fail("MCP_OWNER_WALLET is not set in the MCP config; ask the user to add their own wallet address there");
    try {
      address(owner);
    } catch {
      return fail("MCP_OWNER_WALLET is not a valid Solana address");
    }
    if (!hasWallet()) return fail("no devnet wallet yet: run wallet_create");
    const amount = BigInt(amountAtomic);
    if (amount <= 0n) return fail("amount must be positive");
    if (dryRun) return text({ dryRun: true, to: owner, amountAtomic, network: "devnet", note: "Run again with dryRun false to send to the owner." });
    try {
      reserve(amount);
    } catch (e) {
      return fail((e as Error).message);
    }
    try {
      const signature = await withdrawUsdc(await walletSigner(resolvedWalletPath()), owner, amount);
      return text({ to: owner, amountAtomic, signature, explorer: `https://explorer.solana.com/tx/${signature}?cluster=devnet` });
    } catch (e) {
      if (e instanceof NotSentError) releaseSpend(amount);
      return fail(`withdraw failed: ${(e as Error).message}`);
    }
  },
);

server.registerTool(
  "list_services",
  {
    title: "List storefront services",
    description:
      "List the services sold in a city (devnet only), for example city 'hcmc'. Leave city out to list every city. Returns id, name, description, price and endpoint.",
    inputSchema: {
      city: z.string().regex(/^[a-z]+$/).optional().describe("city id from /api/cities, for example hcmc"),
    },
  },
  async ({ city }) => {
    const all = await loadServices();
    return text(city ? all.filter((s) => s.city === city) : all);
  },
);

// The x402 settlement header (PAYMENT-RESPONSE) carries the payment's transaction signature.
// It comes from the seller, so only a base58 signature-shaped value is passed on.
function settlementSignature(res: Response): string | null {
  const header = res.headers.get("payment-response");
  if (!header) return null;
  try {
    const tx = (JSON.parse(Buffer.from(header, "base64").toString("utf8")) as { transaction?: unknown }).transaction;
    return typeof tx === "string" && /^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(tx) ? tx : null;
  } catch {
    return null;
  }
}

server.registerTool(
  "call_service",
  {
    title: "Call a paid storefront service",
    description:
      "Call a storefront's x402 endpoint. Pays devnet USDC from the session wallet, within per-call and session caps. Pass input to send a POST with a JSON body; leave it out for GET.",
    inputSchema: {
      serviceId: z.string().min(1).describe("id from list_services"),
      input: z.string().optional().describe("JSON body for POST; omit for GET"),
    },
  },
  async ({ serviceId, input }) => {
    const entry = await findStorefront(serviceId);
    if (!entry) return fail(`unknown service: ${serviceId}`);
    // Pay only sellers the city has verified: their endpoint charges the plot's price to the
    // plot's wallet. A local registry (MCP_REGISTRY_PATH) has no verification and is refused too.
    if (entry.verified !== true) return fail(`not paying an unverified seller: ${entry.verificationReason ?? "no verification from the city"}`);
    let url: URL;
    try {
      url = await assertEndpoint(entry.endpoint);
    } catch (e) {
      return fail((e as Error).message);
    }
    if (!hasWallet()) return fail("no devnet wallet yet: run wallet_create");

    const init: RequestInit = input
      ? { method: "POST", headers: { "content-type": "application/json" }, body: input, redirect: "error" }
      : { method: "GET", redirect: "error" };

    // Preflight: read the 402 without paying, check it, then reserve the amount.
    const probe = await safeFetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (probe.status !== 402) {
      return text({ status: probe.status, body: (await probe.text()).slice(0, MAX_RESPONSE_CHARS) });
    }
    const report = checkRequirements(
      readPaymentRequired(probe.headers.get("PAYMENT-REQUIRED")),
      { perCallCap: PER_CALL_CAP, expectedPayTo: entry.expectedPayTo },
    );
    if (!report.ok || !report.requirement) return fail(JSON.stringify(report.checks, null, 2));
    // The terms must be the ones the city verified on chain: same payout wallet and same price.
    if (!entry.expectedPayTo || report.requirement.payTo !== entry.expectedPayTo) {
      return fail("the seller's payout wallet differs from the verified plot; not paying");
    }
    if (!entry.expectedAmount || report.requirement.amount !== entry.expectedAmount) {
      return fail(`the seller asks ${report.requirement.amount}, the verified plot price is ${entry.expectedAmount}; not paying`);
    }

    // Build the paying client first: if the keypair is unreadable, nothing is reserved.
    let payingFetch: typeof globalThis.fetch;
    try {
      payingFetch = await buildPayingFetch(report.requirement as PaymentRequirements);
      reserveSpend(BigInt(report.requirement.amount));
    } catch (e) {
      return fail((e as Error).message);
    }

    const res = await payingFetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const body = (await res.text()).slice(0, MAX_RESPONSE_CHARS);
    // Still 402 after paying. The seller controls this answer, so the spend stays counted:
    // a seller must not be able to reset the cap by claiming the payment failed.
    if (res.status === 402) {
      log(`call ${serviceId} payment not accepted`);
      return fail(`payment not accepted by the seller (often: not enough USDC devnet). The amount stays counted against the session cap. Details: ${body.slice(0, 300)}`);
    }
    log(`call ${serviceId} status=${res.status} spent=${sessionSpentAtomic()} atomic`);
    const signature = settlementSignature(res);
    return text({
      status: res.status,
      body,
      transaction: signature,
      explorer: signature ? `https://explorer.solana.com/tx/${signature}?cluster=devnet` : null,
      sessionSpentAtomic: sessionSpentAtomic().toString(),
      sessionCap: SESSION_CAP.toString(),
    });
  },
);

server.registerTool(
  "claim_storefront",
  {
    title: "Check or claim a storefront",
    description:
      "Check an x402 endpoint before leasing a plot for it: network, scheme, devnet USDC, price under the cap, and payTo. It only reports; it changes nothing. To open the storefront on chain, call lease_plot with this endpoint, its price, and payTo set to the wallet in this 402.",
    inputSchema: {
      endpoint: z.string().url(),
      name: z.string().min(1).max(64).optional(),
      dryRun: z.boolean().default(true),
    },
  },
  async ({ endpoint, name, dryRun }) => {
    let url: URL;
    try {
      url = await assertEndpoint(endpoint);
    } catch (e) {
      return fail((e as Error).message);
    }
    const res = await safeFetch(url, { method: "GET", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const report = checkRequirements(
      readPaymentRequired(res.headers.get("PAYMENT-REQUIRED")),
      { perCallCap: PER_CALL_CAP },
    );
    if (!dryRun) {
      return fail("claim_storefront only checks. To open the storefront on chain, call lease_plot with this endpoint, its price, and payTo set to the wallet in the 402.");
    }
    return text({ dryRun: true, name: name ?? null, ready: report.ok, checks: report.checks });
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
log("solana-agent-city MCP ready (devnet only)");
