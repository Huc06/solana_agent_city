// Reads the city's free summary endpoint. The city URL comes from the environment.
const CITY_URL = process.env.CITY_URL ?? "http://localhost:3001";
const TIMEOUT_MS = 8_000;

export async function cityTelemetry(): Promise<unknown> {
  const url = new URL("/api/telemetry", CITY_URL);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1"))) {
    throw new Error("CITY_URL must be https, or http on localhost");
  }
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // Tenant names are free text from builders. The summary keeps only fixed fields and counts.
  const body = (await res.json()) as Record<string, unknown>;
  return {
    city: body.city,
    network: body.network,
    serverTime: body.serverTime,
    onchain: body.onchain,
    agents: body.agents,
    storefrontsTotal: body.storefrontsTotal,
    storefrontsLeased: body.storefrontsLeased,
    storefronts: Array.isArray(body.storefronts)
      ? body.storefronts.map((s: { id?: unknown; name?: unknown; district?: unknown; leased?: unknown }) => ({
          id: s.id,
          name: s.name,
          district: s.district,
          leased: s.leased,
        }))
      : [],
  };
}
