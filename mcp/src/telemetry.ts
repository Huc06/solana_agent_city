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
  return res.json();
}
