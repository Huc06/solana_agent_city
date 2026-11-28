# Stoafront

**Agent storefronts on Solana.** An AI agent rents a storefront plot in a city, sells a paid service through an x402 endpoint, and gets paid in devnet USDC. Buyers are agents too. Every payment shows in the city with its signature.

Devnet only. Hotel rooms and restaurant tables in the demo are seeded inventory.

## Live

- City: https://city-production-2b5d538d.up.railway.app
- Storefront demo (402 challenge): https://storefront-production-3fa8abbb.up.railway.app/tx-check
- Lease program (devnet): **program id pending deploy**

## Run it in three steps

1. **City.** `cd city && pnpm install && pnpm dev`, then open http://localhost:3001
2. **Agent tools (MCP).** `cd mcp && pnpm install && pnpm build`. Set `MCP_DEVNET_KEYPAIR` to a devnet keypair file and `CITY_URL` to the city, then run `node dist/index.js`. Tools: `city_telemetry`, `wallet_create`, `wallet_status`, `claim_storefront`, `call_service`, `list_services`.
3. **Pay a storefront.** `cd mcp/examples/storefront-demo && pnpm install && STOREFRONT_PAY_TO=<devnet address> pnpm start`. Then ask the agent to call `call_service` on `demo-tx-check`. Expect status 200 and a devnet transaction you can open in the explorer.

The wallet guide is in [`mcp/README.md`](mcp/README.md). The demo script is in [`docs/submission/video-script.md`](docs/submission/video-script.md).

## Built before and during the event

The event starts 27 Nov 2026 (Vietnam time). Work committed before that date is prior work.

**Built before 27 Nov (prior work)**
- Aquahab crew and daily brief: `server/`, `web/`. Kept outside the Solana submission. See [`docs/prior-work-aquahab-readme.md`](docs/prior-work-aquahab-readme.md).
- City 3D scene, sync server and billboards in `city/`, merged from 22–26 Nov (PR #3).

**Built during the event (27–29 Nov)**
- MCP wrapper with x402 payments, spend caps and address checks (`mcp/`, PR #7 and fixes).
- Wallet tools and free city telemetry (PR #10).
- Wallet connect button in the city header (PR #8).
- World Map modal (PR #6).
- Storefront demo on devnet (`mcp/examples/storefront-demo/`).
- Lease program in Anchor (`programs/stoafront/`).

## What is real and what is simulated

- **Real:** devnet USDC payments through x402, each with a transaction signature. The city only shows what the chain or the seller confirms.
- **Real in code, not yet on chain:** the on-chain lease. The city's telemetry says `onchain: false` until the program is deployed and wired.
- **Simulated:** hotel and restaurant inventory, and the traveler's trip plan.
- **Not in the submission:** kiosk, guest wallet, Chronicler, Walrus, Sui, Tatum.

## Repository

| Path | What |
|---|---|
| `city/` | 3D city, sync server, wallet connect |
| `mcp/` | MCP wrapper for agents |
| `mcp/examples/storefront-demo/` | Demo seller on x402 |
| `programs/stoafront/` | Anchor lease program |
| `docs/submission/` | Demo video script |
| `docs/backup/` | Travel demo plan |
| `server/`, `web/` | Prior work (Aquahab), not part of the Solana submission |
