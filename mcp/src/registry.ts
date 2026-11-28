import fs from "node:fs";
import { CITY_URL, REGISTRY_PATH } from "./config.js";

export interface StorefrontEntry {
  id: string;
  name: string;
  description: string;
  endpoint: string;
  city?: string;
  priceLabel?: string;
  /** Set by the city: the plot is leased and its endpoint's 402 matches the plot. */
  verified?: boolean;
  verificationReason?: string;
  /** The verified plot's payout wallet and price; the payment must match them. */
  expectedPayTo?: string;
  expectedAmount?: string;
}

function parseEntries(raw: unknown): StorefrontEntry[] {
  const list = (raw as { storefronts?: unknown })?.storefronts;
  if (!Array.isArray(list)) throw new Error("storefronts must be an array");
  return list.map((s) => {
    const e = s as Partial<StorefrontEntry>;
    if (!e.id || !e.name || !e.endpoint) throw new Error("each storefront needs id, name and endpoint");
    return { id: e.id, name: e.name, description: e.description ?? "", endpoint: e.endpoint, city: e.city, priceLabel: e.priceLabel, verified: e.verified === true, verificationReason: e.verificationReason, expectedPayTo: e.expectedPayTo, expectedAmount: e.expectedAmount };
  });
}

// Services come from the city, so every agent sees the same list the city shows.
// If the city cannot be reached, fall back to a local registry file.
export async function loadServices(): Promise<StorefrontEntry[]> {
  try {
    const res = await fetch(new URL("/api/services", CITY_URL), { redirect: "error", signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseEntries(await res.json());
  } catch (e) {
    // Local registry only when the user sets MCP_REGISTRY_PATH explicitly. Otherwise a city outage is an error.
    if (!process.env.MCP_REGISTRY_PATH) throw new Error(`city service list unavailable: ${(e as Error).message}`);
    return parseEntries(JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8")));
  }
}

export async function findStorefront(id: string): Promise<StorefrontEntry | undefined> {
  return (await loadServices()).find((s) => s.id === id);
}
