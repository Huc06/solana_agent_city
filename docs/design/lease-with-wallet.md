# Lease with wallet (design)

Status: built (#25, #28): `city/src/client/hud/LeaseWithWallet.tsx` and `city/src/client/wallet/stoafrontInstructions.ts`. The transaction ran on devnet with a stand-in signer (plot 16, fee paid by Kora). It has not been tried with a real Phantom wallet yet.

## Flow

1. User opens a vacant plot in the city and clicks **Lease**.
2. The panel shows the plan before any signature: plot id, name, endpoint, price per call, days, rent in USDC devnet (0.01 per day), and the treasury owner.
3. The user connects a wallet (the header button or the intro). If none is connected, the button says **Connect wallet to lease**.
4. The wallet signs one transaction: `init_plot` (only if the plot account is missing), then `lease`. The app never holds the key.
5. The panel waits for `finalized`, then shows the signature with an explorer link and reads the plot back from the chain.

## Rules

- Devnet only. The wallet must report `solana:devnet`; otherwise refuse.
- Rent is fixed by the program (10000 base units per day). The panel shows the same number the program enforces.
- Fees are sponsored by Kora once live. Until then, the user needs a little SOL.
- Nothing is stored in the browser. The lease is the on-chain state.

## Failure messages

- Plot occupied: "This plot is leased until <date>."
- Not enough USDC: "You need <amount> USDC devnet to lease for <days> days."
- Wallet rejected: "Signature cancelled. Nothing was sent."
- Network refused before sending: "Not sent. Try again."
- Sent but failed: show the signature and the program error.

## Open

- Whether the panel uses the wallet-standard signer directly or a server route. Direct is preferred: the server must not sign for users.
- The `init_plot` step is permissionless in the demo. Production needs a restricted creator.
