import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import url from "node:url";
import { createServer as createViteServer } from "vite";
import { getDistrictLabel } from "./src/shared/cityLayout";
import { CitySyncServer } from "./src/server/syncServer";
import { STOAFRONT_PROGRAM_ID, readOnchainPlots } from "./src/server/chainPlots";
import { getCachedVerification, refreshVerifications } from "./src/server/plotVerifier";
import { buyerStatus, callService, listedServices, recentCalls } from "./src/server/serviceCalls";
import { FaucetError, faucetAddress, sendStarterUsdc } from "./src/server/faucet";
import { recentPayments, refreshPayments } from "./src/server/chainPayments";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;
const HOST = "0.0.0.0";

const MIME_BY_EXT: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

// decodeURIComponent throws URIError on malformed escapes (e.g. "%E0%A4%A").
// Inside the request listener that exception would crash the process, so decode
// safely and let the caller answer 400.
function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function tryServeStaticFile(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  rootDir: string,
): boolean {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  const decoded = safeDecode((req.url || "/").split("?")[0]);
  if (decoded === null) {
    sendJsonResponse(res, 400, { error: "Malformed URL" });
    return true;
  }
  const rawUrl = decoded;
  const cleanRel = rawUrl === "/" ? "index.html" : rawUrl.replace(/^\/+/, "");
  const resolved = path.resolve(rootDir, cleanRel);
  if (!resolved.startsWith(path.resolve(rootDir))) {
    return false;
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return false;
  }

  const ext = path.extname(resolved).toLowerCase();
  res.statusCode = 200;
  res.setHeader("content-type", MIME_BY_EXT[ext] || "application/octet-stream");
  res.setHeader("x-content-type-options", "nosniff");
  if (req.method === "HEAD") {
    res.end();
    return true;
  }
  fs.createReadStream(resolved).pipe(res);
  return true;
}

function readJsonBody(
  req: http.IncomingMessage,
  maxBytes = 16 * 1024,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function sendJsonResponse(
  res: http.ServerResponse,
  statusCode: number,
  payload: unknown,
): void {
  res.statusCode = statusCode;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}


// A listed service is payable only when its plot is leased on chain, its endpoint is the
// plot's endpoint, and that endpoint's 402 charges the plot's price to the plot's wallet.
async function servicesWithVerification() {
  const services = listedServices();
  let plots: Awaited<ReturnType<typeof readOnchainPlots>> = [];
  try {
    plots = await readOnchainPlots();
  } catch {
    return services.map((s) => ({ ...s, verified: false, verificationReason: "chain read failed" }));
  }
  const now = Date.now() / 1000;
  const sameEndpoint = (a: string, b: string) => {
    try {
      const x = new URL(a);
      const y = new URL(b);
      return x.origin === y.origin && x.pathname === y.pathname;
    } catch {
      return false;
    }
  };
  const listed = await Promise.all(
    services.map(async (s) => {
      const plot = plots.find((p) => p.plotId === (s as { plotId?: number }).plotId);
      if (!plot || !plot.tenant || plot.paidUntil <= now) return { ...s, verified: false, verificationReason: "not on a leased plot" };
      if (!sameEndpoint(plot.endpoint, s.endpoint)) return { ...s, verified: false, verificationReason: "listed endpoint is not the plot's endpoint" };
      const v = getCachedVerification(plot);
      return v.verified
        ? { ...s, verified: true, verificationReason: v.reason, expectedPayTo: plot.payTo, expectedAmount: plot.pricePerCall }
        : { ...s, verified: false, verificationReason: v.reason };
    }),
  );

  // Any builder's agent can open a storefront with lease_plot. A plot leased on chain with an
  // endpoint is listed for agents too, with the same check. Unverified ones stay in the list with
  // the reason, so an agent can see why it will not pay. The 20 plots are the Ho Chi Minh City map.
  const listedPlotIds = new Set(services.map((s) => (s as { plotId?: number }).plotId));
  const fromPlots = plots
    .filter((p) => p.tenant && p.paidUntil > now && p.endpoint && !listedPlotIds.has(p.plotId))
    .map((p) => {
      const v = getCachedVerification(p);
      const name = (p.name || `Plot ${p.plotId}`).replace(/[\u0000-\u001f]/g, "").slice(0, 32);
      const base = {
        id: `plot-${p.plotId}`,
        city: "hcmc",
        name,
        description: `Storefront leased on chain on plot ${p.plotId}. Listed from the Stoafront program.`,
        endpoint: p.endpoint,
        priceLabel: `${Number(BigInt(p.pricePerCall)) / 1e6} USDC`,
        plotId: p.plotId,
        source: "plot" as const,
      };
      return v.verified
        ? { ...base, verified: true, verificationReason: v.reason, expectedPayTo: p.payTo, expectedAmount: p.pricePerCall }
        : { ...base, verified: false, verificationReason: v.reason };
    });
  return [...listed, ...fromPlots];
}

export async function startServer(customPort?: number) {
  const syncServer = new CitySyncServer();
  const httpServer = http.createServer();

  const isProd = process.env.NODE_ENV === "production";
  const distDir = path.join(__dirname, "dist");
  const publicDir = path.join(__dirname, "public");

  let viteMiddleware:
    | ((req: http.IncomingMessage, res: http.ServerResponse, next: () => void) => void)
    | null = null;

  if (!isProd || !fs.existsSync(path.join(distDir, "index.html"))) {
    const vite = await createViteServer({
      root: __dirname,
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        allowedHosts: true,
      },
      appType: "spa",
    });
    viteMiddleware = vite.middlewares;
  }

  // Keep the city's plots in step with the Stoafront program on devnet.
  const syncChain = () =>
    readOnchainPlots()
      .then((plots) => {
        syncServer.applyChainPlots(plots, listedServices());
        const now = Date.now() / 1000;
        // Endpoint checks run here, in the background, never on a request.
        void refreshVerifications(plots.filter((p) => p.tenant && p.paidUntil > now));
        // Payments into each seller's wallet, read from chain (MCP payments never pass through here).
        void (async () => {
          const faucet = await faucetAddress().catch(() => null);
          await refreshPayments(plots, faucet ? [faucet] : []);
        })();
      })
      .catch((e) => console.error("[chain sync]", (e as Error).message));
  void syncChain();
  setInterval(syncChain, 20_000);

  httpServer.on("request", (req, res) => {
    const urlPath = (req.url || "/").split("?")[0];

    if (urlPath === "/api/health") {
      sendJsonResponse(res, 200, {
        ok: true,
        agents: syncServer.getAgentSnapshots().length,
        clients: syncServer.getClientSnapshots().length,
      });
      return;
    }

    // Storefront services the city lists for agents. Interim: a checked-in file until Plot accounts are read.
    // Cities the network knows about. Only live cities have services yet.
    if (urlPath === "/api/cities" && req.method === "GET") {
      const cities = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "cities.json"), "utf8")).cities;
      sendJsonResponse(res, 200, { cities });
      return;
    }

    // Services in one city. Agents pass the city they are in or travelling to.
    const cityMatch = urlPath.match(/^\/api\/cities\/([a-z]+)\/services$/);
    if (cityMatch && req.method === "GET") {
      const city = cityMatch[1];
      servicesWithVerification()
        .then((all) => sendJsonResponse(res, 200, { city, storefronts: all.filter((s) => s.city === city) }))
        .catch(() => sendJsonResponse(res, 500, { error: "Service list unavailable" }));
      return;
    }

    // Starter USDC devnet for a new wallet. Once per address, daily cap on the server.
    if (urlPath === "/api/faucet" && req.method === "POST") {
      void (async () => {
        try {
          const body = await readJsonBody(req);
          const to = typeof body.address === "string" ? body.address.trim() : "";
          if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(to)) {
            sendJsonResponse(res, 400, { error: "address must be a Solana address" });
            return;
          }
          // Behind a trusted proxy (TRUST_PROXY=1, set on Railway) the client IP is the entry the
          // proxy appended last. A client can forge earlier entries, so the leftmost one is never used.
          const forwarded = String(req.headers["x-forwarded-for"] ?? "").split(",").map((v) => v.trim()).filter(Boolean);
          const ip = process.env.TRUST_PROXY === "1" && forwarded.length > 0
            ? forwarded[forwarded.length - 1]
            : (req.socket.remoteAddress ?? "unknown");
          const sent = await sendStarterUsdc(to, ip);
          sendJsonResponse(res, 200, { ...sent, explorer: `https://explorer.solana.com/tx/${sent.signature}?cluster=devnet` });
        } catch (e) {
          // Fixed messages only; details are logged on the server.
          const code = e instanceof FaucetError ? e.code : "send_failed";
          const messages: Record<string, [number, string]> = {
            not_configured: [503, "The faucet is not available right now."],
            already_served: [429, "This address already received starter USDC."],
            ip_limit: [429, "Too many faucet requests from this network today."],
            daily_limit: [429, "The faucet's daily limit is reached. Try tomorrow."],
            send_failed: [502, "The faucet could not send. Try again in a minute."],
          };
          if (!(e instanceof FaucetError)) console.error("[faucet]", (e as Error).message);
          const [status, error] = messages[code];
          sendJsonResponse(res, status, { error });
        }
      })();
      return;
    }

    // Kora paymaster URL for the browser lease. Public: it is a fee sponsor, not a secret.
    if (urlPath === "/api/kora" && req.method === "GET") {
      sendJsonResponse(res, 200, { rpcUrl: process.env.KORA_RPC_URL ?? null });
      return;
    }

    // Payments to sellers as the chain records them, newest first, each with its signature.
    if (urlPath === "/api/payments" && req.method === "GET") {
      void (async () => {
        const own = [
          (await buyerStatus().catch(() => ({ address: null }))).address,
          await faucetAddress().catch(() => null),
        ].filter((a): a is string => Boolean(a));
        sendJsonResponse(res, 200, { network: "devnet", source: "chain", ...recentPayments(own) });
      })();
      return;
    }

    if (urlPath === "/api/services/calls" && req.method === "GET") {
      sendJsonResponse(res, 200, { calls: recentCalls() });
      return;
    }

    if (urlPath === "/api/services/buyer" && req.method === "GET") {
      buyerStatus().then((b) => sendJsonResponse(res, 200, b)).catch(() => sendJsonResponse(res, 500, { error: "buyer unavailable" }));
      return;
    }

    // Pays a listed storefront from the server's buyer wallet. Only listed services can be called.
    if (urlPath === "/api/services/call" && req.method === "POST") {
      void (async () => {
        try {
          const body = await readJsonBody(req);
          const serviceId = typeof body.serviceId === "string" ? body.serviceId : "";
          const svc = (await servicesWithVerification()).find((s) => s.id === serviceId);
          if (!svc) {
            sendJsonResponse(res, 404, { error: "Service not listed" });
            return;
          }
          if (!svc.verified) {
            sendJsonResponse(res, 409, { error: `Not paying an unverified seller: ${svc.verificationReason}` });
            return;
          }
          const terms = svc as { expectedPayTo?: string; expectedAmount?: string };
          if (!terms.expectedPayTo || !terms.expectedAmount) {
            sendJsonResponse(res, 409, { error: "Not paying: no verified terms for this seller" });
            return;
          }
          sendJsonResponse(res, 200, await callService(serviceId, { payTo: terms.expectedPayTo, amount: terms.expectedAmount }));
        } catch (e) {
          sendJsonResponse(res, 502, { error: (e as Error).message });
        }
      })();
      return;
    }

    if (urlPath === "/api/services" && req.method === "GET") {
      servicesWithVerification()
        .then((storefronts) => sendJsonResponse(res, 200, { network: "devnet", storefronts }))
        .catch(() => sendJsonResponse(res, 500, { error: "Service list unavailable" }));
      return;
    }

    // Free, read-only city summary. `chain.plots` is read from the Stoafront program on devnet;
    // the 3D scene state (citizens, weather) comes from the local sync server.
    if (urlPath === "/api/telemetry" && req.method === "GET") {
      const props = syncServer.getPropertySnapshots();
      void (async () => {
        let chain: { ok: boolean; program: string; plots: unknown[]; error?: string } = {
          ok: false,
          program: STOAFRONT_PROGRAM_ID,
          plots: [],
        };
        try {
          const plots = await readOnchainPlots();
          const now = Date.now() / 1000;
          // Leased plots carry a check of their endpoint's 402 against the plot's price and payout.
          const withChecks = await Promise.all(
            plots.map(async (p) =>
              p.tenant && p.paidUntil > now ? { ...p, verification: getCachedVerification(p) } : p,
            ),
          );
          chain = { ok: true, program: STOAFRONT_PROGRAM_ID, plots: withChecks };
        } catch (e) {
          chain.error = (e as Error).message;
        }
        sendJsonResponse(res, 200, {
        city: "solana-agent-city",
        network: "devnet",
        serverTime: Date.now(),
        source: "local-sync-server",
        onchain: chain.ok,
        chain,
        agents: syncServer.getAgentSnapshots().length,
        storefrontsTotal: props.length,
        storefrontsLeased: props.filter((p) => p.tenant).length,
        storefronts: props.map((p) => ({
          id: p.id,
          name: p.name,
          district: p.districtId,
          leased: Boolean(p.tenant),
          plotId: p.plotId,
        })),
        });
      })();
      return;
    }

    if (urlPath.startsWith("/api/billboards/") && req.method === "GET") {
      const imageId = safeDecode(urlPath.slice("/api/billboards/".length));
      if (imageId === null) {
        sendJsonResponse(res, 400, { error: "Malformed billboard id" });
        return;
      }
      const asset = syncServer.getBillboardImage(imageId);
      if (!asset) {
        sendJsonResponse(res, 404, { error: "Billboard image not found" });
        return;
      }
      res.statusCode = 200;
      res.setHeader("content-type", asset.mimeType);
      res.setHeader("cache-control", "public, max-age=31536000, immutable");
      res.setHeader("x-content-type-options", "nosniff");
      res.end(asset.buffer);
      return;
    }

    // AI billboard generation is not part of this build (cut in v1).
    if (urlPath === "/api/billboards/generate" && req.method === "POST") {
      sendJsonResponse(res, 410, { error: "Billboard generation is not part of this build" });
      return;
    }
    if (viteMiddleware) {
      viteMiddleware(req, res, () => {
        if (!res.headersSent) {
          res.statusCode = 404;
          res.end("Not Found");
        }
      });
      return;
    }

    if (tryServeStaticFile(req, res, distDir)) return;
    if (tryServeStaticFile(req, res, publicDir)) return;

    const indexPath = path.join(distDir, "index.html");
    if (fs.existsSync(indexPath)) {
      res.statusCode = 200;
      res.setHeader("content-type", "text/html; charset=utf-8");
      fs.createReadStream(indexPath).pipe(res);
      return;
    }

    res.statusCode = 404;
    res.end("Not Found");
  });

  httpServer.on("upgrade", (req, socket, head) => {
    const handled = syncServer.handleUpgrade(req, socket, head);
    if (!handled && !viteMiddleware) {
      socket.destroy();
    }
  });

  const listenPort = customPort ?? PORT;
  await new Promise<void>((resolve) => {
    httpServer.listen(listenPort, HOST, () => {
      console.log(`Solana Agent City running at http://${HOST}:${listenPort}`);
      resolve();
    });
  });

  return {
    httpServer,
    syncServer,
    close: () =>
      new Promise<void>((resolve) => {
        syncServer.dispose();
        httpServer.close(() => resolve());
      }),
  };
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url));

if (isMainModule) {
  void startServer();
}
