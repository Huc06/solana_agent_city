import { generateKeyPairSync } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { address, createKeyPairSignerFromBytes, createSolanaRpc } from "@solana/kit";
import { DEVNET_USDC_MINT, KEYPAIR_PATH } from "./config.js";

// Devnet RPC only. The wallet tools never talk to any other cluster.
const DEVNET_RPC = process.env.MCP_DEVNET_RPC ?? "https://api.devnet.solana.com";

export function resolvedWalletPath(): string {
  return KEYPAIR_PATH ?? path.join(os.homedir(), ".solana-agent-city", "devnet-keypair.json");
}

// Makes a new Ed25519 keypair in the Solana CLI format (64 bytes: seed then public key).
// Writes it with owner-only permissions and refuses to overwrite. Returns the address only.
export async function createWallet(filePath: string): Promise<string> {
  if (fs.existsSync(filePath)) {
    throw new Error(`a wallet already exists at ${filePath}; use it or move it first`);
  }
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const seed = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32);
  const pub = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  const bytes = Uint8Array.from([...seed, ...pub]);

  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(filePath, JSON.stringify(Array.from(bytes)), { mode: 0o600, flag: "wx" });
  const signer = await createKeyPairSignerFromBytes(bytes);
  return signer.address;
}

const BAD_KEY_FILE = "wallet file is not a valid 64-byte keypair";

// Reads the address from a keypair file. Errors are generic on purpose: parser messages can echo file contents.
export async function walletAddress(filePath: string): Promise<string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    throw new Error(BAD_KEY_FILE);
  }
  if (
    !Array.isArray(parsed) ||
    parsed.length !== 64 ||
    !parsed.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)
  ) {
    throw new Error(BAD_KEY_FILE);
  }
  try {
    const signer = await createKeyPairSignerFromBytes(Uint8Array.from(parsed));
    return signer.address;
  } catch {
    throw new Error(BAD_KEY_FILE);
  }
}

export interface WalletBalances {
  address: string;
  sol: string;
  usdc: string;
}

// Reads SOL and devnet USDC balances. Returns zero-filled values when the account does not exist yet.
export async function walletBalances(addr: string): Promise<WalletBalances> {
  const rpc = createSolanaRpc(DEVNET_RPC);
  const owner = address(addr);
  const lamports = (await rpc.getBalance(owner).send()).value;
  const tokens = await rpc
    .getTokenAccountsByOwner(owner, { mint: address(DEVNET_USDC_MINT) }, { encoding: "jsonParsed" })
    .send();
  let usdcAtomic = 0n;
  for (const acct of tokens.value) {
    const info = (acct.account.data as { parsed?: { info?: { tokenAmount?: { amount?: string } } } }).parsed;
    usdcAtomic += BigInt(info?.info?.tokenAmount?.amount ?? "0");
  }
  return {
    address: addr,
    sol: (Number(lamports) / 1e9).toFixed(4),
    usdc: (Number(usdcAtomic) / 1e6).toFixed(2),
  };
}

// Signer for transactions, read from the keypair file. The key is never logged.
export async function walletSigner(filePath: string) {
  const bytes = Uint8Array.from(JSON.parse(fs.readFileSync(filePath, "utf8")) as number[]);
  return createKeyPairSignerFromBytes(bytes);
}
