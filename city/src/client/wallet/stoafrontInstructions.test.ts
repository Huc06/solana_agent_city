import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { address } from "@solana/kit";
import { encodeInitPlotData as encodeMcpInitPlotData, encodeLeaseData as encodeMcpLeaseData } from "../../../../mcp/src/chain.ts";
import {
  DEVNET_USDC_MINT,
  TOKEN_PROGRAM,
  TREASURY_OWNER,
  associatedTokenAddress,
  createLeaseInstructions,
  encodeInitPlotData,
  encodeLeaseData,
  plotPda,
} from "./stoafrontInstructions";

// The browser module uses Web Crypto. Node provides the same standard API for this test.
if (!globalThis.crypto) Object.defineProperty(globalThis, "crypto", { value: webcrypto });

const PROGRAM_ID = "9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1";
const TENANT = address("11111111111111111111111111111111");
const PAY_TO = address("CpedPVCVFSvkhzGiCKe8QkCuQrHai4L5zjaANNHuDRLk");

async function run() {
  const args = {
    days: 7,
    name: "Kora",
    endpoint: "https://example.test/lease",
    pricePerCall: 42_000n,
    payTo: PAY_TO,
  };

  assert.deepEqual(await encodeInitPlotData(42), encodeMcpInitPlotData(42));
  assert.deepEqual(await encodeLeaseData(args), encodeMcpLeaseData(args));

  const plot = await plotPda(42);
  const tenantUsdc = await associatedTokenAddress(TENANT);
  const treasuryUsdc = await associatedTokenAddress(TREASURY_OWNER);
  const instructions = await createLeaseInstructions(42, TENANT, args, true);
  const initInstruction = instructions[0];
  const leaseInstruction = instructions[1];
  assert.ok(initInstruction);
  assert.ok(leaseInstruction);
  assert.equal(initInstruction.programAddress, PROGRAM_ID);
  assert.ok(initInstruction.accounts);
  assert.ok(leaseInstruction.accounts);
  assert.deepEqual(initInstruction.accounts.map((account) => [account.address, account.role]), [
    [plot, 1], [TENANT, 3], ["11111111111111111111111111111111", 0],
  ]);
  assert.deepEqual(leaseInstruction.accounts.map((account) => [account.address, account.role]), [
    [plot, 1], [TENANT, 3], [tenantUsdc, 1], [treasuryUsdc, 1],
    [DEVNET_USDC_MINT, 0], [TOKEN_PROGRAM, 0],
  ]);

  console.log("Stoafront browser instruction encoding matches executable mcp/src/chain.ts output.");
}

void run();
