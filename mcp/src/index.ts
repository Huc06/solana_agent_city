import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import dns from "node:dns/promises";
import net from "node:net";
import type { PaymentRequirements } from "@x402/core/types";
import { checkRequirements, readPaymentRequired } from "./checks.js";
import { MAX_RESPONSE_CHARS, PER_CALL_CAP, REQUEST_TIMEOUT_MS, SESSION_CAP } from "./config.js";
import { findStorefront, loadRegistry } from "./registry.js";
import { buildPayingFetch, hasWallet, reserveSpend, sessionSpentAtomic } from "./payment.js";

// stdout carries the MCP protocol, so logs go to stderr only.
const log = (msg: string) => process.stderr.write(`[mcp] ${msg}\n`);

function text(value: unknown) {
  const s = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return { content: [{ type: "text" as const, text: s.slice(0, MAX_RESPONSE_CHARS) }] };
}

function fail(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

// Plain http and private addresses are allowed only when MCP_ALLOW_LOCAL=1, for local testing.
const ALLOW_LOCAL = process.env.MCP_ALLOW_LOCAL === "1";

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l.startsWith("::ffff:")) return isPrivateIp(l.slice(7));
    return (
      l === "::" ||
      l === "::1" ||
      /^fe[89ab]/.test(l) ||
      /^f[cd]/.test(l)
    );
  }
  return true;
}

// Endpoints must be https and must resolve to public addresses. Redirects are never followed.
// Residual risk: DNS can change between this check and the fetch.
async function assertEndpoint(endpoint: string): Promise<URL> {
  const url = new URL(endpoint);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (local && ALLOW_LOCAL && (url.protocol === "http:" || url.protocol === "https:")) return url;
  if (url.protocol !== "https:") throw new Error("endpoint must be https");
  const addrs = await dns.lookup(url.hostname, { all: true });
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) {
    throw new Error("endpoint resolves to a private or reserved address");
  }
  return url;
}

const server = new McpServer({ name: "solana-agent-city", version: "0.1.0" });

server.registerTool(
  "list_services",
  {
    title: "List storefront services",
    description:
      "List the storefront services in the city registry (devnet only). Returns id, name, description and endpoint.",
  },
  async () => text(loadRegistry()),
);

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
    const entry = findStorefront(serviceId);
    if (!entry) return fail(`unknown service: ${serviceId}`);
    let url: URL;
    try {
      url = await assertEndpoint(entry.endpoint);
    } catch (e) {
      return fail((e as Error).message);
    }
    if (!hasWallet()) return fail("no devnet wallet configured (set MCP_DEVNET_KEYPAIR)");

    const init: RequestInit = input
      ? { method: "POST", headers: { "content-type": "application/json" }, body: input, redirect: "error" }
      : { method: "GET", redirect: "error" };

    // Preflight: read the 402 without paying, check it, then reserve the amount.
    const probe = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (probe.status !== 402) {
      return text({ status: probe.status, body: (await probe.text()).slice(0, MAX_RESPONSE_CHARS) });
    }
    const report = checkRequirements(
      readPaymentRequired(probe.headers.get("PAYMENT-REQUIRED")),
      { perCallCap: PER_CALL_CAP },
    );
    if (!report.ok || !report.requirement) return fail(JSON.stringify(report.checks, null, 2));

    try {
      reserveSpend(BigInt(report.requirement.amount));
    } catch (e) {
      return fail((e as Error).message);
    }

    const payingFetch = await buildPayingFetch(report.requirement as PaymentRequirements);
    const res = await payingFetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const body = (await res.text()).slice(0, MAX_RESPONSE_CHARS);
    log(`call ${serviceId} status=${res.status} spent=${sessionSpentAtomic()} atomic`);
    return text({ status: res.status, body, sessionSpentAtomic: sessionSpentAtomic().toString(), sessionCap: SESSION_CAP.toString() });
  },
);

server.registerTool(
  "claim_storefront",
  {
    title: "Check or claim a storefront",
    description:
      "Check an x402 endpoint before it can be a storefront. With dryRun (the default) it reports each check and changes nothing. Claiming on-chain needs the Anchor program and is not available yet.",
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
    const res = await fetch(url, { method: "GET", redirect: "error", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const report = checkRequirements(
      readPaymentRequired(res.headers.get("PAYMENT-REQUIRED")),
      { perCallCap: PER_CALL_CAP },
    );
    if (!dryRun) {
      return fail("on-chain lease is not available yet: it needs the Anchor program. Use dryRun to see the checks.");
    }
    return text({ dryRun: true, name: name ?? null, ready: report.ok, checks: report.checks });
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
log("solana-agent-city MCP ready (devnet only)");
