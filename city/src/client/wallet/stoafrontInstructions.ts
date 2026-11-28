import {
  address,
  appendTransactionMessageInstruction,
  compileTransaction,
  createSolanaRpc,
  createTransactionMessage,
  getAddressEncoder,
  getBase64EncodedWireTransaction,
  getProgramDerivedAddress,
  getSignatureFromTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  getUtf8Encoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
  type ReadonlyUint8Array,
} from "@solana/kit";
import type { ConnectedWallet } from "./WalletContext";

export const STOAFRONT_PROGRAM_ID = address("9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1");
export const DEVNET_USDC_MINT = address("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
export const TREASURY_OWNER = address("CpedPVCVFSvkhzGiCKe8QkCuQrHai4L5zjaANNHuDRLk");
export const TOKEN_PROGRAM = address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ASSOCIATED_TOKEN_PROGRAM = address("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const SYSTEM_PROGRAM = address("11111111111111111111111111111111");
const DEVNET_RPC = "https://api.devnet.solana.com";
export const RENT_PER_DAY_ATOMIC = 10_000n;

const rpc = createSolanaRpc(DEVNET_RPC);
const addressEncoder = getAddressEncoder();
const utf8 = getUtf8Encoder();

export interface LeaseArgs {
  days: number;
  name: string;
  endpoint: string;
  pricePerCall: bigint;
  payTo: string;
}

export interface LeaseSubmission {
  signature: string;
  confirmed: Promise<void>;
  /** True when Kora paid the network fee. */
  sponsored?: boolean;
}

function concat(...parts: readonly ReadonlyUint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function u32(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, true);
  return bytes;
}

function u64(value: bigint): Uint8Array {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, value, true);
  return bytes;
}

async function discriminator(name: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", utf8.encode(name));
  return new Uint8Array(digest.slice(0, 8));
}

function borshString(value: string): Uint8Array {
  const bytes = utf8.encode(value);
  return concat(u32(bytes.length), bytes);
}

export async function encodeInitPlotData(plotId: number): Promise<Uint8Array> {
  return concat(await discriminator("global:init_plot"), u32(plotId));
}

export async function encodeLeaseData(args: LeaseArgs): Promise<Uint8Array> {
  return concat(
    await discriminator("global:lease"),
    u32(args.days),
    borshString(args.name),
    borshString(args.endpoint),
    u64(args.pricePerCall),
    addressEncoder.encode(address(args.payTo)),
  );
}

export async function plotPda(plotId: number): Promise<Address> {
  const [plot] = await getProgramDerivedAddress({
    programAddress: STOAFRONT_PROGRAM_ID,
    seeds: [utf8.encode("plot"), u32(plotId)],
  });
  return plot;
}

export async function associatedTokenAddress(owner: Address): Promise<Address> {
  const [tokenAccount] = await getProgramDerivedAddress({
    programAddress: ASSOCIATED_TOKEN_PROGRAM,
    seeds: [addressEncoder.encode(owner), addressEncoder.encode(TOKEN_PROGRAM), addressEncoder.encode(DEVNET_USDC_MINT)],
  });
  return tokenAccount;
}

export async function createLeaseInstructions(
  plotId: number,
  tenant: Address,
  args: LeaseArgs,
  initialize: boolean,
): Promise<Instruction[]> {
  const plot = await plotPda(plotId);
  const instructions: Instruction[] = [];
  if (initialize) {
    instructions.push({
      programAddress: STOAFRONT_PROGRAM_ID,
      accounts: [
        { address: plot, role: 1 },
        { address: tenant, role: 3 },
        { address: SYSTEM_PROGRAM, role: 0 },
      ],
      data: await encodeInitPlotData(plotId),
    } as Instruction);
  }
  const tenantUsdc = await associatedTokenAddress(tenant);
  const treasuryUsdc = await associatedTokenAddress(TREASURY_OWNER);
  instructions.push({
    programAddress: STOAFRONT_PROGRAM_ID,
    accounts: [
      { address: plot, role: 1 },
      { address: tenant, role: 3 },
      { address: tenantUsdc, role: 1 },
      { address: treasuryUsdc, role: 1 },
      { address: DEVNET_USDC_MINT, role: 0 },
      { address: TOKEN_PROGRAM, role: 0 },
    ],
    data: await encodeLeaseData(args),
  } as Instruction);
  return instructions;
}

function base58(bytes: ReadonlyUint8Array): string {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let value = BigInt(`0x${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("") || "0"}`);
  let output = "";
  while (value > 0n) {
    output = alphabet[Number(value % 58n)] + output;
    value /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    output = "1" + output;
  }
  return output;
}

function wasWalletRejection(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /reject|cancel|declin/i.test(message);
}

export class WalletRejectedError extends Error {}
export class NotSentError extends Error {}
export class TransactionFailedError extends Error {
  constructor(readonly signature: string, readonly programError: unknown) {
    super(`Transaction failed: ${JSON.stringify(programError)}`);
  }
}

async function waitForFinalization(signature: string): Promise<void> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const { value } = await rpc.getSignatureStatuses([signature as never]).send();
    const status = value[0];
    if (status?.err) throw new TransactionFailedError(signature, status.err);
    if (status?.confirmationStatus === "finalized") return;
    await new Promise((resolve) => window.setTimeout(resolve, 1_500));
  }
  throw new Error("Transaction was sent but did not finalize in time.");
}

export async function ensureRentBalance(tenant: Address, days: number): Promise<void> {
  const tenantUsdc = await associatedTokenAddress(tenant);
  const needed = RENT_PER_DAY_ATOMIC * BigInt(days);
  try {
    const balance = await rpc.getTokenAccountBalance(tenantUsdc).send();
    if (BigInt(balance.value.amount) >= needed) return;
  } catch {
    // A missing token account is the same actionable condition for this flow.
  }
  throw new Error("INSUFFICIENT_USDC");
}

// Kora pays the network fee when the city exposes its Kora URL. The user then needs no SOL.
// Kora only co-signs the fee payer slot; the wallet signs as tenant.
async function koraRpc<T>(url: string, method: string, params: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (!body.result) throw new Error(body.error?.message ?? `Kora ${method} failed`);
  return body.result;
}

async function koraUrl(): Promise<string | null> {
  try {
    const res = await fetch("/api/kora");
    if (!res.ok) return null;
    const body = (await res.json()) as { rpcUrl?: string | null };
    return body.rpcUrl ?? null;
  } catch {
    return null;
  }
}

export async function submitLease(
  connectedWallet: ConnectedWallet,
  plotId: number,
  args: LeaseArgs,
): Promise<LeaseSubmission> {
  const tenant = address(connectedWallet.address);
  const plot = await plotPda(plotId);
  const existing = await rpc.getAccountInfo(plot, { encoding: "base64" }).send();
  const instructions = await createLeaseInstructions(plotId, tenant, args, !existing.value);

  // Sponsored path: the plot account exists (the city creates them), the wallet can sign without
  // sending, and the city runs Kora. Otherwise fall through to the tenant-paid path below.
  const sponsor = existing.value && connectedWallet.signTransaction ? await koraUrl() : null;
  if (sponsor && connectedWallet.signTransaction) {
    const { signer_address } = await koraRpc<{ signer_address: string }>(sponsor, "getPayerSigner");
    const { value: blockhash } = await rpc.getLatestBlockhash().send();
    let sponsored: any = pipe(
      createTransactionMessage({ version: 0 }),
      (current) => setTransactionMessageFeePayer(address(signer_address), current),
      (current) => setTransactionMessageLifetimeUsingBlockhash(blockhash, current),
    );
    for (const instruction of instructions) sponsored = appendTransactionMessageInstruction(instruction, sponsored);
    const wire = getTransactionEncoder().encode(compileTransaction(sponsored));
    let signedBytes: ReadonlyUint8Array;
    try {
      const signed = await connectedWallet.signTransaction.signTransaction({
        transaction: wire,
        account: connectedWallet.account,
        chain: "solana:devnet",
      });
      signedBytes = signed[0]?.signedTransaction;
      if (!signedBytes) throw new Error("Wallet returned no signed transaction");
    } catch (error) {
      if (wasWalletRejection(error)) throw new WalletRejectedError("Signature cancelled. Nothing was sent.");
      throw error;
    }
    const decoded = getTransactionDecoder().decode(signedBytes);
    let signature: string;
    try {
      const sent = await koraRpc<{ signature: string }>(sponsor, "signAndSendTransaction", {
        transaction: getBase64EncodedWireTransaction(decoded),
        signer_key: signer_address,
      });
      signature = sent.signature;
    } catch (error) {
      throw new NotSentError(error instanceof Error ? error.message : "Kora refused the transaction");
    }
    return { signature, confirmed: waitForFinalization(signature), sponsored: true };
  }

  const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();
  let message: any = pipe(
    createTransactionMessage({ version: 0 }),
    (current) => setTransactionMessageFeePayer(tenant, current),
    (current) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, current),
  );
  for (const instruction of instructions) {
    message = appendTransactionMessageInstruction(instruction, message);
  }
  const unsignedTransaction = compileTransaction(message);
  const wireTransaction = getTransactionEncoder().encode(unsignedTransaction);

  if (connectedWallet.signTransaction) {
    let signedTransaction: ReadonlyUint8Array;
    try {
      const signed = await connectedWallet.signTransaction.signTransaction({
        transaction: wireTransaction,
        account: connectedWallet.account,
        chain: "solana:devnet",
      });
      signedTransaction = signed[0]?.signedTransaction;
      if (!signedTransaction) throw new Error("Wallet returned no signed transaction");
    } catch (error) {
      if (wasWalletRejection(error)) throw new WalletRejectedError("Signature cancelled. Nothing was sent.");
      throw error;
    }

    const decoded = getTransactionDecoder().decode(signedTransaction);
    const signature = getSignatureFromTransaction(decoded);
    try {
      await rpc.sendTransaction(getBase64EncodedWireTransaction(decoded), {
        encoding: "base64",
        preflightCommitment: "confirmed",
      }).send();
    } catch (error) {
      throw new NotSentError(error instanceof Error ? error.message : "The network refused the transaction");
    }
    return { signature, confirmed: waitForFinalization(signature) };
  }

  if (connectedWallet.signAndSendTransaction) {
    let signature: string;
    try {
      const sent = await connectedWallet.signAndSendTransaction.signAndSendTransaction({
        transaction: wireTransaction,
        account: connectedWallet.account,
        chain: "solana:devnet",
      });
      const rawSignature = sent[0]?.signature;
      if (!rawSignature) throw new Error("Wallet returned no transaction signature");
      signature = base58(rawSignature);
    } catch (error) {
      if (wasWalletRejection(error)) throw new WalletRejectedError("Signature cancelled. Nothing was sent.");
      throw error;
    }
    return { signature, confirmed: waitForFinalization(signature) };
  }

  throw new Error("This wallet cannot sign Solana transactions.");
}
