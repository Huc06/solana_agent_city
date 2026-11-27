import fs from "node:fs";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { registerExactSvmScheme } from "@x402/svm/exact/client";
import { DEVNET_NETWORK, KEYPAIR_PATH, SESSION_CAP } from "./config.js";

// Session spend is counted in atomic USDC and lives only in this process.
let sessionSpent = 0n;

export function sessionSpentAtomic(): bigint {
  return sessionSpent;
}

// Reserve an amount against the session cap before paying. Throws if it would exceed the cap.
export function reserveSpend(amount: bigint): void {
  if (sessionSpent + amount > SESSION_CAP) {
    throw new Error(`session cap reached: ${sessionSpent}/${SESSION_CAP} atomic spent`);
  }
  sessionSpent += amount;
}

export function hasWallet(): boolean {
  return Boolean(KEYPAIR_PATH);
}

// Loads a Solana CLI keypair file (JSON array of 64 bytes). The key is never logged.
export async function buildPayingFetch(): Promise<typeof globalThis.fetch> {
  if (!KEYPAIR_PATH) throw new Error("MCP_DEVNET_KEYPAIR is not set");
  const bytes = Uint8Array.from(JSON.parse(fs.readFileSync(KEYPAIR_PATH, "utf8")) as number[]);
  const signer = await createKeyPairSignerFromBytes(bytes);
  const client = new x402Client();
  registerExactSvmScheme(client, { signer, networks: [DEVNET_NETWORK] });
  return wrapFetchWithPayment(globalThis.fetch, client);
}
