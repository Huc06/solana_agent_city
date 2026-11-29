import { createHash } from "node:crypto";
import {
  address,
  createSolanaRpc,
  createTransactionMessage,
  getAddressEncoder,
  getBase64EncodedWireTransaction,
  getProgramDerivedAddress,
  getUtf8Encoder,
  pipe,
  appendTransactionMessageInstruction,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  partiallySignTransactionMessageWithSigners,
  signTransactionMessageWithSigners,
  getSignatureFromTransaction,
  type Address,
  type Blockhash,
  type ReadonlyUint8Array,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";
import { KoraClient } from "@solana/kora";
import { DEVNET_USDC_MINT } from "./config.js";

// The Stoafront Anchor program on devnet (issue #15).
export const PROGRAM_ID: Address = address("9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1");
const DEVNET_RPC = process.env.MCP_DEVNET_RPC ?? "https://api.devnet.solana.com";
// The city's fee sponsor by default, so a new user needs no SOL. Set KORA_RPC_URL=off to pay fees yourself.
const KORA_RPC_URL =
  process.env.KORA_RPC_URL === "off" ? undefined : (process.env.KORA_RPC_URL ?? "https://kora-production-f357923a.up.railway.app");
const TOKEN_PROGRAM: Address = address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ASSOCIATED_TOKEN_PROGRAM: Address = address("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const SYSTEM_PROGRAM: Address = address("11111111111111111111111111111111");

// Owner of the treasury USDC account that receives rent. Set MCP_TREASURY_OWNER on the server.
export const TREASURY_OWNER = process.env.MCP_TREASURY_OWNER ?? "CpedPVCVFSvkhzGiCKe8QkCuQrHai4L5zjaANNHuDRLk";

const rpc = createSolanaRpc(DEVNET_RPC);
const addrEnc = getAddressEncoder();
const utf8 = getUtf8Encoder();

function disc(name: string): Uint8Array {
  return new Uint8Array(createHash("sha256").update(name).digest().subarray(0, 8));
}

function u32(n: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
}

function u64(n: bigint): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, n, true);
  return b;
}

function borshString(s: string): Uint8Array {
  const bytes = utf8.encode(s);
  return concat(u32(bytes.length), bytes);
}

function concat(...parts: ReadonlyUint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

export async function plotPda(plotId: number): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: PROGRAM_ID,
    seeds: [utf8.encode("plot"), u32(plotId)],
  });
  return pda;
}

export async function associatedTokenAddress(owner: Address): Promise<Address> {
  const [ata] = await getProgramDerivedAddress({
    programAddress: ASSOCIATED_TOKEN_PROGRAM,
    seeds: [addrEnc.encode(owner), addrEnc.encode(TOKEN_PROGRAM), addrEnc.encode(address(DEVNET_USDC_MINT))],
  });
  return ata;
}

export function encodeInitPlotData(plotId: number): Uint8Array {
  return concat(disc("global:init_plot"), u32(plotId));
}

export function encodeLeaseData(args: {
  days: number;
  name: string;
  endpoint: string;
  pricePerCall: bigint;
  payTo: Address;
}): Uint8Array {
  return concat(
    disc("global:lease"),
    u32(args.days),
    borshString(args.name),
    borshString(args.endpoint),
    u64(args.pricePerCall),
    addrEnc.encode(args.payTo),
  );
}

export function encodeRenewData(days: number): Uint8Array {
  return concat(disc("global:renew"), u32(days));
}

function initPlotIx(plot: Address, payer: TransactionSigner, plotId: number): Instruction {
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      { address: plot, role: 1 },
      { address: payer.address, role: 3, signer: payer } as never,
      { address: SYSTEM_PROGRAM, role: 0 },
    ],
    data: encodeInitPlotData(plotId),
  } as unknown as Instruction;
}

function leaseIx(
  plot: Address,
  tenant: TransactionSigner,
  tenantUsdc: Address,
  treasuryUsdc: Address,
  args: { days: number; name: string; endpoint: string; pricePerCall: bigint; payTo: Address },
): Instruction {
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      { address: plot, role: 1 },
      { address: tenant.address, role: 3, signer: tenant } as never,
      { address: tenantUsdc, role: 1 },
      { address: treasuryUsdc, role: 1 },
      { address: address(DEVNET_USDC_MINT), role: 0 },
      { address: TOKEN_PROGRAM, role: 0 },
    ],
    data: encodeLeaseData({
      days: args.days,
      name: args.name,
      endpoint: args.endpoint,
      pricePerCall: args.pricePerCall,
      payTo: args.payTo,
    }),
  } as unknown as Instruction;
}

function renewIx(
  plot: Address,
  tenant: TransactionSigner,
  tenantUsdc: Address,
  treasuryUsdc: Address,
  days: number,
): Instruction {
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      { address: plot, role: 1 },
      { address: tenant.address, role: 3, signer: tenant } as never,
      { address: tenantUsdc, role: 1 },
      { address: treasuryUsdc, role: 1 },
      { address: address(DEVNET_USDC_MINT), role: 0 },
      { address: TOKEN_PROGRAM, role: 0 },
    ],
    data: encodeRenewData(days),
  } as unknown as Instruction;
}

// Thrown when the network refused the transaction before it was sent: nothing was paid.
export class NotSentError extends Error {}

export function koraSponsorshipEnabled(): boolean {
  return Boolean(KORA_RPC_URL);
}

function buildTransactionMessage(
  ixs: Instruction[],
  feePayer: TransactionSigner,
  blockhash: { blockhash: Blockhash; lastValidBlockHeight: bigint },
): any {
  let msg: any = pipe(
    createTransactionMessage({ version: 0 }),
    (m: any) => setTransactionMessageFeePayerSigner(feePayer, m),
  );
  msg = setTransactionMessageLifetimeUsingBlockhash(blockhash, msg);
  for (const ix of ixs) msg = appendTransactionMessageInstruction(ix, msg);
  return msg;
}

async function sendAndConfirm(ixs: Instruction[], user: TransactionSigner): Promise<string> {
  if (KORA_RPC_URL) {
    const kora = new KoraClient({ rpcUrl: KORA_RPC_URL });
    const [{ signer_address }, { blockhash }] = await Promise.all([kora.getPayerSigner(), kora.getBlockhash()]);
    // Kora adds this signer's signature after the user has signed the message.
    const koraFeePayer = { address: address(signer_address) } as TransactionSigner;
    const msg = buildTransactionMessage(ixs, koraFeePayer, {
      blockhash: blockhash as Blockhash,
      // Kora's RPC method returns only the blockhash. The server validates the blockhash before sending.
      lastValidBlockHeight: BigInt(Number.MAX_SAFE_INTEGER),
    });
    const userSigned = await partiallySignTransactionMessageWithSigners(msg);
    // The transaction id is the fee payer's signature, which only Kora adds, so it cannot be
    // known before sending. A clear Kora rejection means nothing was sent; any other error keeps
    // the spend reserved, because the transaction may have landed.
    try {
      const { signature } = await kora.signAndSendTransaction({
        signer_key: koraFeePayer.address,
        transaction: getBase64EncodedWireTransaction(userSigned),
      });
      return waitConfirmed(signature);
    } catch (e) {
      const rejected = /validation|not allowed|invalid|insufficient|simulation/i.test((e as Error).message);
      if (rejected) throw new NotSentError((e as Error).message);
      throw new Error(`Kora send unclear, spend kept reserved: ${(e as Error).message}`);
    }
  }

  const { value: blockhash } = await rpc.getLatestBlockhash().send();
  const signed = await signTransactionMessageWithSigners(buildTransactionMessage(ixs, user, blockhash));
  const sig = getSignatureFromTransaction(signed);
  try {
    await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" }).send();
  } catch (e) {
    throw new NotSentError((e as Error).message);
  }
  return waitConfirmed(sig);
}

// Waits for a confirmed status and surfaces a program error instead of reporting success.
async function waitConfirmed(sig: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const { value } = await rpc.getSignatureStatuses([sig as never]).send();
    const st = value[0];
    if (st?.err) throw new Error(`transaction failed: ${JSON.stringify(st.err)}`);
    if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return sig;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("transaction not confirmed in time");
}

export interface PlotState {
  plotId: number;
  tenant: string;
  payTo: string;
  pricePerCall: string;
  paidUntil: number;
  name: string;
  endpoint: string;
  billboardUri: string;
  address: string;
}

// Reads every Plot account the program owns on devnet.
export async function readPlots(): Promise<PlotState[]> {
  const accounts = await rpc
    .getProgramAccounts(PROGRAM_ID, {
      encoding: "base64",
      filters: [{ memcmp: { offset: 0n, bytes: bs58(disc("account:Plot")) as never, encoding: "base58" } }],
    })
    .send();
  return accounts.map((a) => decodePlot(a.pubkey, Buffer.from(a.account.data[0], "base64")));
}

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function bs58(bytes: Uint8Array): string {
  let n = BigInt("0x" + (Buffer.from(bytes).toString("hex") || "0"));
  let s = "";
  while (n > 0n) {
    s = ALPHABET[Number(n % 58n)] + s;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b === 0) s = "1" + s;
    else break;
  }
  return s;
}

function decodePlot(pubkey: string, data: Buffer): PlotState {
  let o = 8;
  const plotId = data.readUInt32LE(o); o += 4;
  const tenant = bs58(data.subarray(o, o + 32)); o += 32;
  const payTo = bs58(data.subarray(o, o + 32)); o += 32;
  const pricePerCall = data.readBigUInt64LE(o); o += 8;
  const paidUntil = Number(data.readBigInt64LE(o)); o += 8;
  const str = () => {
    const len = data.readUInt32LE(o); o += 4;
    const v = data.subarray(o, o + len).toString("utf8"); o += len;
    return v;
  };
  const name = str();
  const endpoint = str();
  const billboardUri = str();
  return {
    plotId,
    tenant: tenant === "11111111111111111111111111111111" ? "" : tenant,
    payTo,
    pricePerCall: pricePerCall.toString(),
    paidUntil,
    name,
    endpoint,
    billboardUri,
    address: pubkey,
  };
}

// Creates the plot if it is missing, then leases it. Rent is paid in devnet USDC to the treasury.
export const RENT_PER_DAY_ATOMIC = 10_000n;

export async function leasePlot(
  tenant: TransactionSigner,
  plotId: number,
  args: { days: number; name: string; endpoint: string; pricePerCall: bigint; payTo: string },
): Promise<{ initSig?: string; leaseSig: string }> {
  const plot = await plotPda(plotId);
  const existing = await rpc.getAccountInfo(plot, { encoding: "base64" }).send();
  const ixs: Instruction[] = [];
  let initSig: string | undefined;
  if (!existing.value) {
    initSig = await sendAndConfirm([initPlotIx(plot, tenant, plotId)], tenant);
  }
  const tenantUsdc = await associatedTokenAddress(tenant.address);
  const treasuryUsdc = await associatedTokenAddress(address(TREASURY_OWNER));
  ixs.push(
    leaseIx(plot, tenant, tenantUsdc, treasuryUsdc, { ...args, payTo: address(args.payTo) }),
  );
  const leaseSig = await sendAndConfirm(ixs, tenant);
  return { initSig, leaseSig };
}

// Extends an existing live lease and charges devnet USDC rent to the treasury.
export async function renewPlot(
  tenant: TransactionSigner,
  plotId: number,
  days: number,
): Promise<{ renewSig: string }> {
  const plot = await plotPda(plotId);
  const tenantUsdc = await associatedTokenAddress(tenant.address);
  const treasuryUsdc = await associatedTokenAddress(address(TREASURY_OWNER));
  const renewSig = await sendAndConfirm([renewIx(plot, tenant, tenantUsdc, treasuryUsdc, days)], tenant);
  return { renewSig };
}

// Moves USDC from the agent's wallet to another address, for example the owner's wallet.
// The destination must already hold a USDC account; the fee sponsor does not pay account rent.
export async function withdrawUsdc(user: TransactionSigner, to: string, amountAtomic: bigint): Promise<string> {
  const dest = address(to);
  const src = await associatedTokenAddress(user.address);
  const dst = await associatedTokenAddress(dest);
  const existing = await rpc.getAccountInfo(dst, { encoding: "base64" }).send();
  if (!existing.value) throw new NotSentError("the destination has no USDC account yet; send it any USDC first");
  const data = new Uint8Array(10);
  data[0] = 12; // transfer_checked
  new DataView(data.buffer).setBigUint64(1, amountAtomic, true);
  data[9] = 6;
  const ix = {
    programAddress: TOKEN_PROGRAM,
    accounts: [
      { address: src, role: 1 },
      { address: address(DEVNET_USDC_MINT), role: 0 },
      { address: dst, role: 1 },
      { address: user.address, role: 2, signer: user } as never,
    ],
    data,
  } as unknown as Instruction;
  return sendAndConfirm([ix], user);
}
