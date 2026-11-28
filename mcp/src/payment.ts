import fs from "node:fs";
import type { PaymentRequirements } from "@x402/core/types";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { registerExactSvmScheme } from "@x402/svm/exact/client";
import { DEVNET_NETWORK, SESSION_CAP } from "./config.js";
import { resolvedWalletPath } from "./wallet.js";
import { safeFetch } from "./net.js";

// Session spend is counted in atomic USDC and lives only in this process.
let sessionSpent = 0n;

export function sessionSpentAtomic(): bigint {
  return sessionSpent;
}

// Reserve an amount against the session cap before paying. Throws if the amount is not positive
// or if it would exceed the cap.
export function reserveSpend(amount: bigint): void {
  if (amount <= 0n) {
    throw new Error(`refusing non-positive amount: ${amount}`);
  }
  if (sessionSpent + amount > SESSION_CAP) {
    throw new Error(`session cap reached: ${sessionSpent}/${SESSION_CAP} atomic spent`);
  }
  sessionSpent += amount;
}

// Give back a reservation for a transaction that was never sent.
export function releaseSpend(amount: bigint): void {
  sessionSpent = sessionSpent > amount ? sessionSpent - amount : 0n;
}

// The wallet is MCP_DEVNET_KEYPAIR if set, otherwise the file wallet_create writes.
// So a wallet made in this session works right away, with no restart.
export function hasWallet(): boolean {
  return fs.existsSync(resolvedWalletPath());
}

// Loads a Solana CLI keypair file (JSON array of 64 bytes). The key is never logged.
// The policy only lets the client pay the exact requirement that was checked and reserved.
// If the endpoint changes its terms on the retry, no option matches and nothing is paid.
export async function buildPayingFetch(expected: PaymentRequirements): Promise<typeof globalThis.fetch> {
  if (!hasWallet()) throw new Error("no devnet wallet yet: run wallet_create");
  const bytes = Uint8Array.from(JSON.parse(fs.readFileSync(resolvedWalletPath(), "utf8")) as number[]);
  const signer = await createKeyPairSignerFromBytes(bytes);
  const client = new x402Client();
  registerExactSvmScheme(client, { signer, networks: [DEVNET_NETWORK] });
  client.registerPolicy((_version, reqs) =>
    reqs.filter(
      (r) =>
        r.scheme === expected.scheme &&
        r.network === expected.network &&
        r.asset === expected.asset &&
        r.payTo === expected.payTo &&
        r.amount === expected.amount,
    ),
  );
  return wrapFetchWithPayment(safeFetch as unknown as typeof globalThis.fetch, client);
}
