import { USDC_DEVNET_ADDRESS } from "@x402/svm";

// Devnet only. Any other network is refused, even if an endpoint asks for it.
export const DEVNET_NETWORK = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
export const DEVNET_USDC_MINT = USDC_DEVNET_ADDRESS;

// USDC has 6 decimals. Caps are in atomic units (1 USDC = 1_000_000).
function atomicFromEnv(name: string, fallback: bigint): bigint {
  const raw = process.env[name];
  if (!raw) return fallback;
  if (!/^\d+$/.test(raw)) throw new Error(`${name} must be an integer in atomic USDC units`);
  return BigInt(raw);
}

export const PER_CALL_CAP = atomicFromEnv("MCP_PER_CALL_CAP_ATOMIC", 100_000n); // 0.10 USDC
export const SESSION_CAP = atomicFromEnv("MCP_SESSION_CAP_ATOMIC", 1_000_000n); // 1.00 USDC

export const REGISTRY_PATH = process.env.MCP_REGISTRY_PATH ?? new URL("../registry.json", import.meta.url).pathname;
// The live city by default. Set CITY_URL to use another city, such as http://localhost:3001.
export const CITY_URL = process.env.CITY_URL ?? "https://stoafront-production.up.railway.app";
export const KEYPAIR_PATH = process.env.MCP_DEVNET_KEYPAIR;
export const REQUEST_TIMEOUT_MS = 15_000;
export const MAX_RESPONSE_CHARS = 8_000;
