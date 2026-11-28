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
let day = { start: Date.now(), spent: 0n };

async function ata(owner: Address): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: ATA_PROGRAM,
    seeds: [enc.encode(owner), enc.encode(TOKEN), enc.encode(MINT)],
  });
  return pda;
}

export async function sendStarterUsdc(to: string): Promise<{ signature: string; amountAtomic: string }> {
  const raw = process.env.SOLANA_BUYER_KEYPAIR;
  if (!raw) throw new Error("faucet is not configured on this server");
  const recipient = address(to);
  if (served.has(recipient)) throw new Error("this address already received starter USDC");
  if (Date.now() - day.start > 86_400_000) day = { start: Date.now(), spent: 0n };
  if (day.spent + STARTER_AMOUNT > DAILY_CAP) throw new Error("the faucet's daily limit is reached; try tomorrow");

  served.add(recipient);
  day.spent += STARTER_AMOUNT;
  try {
    const payer = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(raw) as number[]));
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
    // Nothing was sent: let the address try again and give the budget back.
    served.delete(recipient);
    day.spent -= STARTER_AMOUNT;
    throw e;
  }
}
