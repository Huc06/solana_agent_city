import fs from "node:fs";
import { REGISTRY_PATH } from "./config.js";

export interface StorefrontEntry {
  id: string;
  name: string;
  description: string;
  endpoint: string;
}

// The registry is a JSON file until the Plot accounts on devnet can be read.
export function loadRegistry(): StorefrontEntry[] {
  const raw = JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8")) as { storefronts?: unknown };
  if (!Array.isArray(raw.storefronts)) throw new Error("registry.json must have a storefronts array");
  return raw.storefronts.map((s) => {
    const e = s as Partial<StorefrontEntry>;
    if (!e.id || !e.name || !e.endpoint) throw new Error("each storefront needs id, name and endpoint");
    return { id: e.id, name: e.name, description: e.description ?? "", endpoint: e.endpoint };
  });
}

export function findStorefront(id: string): StorefrontEntry | undefined {
  return loadRegistry().find((s) => s.id === id);
}
