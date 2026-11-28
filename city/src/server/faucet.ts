import {
  address,
  appendTransactionMessageInstruction,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getAddressEncoder,
  getBase64EncodedWireTransaction,
  getProgramDerivedAddress,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
} from "@solana/kit";

// Starter USDC for new devnet wallets, so a user does not have to find a faucet.
// Once per address per server run, and a daily cap for the whole server.
const RPC_URL = process.env.SOLANA_DEVNET_RPC ?? "https://api.devnet.solana.com";
const MINT = address("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
const TOKEN = address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA_PROGRAM = address("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const SYSTEM = address("11111111111111111111111111111111");
export const STARTER_AMOUNT = 50_000n; // 0.05 USDC
const DAILY_CAP = 2_000_000n; // 2 USDC per day for the whole server

const rpc = createSolanaRpc(RPC_URL);
const enc = getAddressEncoder();
const served = new Set<string>();
const perIp = new Map<string, number>(); // requests per client IP in the current day
const PER_IP_PER_DAY = 3;
let day = { start: Date.now(), spent: 0n };

// The faucet has its own small wallet (FAUCET_KEYPAIR), separate from the buyer wallet, so a
// drained faucet cannot touch other funds. Parsed once.
let faucetSigner: ReturnType<typeof createKeyPairSignerFromBytes> | null = null;
function signer() {
  const raw = process.env.FAUCET_KEYPAIR;
  if (!raw) throw new FaucetError("not_configured");
  faucetSigner ??= createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(raw) as number[]));
  return faucetSigner;
}

// The faucet wallet address, so other modules can tell starter USDC apart from sales.
export async function faucetAddress(): Promise<string | null> {
  if (!process.env.FAUCET_KEYPAIR) return null;
  return (await signer()).address;
}

export class FaucetError extends Error {
  constructor(public readonly code: "not_configured" | "already_served" | "ip_limit" | "daily_limit" | "send_failed") {
    super(code);
  }
}

async function ata(owner: Address): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: ATA_PROGRAM,
    seeds: [enc.encode(owner), enc.encode(TOKEN), enc.encode(MINT)],
  });
  return pda;
}

export async function sendStarterUsdc(to: string, ip: string): Promise<{ signature: string; amountAtomic: string }> {
  const payer = await signer();
  const recipient = address(to);
  if (Date.now() - day.start > 86_400_000) {
    day = { start: Date.now(), spent: 0n };
    perIp.clear();
  }
  if (served.has(recipient)) throw new FaucetError("already_served");
  if ((perIp.get(ip) ?? 0) >= PER_IP_PER_DAY) throw new FaucetError("ip_limit");
  if (day.spent + STARTER_AMOUNT > DAILY_CAP) throw new FaucetError("daily_limit");

  served.add(recipient);
  perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
  day.spent += STARTER_AMOUNT;
  try {
    const src = await ata(payer.address);
    const dst = await ata(recipient);
    // Idempotent ATA creation (instruction 1), then transfer_checked (12) with 6 decimals.
    const createAta = {
      programAddress: ATA_PROGRAM,
      accounts: [
        { address: payer.address, role: 3, signer: payer },
        { address: dst, role: 1 },
        { address: recipient, role: 0 },
        { address: MINT, role: 0 },
        { address: SYSTEM, role: 0 },
        { address: TOKEN, role: 0 },
      ],
      data: new Uint8Array([1]),
    };
    const data = new Uint8Array(10);
    data[0] = 12;
    new DataView(data.buffer).setBigUint64(1, STARTER_AMOUNT, true);
    data[9] = 6;
    const transfer = {
      programAddress: TOKEN,
      accounts: [
        { address: src, role: 1 },
        { address: MINT, role: 0 },
        { address: dst, role: 1 },
        { address: payer.address, role: 2, signer: payer },
      ],
      data,
    };
    const { value: blockhash } = await rpc.getLatestBlockhash().send();
    let msg: any = pipe(createTransactionMessage({ version: 0 }), (m: any) => setTransactionMessageFeePayerSigner(payer, m));
    msg = setTransactionMessageLifetimeUsingBlockhash(blockhash, msg);
    msg = appendTransactionMessageInstruction(createAta as never, msg);
    msg = appendTransactionMessageInstruction(transfer as never, msg);
    const signed = await signTransactionMessageWithSigners(msg);
    await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" }).send();
    return { signature: getSignatureFromTransaction(signed), amountAtomic: STARTER_AMOUNT.toString() };
  } catch (e) {
    // Nothing was sent: let the address try again and give the budget back. Details stay in the log.
    served.delete(recipient);
    perIp.set(ip, Math.max(0, (perIp.get(ip) ?? 1) - 1));
    day.spent -= STARTER_AMOUNT;
    console.error("[faucet] send failed:", (e as Error).message);
    throw new FaucetError("send_failed");
  }
}
