import * as anchor from "@coral-xyz/anchor";
import { assert } from "chai";
import {
  createAccount,
  createMint,
  getAccount,
  mintTo,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";

describe("stoafront", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  // The local validator has no usable balance for the fixed devnet USDC mint. The test builds the
  // program with `local-test` and creates a mint-compatible local Token Program account instead.
  const program = anchor.workspace.Stoafront as any;
  const tenant = (provider.wallet as any).payer as Keypair;
  const other = Keypair.generate();
  const treasuryOwner = Keypair.generate();
  const plotId = 42;
  const [plot] = PublicKey.findProgramAddressSync(
    [Buffer.from("plot"), new anchor.BN(plotId).toArrayLike(Buffer, "le", 4)],
    program.programId,
  );

  let mint: PublicKey;
  let tenantUsdc: PublicKey;
  let treasuryUsdc: PublicKey;

  async function chainTime(): Promise<number> {
    const slot = await provider.connection.getSlot("confirmed");
    return (await provider.connection.getBlockTime(slot)) ?? Math.floor(Date.now() / 1000);
  }

  async function expectFailure(operation: Promise<unknown>, expected: RegExp): Promise<void> {
    try {
      await operation;
      assert.fail("Expected transaction to fail");
    } catch (error) {
      assert.match(String(error), expected);
    }
  }

  before(async () => {
    const otherAirdrop = await provider.connection.requestAirdrop(other.publicKey, 1_000_000_000);
    await provider.connection.confirmTransaction(otherAirdrop, "confirmed");

    mint = await createMint(
      provider.connection,
      tenant,
      tenant.publicKey,
      null,
      6,
      undefined,
      undefined,
      TOKEN_PROGRAM_ID,
    );
    tenantUsdc = await createAccount(
      provider.connection,
      tenant,
      mint,
      tenant.publicKey,
      undefined,
      undefined,
      TOKEN_PROGRAM_ID,
    );
    treasuryUsdc = await createAccount(
      provider.connection,
      tenant,
      mint,
      treasuryOwner.publicKey,
      undefined,
      undefined,
      TOKEN_PROGRAM_ID,
    );
    await mintTo(
      provider.connection,
      tenant,
      mint,
      tenantUsdc,
      tenant,
      100_000,
      [],
      undefined,
      TOKEN_PROGRAM_ID,
    );
  });

  it("initializes a vacant plot", async () => {
    await program.methods
      .initPlot(plotId)
      .accounts({
        plot,
        payer: tenant.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([tenant])
      .rpc();

    const account = await program.account.plot.fetch(plot);
    assert.equal(account.plotId, plotId);
    assert.isTrue(account.tenant.equals(PublicKey.default));
    assert.equal(account.paidUntil.toNumber(), 0);
  });

  it("leases the plot and records the tenant and paid-until timestamp", async () => {
    const before = await chainTime();
    await program.methods
      .lease(1, "Test shop", "https://example.test/x402", new anchor.BN(25_000), treasuryOwner.publicKey)
      .accounts({
        plot,
        tenant: tenant.publicKey,
        tenantUsdc,
        treasuryUsdc,
        usdcMint: mint,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([tenant])
      .rpc();

    const after = await chainTime();
    const account = await program.account.plot.fetch(plot);
    assert.isTrue(account.tenant.equals(tenant.publicKey));
    assert.isAtLeast(account.paidUntil.toNumber(), before + 86_400);
    assert.isAtMost(account.paidUntil.toNumber(), after + 86_400);
    assert.equal((await getAccount(provider.connection, treasuryUsdc)).amount, 10_000n);
  });

  it("allows the tenant to update", async () => {
    await program.methods
      .update("https://example.test/v2", new anchor.BN(30_000), "ipfs://billboard")
      .accounts({ plot, tenant: tenant.publicKey })
      .signers([tenant])
      .rpc();

    const account = await program.account.plot.fetch(plot);
    assert.equal(account.endpoint, "https://example.test/v2");
    assert.equal(account.pricePerCall.toNumber(), 30_000);
    assert.equal(account.billboardUri, "ipfs://billboard");
  });

  it("rejects an update from another signer", async () => {
    await expectFailure(
      program.methods
        .update("https://attacker.test", new anchor.BN(1), "")
        .accounts({ plot, tenant: other.publicKey })
        .signers([other])
        .rpc(),
      /NotTenant|Only the current tenant/,
    );
  });

  it("rejects vacating before expiry by another signer", async () => {
    await expectFailure(
      program.methods
        .vacate()
        .accounts({ plot, authority: other.publicKey })
        .signers([other])
        .rpc(),
      /NotExpired|Only the tenant may vacate/,
    );
  });

  it("allows the tenant to vacate", async () => {
    await program.methods
      .vacate()
      .accounts({ plot, authority: tenant.publicKey })
      .signers([tenant])
      .rpc();

    const account = await program.account.plot.fetch(plot);
    assert.isTrue(account.tenant.equals(PublicKey.default));
    assert.equal(account.paidUntil.toNumber(), 0);
  });

  it("allows a lease after vacating", async () => {
    await program.methods
      .lease(2, "Reopened", "https://example.test/reopened", new anchor.BN(50_000), tenant.publicKey)
      .accounts({
        plot,
        tenant: tenant.publicKey,
        tenantUsdc,
        treasuryUsdc,
        usdcMint: mint,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([tenant])
      .rpc();

    const account = await program.account.plot.fetch(plot);
    assert.isTrue(account.tenant.equals(tenant.publicKey));
    assert.equal(account.name, "Reopened");
  });
});
