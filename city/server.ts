import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import url from "node:url";
import { createServer as createViteServer } from "vite";
import { getDistrictLabel } from "./src/shared/cityLayout";
import { generateBillboardImage } from "./src/server/billboardGenerator";
import { CitySyncServer } from "./src/server/syncServer";
import { STOAFRONT_PROGRAM_ID, readOnchainPlots } from "./src/server/chainPlots";
import { buyerStatus, callService, listedServices, recentCalls } from "./src/server/serviceCalls";
import { FaucetError, sendStarterUsdc } from "./src/server/faucet";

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
      sendJsonResponse(res, 200, { city, storefronts: listedServices().filter((s) => s.city === city) });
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
          if (!listedServices().some((s) => s.id === serviceId)) {
            sendJsonResponse(res, 404, { error: "Service not listed" });
            return;
          }
          sendJsonResponse(res, 200, await callService(serviceId));
        } catch (e) {
          sendJsonResponse(res, 502, { error: (e as Error).message });
        }
      })();
      return;
    }

    if (urlPath === "/api/services" && req.method === "GET") {
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "storefronts.json"), "utf8"));
        sendJsonResponse(res, 200, { network: "devnet", storefronts: raw.storefronts ?? [] });
      } catch {
        sendJsonResponse(res, 500, { error: "Service list unavailable" });
      }
      return;
    }

    // Free, read-only city summary. Lease state comes from the local sync server, not the chain,
    // until the Anchor program is deployed. Say so wherever this is shown.
    if (urlPath === "/api/telemetry" && req.method === "GET") {
      const props = syncServer.getPropertySnapshots();
      void (async () => {
        let chain: { ok: boolean; program: string; plots: unknown[]; error?: string } = {
          ok: false,
          program: STOAFRONT_PROGRAM_ID,
          plots: [],
        };
        try {
          chain = { ok: true, program: STOAFRONT_PROGRAM_ID, plots: await readOnchainPlots() };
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

    if (urlPath === "/api/billboards/generate" && req.method === "POST") {
      void (async () => {
        try {
          const body = await readJsonBody(req);
          const propertyId =
            typeof body.propertyId === "string" ? body.propertyId.trim() : "";
          const prop = syncServer.getProperty(propertyId);
          if (!prop) {
            sendJsonResponse(res, 404, { error: "Property not found" });
            return;
          }
          // A leased storefront's billboard can only be changed by its owner.
          const ownerToken =
            typeof body.ownerToken === "string" ? body.ownerToken : "";
          if (prop.tenant && !syncServer.verifyOwner(prop.id, ownerToken)) {
            sendJsonResponse(res, 403, { error: "Only the storefront owner can change its billboard" });
            return;
          }
          // Capture the lease now: generation takes seconds, and the lease may change meanwhile.
          const tenantAtRequest = prop.tenant;

          const projectName =
            typeof body.projectName === "string" && body.projectName.trim()
              ? body.projectName.trim().slice(0, 32)
              : (prop.tenant?.projectName ?? "Solana Agent");
          const tagline =
            typeof body.tagline === "string" && body.tagline.trim()
              ? body.tagline.trim().slice(0, 72)
              : (prop.tenant?.tagline ?? "Autonomous Solana Agent Services");
          const brandColor =
            typeof body.brandColor === "string" &&
            /^#[0-9a-fA-F]{6}$/.test(body.brandColor)
              ? body.brandColor
              : (prop.tenant?.brandColor ?? "#14f195");
          const customPrompt =
            typeof body.customPrompt === "string"
              ? body.customPrompt.trim().slice(0, 140)
              : undefined;

          const generated = await generateBillboardImage({
            projectName,
            tagline,
            brandColor,
            districtName: getDistrictLabel(prop.districtId),
            propertyKind: prop.kind,
            customPrompt,
          });

          const imageUrl = syncServer.storeBillboardImage(
            generated.buffer,
            generated.mimeType,
          );
          // Attach only to the same lease, and only if the owner token still matches.
          // A vacant property, or a lease that changed meanwhile, gets the URL but no attachment.
          syncServer.applyBillboardIfOwner(prop.id, tenantAtRequest, ownerToken, imageUrl);

          sendJsonResponse(res, 200, { imageUrl });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "Failed to generate billboard image";
          const status = message.includes("not configured") ? 503 : 500;
          sendJsonResponse(res, status, { error: message });
        }
      })();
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
