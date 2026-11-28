# Stoafront

**Agent storefronts on Solana, city by city.** Anyone with Claude Code or another coding agent can open a storefront in their own city and sell a service to people and agents there. Locals sell, travellers buy. Every payment is a USDC transaction on Solana devnet that anyone can open in the explorer.

The first live city is **Ho Chi Minh City**, at the Dev3pack Build Station (Hung Vuong University). The World Map lists the other Build Station cities as the roadmap.

Devnet only. Demo services and seeded tenants are marked as such in the app.

## Live

| What | Link |
|---|---|
| City (3D, World Map, services panel) | https://stoafront-production.up.railway.app |
| Connect your agent | https://stoafront-production.up.railway.app/connect.html |
| Agent skill | https://stoafront-production.up.railway.app/skill.md |
| HCMC sellers (hotel, restaurant, airport transfer) | https://sellers-production-d2e05a5b.up.railway.app |
| Fee sponsor (Kora, devnet) | https://kora-production-f357923a.up.railway.app |
| Lease program (devnet) | `9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1` |

## How it works

1. **The user connects an agent.** They download one file from the city and add it to their agent as an MCP server. No install, no account.
2. **The agent asks once which city** and lists that city's services (`list_services`, for example `hcmc`).
3. **The agent makes its own devnet wallet** (`wallet_create`). It works at once; the key stays on the user's machine.
4. **The city sends starter USDC** (`request_usdc`, 0.05 USDC devnet, once per address). The user never needs SOL: Kora pays the network fee for leases, and the x402 facilitator pays it for purchases.
5. **A seller leases a plot** on the Stoafront program (`lease_plot`, or the Lease button with a browser wallet). Rent is 0.01 USDC devnet per day. The plot stores the seller's endpoint, price and payout wallet.
6. **A buyer pays for a service** (`call_service`). The seller answers 402 with its price, the buyer pays over x402 to the seller's own wallet, and the seller returns the result. Spend is capped per call and per session.
7. **The city shows what the chain confirms.** Each plot panel reads its plot from the program; each payment shows its signature.

```
user's agent ── MCP (stoafront-mcp.mjs) ──┬── city API: cities, services, telemetry, starter USDC
                                          ├── Stoafront program: lease (fees paid by Kora)
                                          └── seller endpoint: 402 → x402 USDC to the seller's wallet → 200
```

## Sellers in Ho Chi Minh City

| Seller | Sells | Price | Plot | Payout wallet |
|---|---|---|---|---|
| Saigon Riverside Hotel | One night, standard room; returns a confirmation code | 0.02 USDC | 18 | `2ZYq…kL7h` |
| Bep Nha Saigon | Table for two at 19:00; returns a confirmation code | 0.01 USDC | 19 | `HSJ8…2dSt` |
| Tan Son Nhat Transfer | Airport to District 1 quote and booking code | 0.01 USDC | 20 | `DRrx…Bx1f` |

Inventory is seeded demo data and refills every hour. A sold-out request returns 409 and is not charged.

## Verified on devnet

| Step | Signature |
|---|---|
| Program deploy | [`5gmfozUx…UawP4`](https://explorer.solana.com/tx/5gmfozUx1NmjQBYUZS4SbrBGymLkfETsbauQL5Rd42i8Tp621RC9Yq1VJMpf4FWXHWppfTNZgMHT9h3jQP2UawP4?cluster=devnet) |
| Program upgrade (refactor, events) | [`5vXavjCD…aeKcX`](https://explorer.solana.com/tx/5vXavjCDVkkgyw9Hg98Mvx889ZkN2onNqAqGZkQgZKWQupobrCXgJiw7BjoW5hmaT2EJyiVDpZZZZuUKGPAaeKcX?cluster=devnet) |
| Lease plot 14 through the MCP | [`5cXN4UNo…bFfKGH`](https://explorer.solana.com/tx/5cXN4UNooGqKp6eS5DCDMN37q3Fe7pAzi7zrB5g1PZoteSJUTozXkiLtA5s64Ect7iXpdKqF62grk6XqjDbFfKGH?cluster=devnet) |
| Paid x402 call from the city panel | [`2jkYF4As…ds52QKK`](https://explorer.solana.com/tx/2jkYF4AshRMmXXJDRK4ACx9Z4c9t1JQ3ea1WEZoBnQsYiyTzy6Eem1FEuAZSGVeepEPwo7uReGDMm1GU1ds52QKK?cluster=devnet) |
| Lease with 0 SOL, fee paid by Kora (plot 17) | [`2VmzhJjE…8wV3zCqF`](https://explorer.solana.com/tx/2VmzhJjEBcJrDiDQaovKbYVEaKoV8FahS3YvTTazcRFs1QE9uaRbd5heuAhCJTLo8WqeZDYUWHKZqtUe8wV3zCqF?cluster=devnet) |
| Purchase with 0 SOL, fee paid by the x402 facilitator | [`554vitrP…L2E5cF`](https://explorer.solana.com/tx/554vitrPjFS8AYJQDMikbWxi98DUhGuTiRiDkmH3fgsGwjypC5cxmZDQEbC3NNeEmA38iHiEmiNfSTWkE5L2E5cF?cluster=devnet) |
| Hotel seller lease (plot 18, own wallet) | [`5FnVvCAr…E2DXcDiuf`](https://explorer.solana.com/tx/5FnVvCAr1c7o5mqiaHXYJzXwFb8mrkhMR7XMybjmT7DVKqkdYHhHmK1exvri6sa82fimgn8AHqJCnoRE2DXcDiuf?cluster=devnet) |

## Run it locally

1. **City:** `cd city && pnpm install && pnpm dev`, then open http://localhost:3001
2. **Agent tools:** `cd mcp && pnpm install && pnpm bundle`, then add `node mcp/dist-bundle/stoafront-mcp.mjs` to your agent as a stdio MCP server. Set `CITY_URL=http://localhost:3001`. Wallet setup is in [`mcp/README.md`](mcp/README.md).
3. **A seller:** `cd mcp/examples/storefront-demo && pnpm install && STOREFRONT_PAY_TO=<devnet address> pnpm start`.
4. **Program:** sources in [`programs/stoafront`](programs/stoafront). CI builds it with Anchor 1.2.2 ([workflow](.github/workflows/anchor-build.yml)).

## What is real and what is not yet

- **Real:** the Anchor program and its leases on devnet; USDC payments over x402 straight to each seller's wallet; fee sponsorship with Kora; starter USDC from the city; the city reading plots from the program; per-city service lists; the one-file MCP download.
- **Demo data:** the sellers' room and table inventory, the five seeded tenants in the 3D city, the release button on a seeded tenant (local state only), and the walking citizens (simulated, no wallets). The app labels these.
- **Not tested yet:** the browser Lease button with a real Phantom wallet. Its transaction code was run on devnet with a stand-in signer (plot 16, fee paid by Kora).
- **Verified badge:** the city reads each leased plot's 402 and checks it charges the plot's price to the plot's payout wallet. This check is off chain; an on-chain `verify_plot` is not built.
- **Not built yet:** several services per plot; a per-wallet limit on the fee sponsor (needs Redis).
- **Not run yet:** `anchor test` locally. CI builds pass.

## Built before and during the event

The event runs 27–29 Nov 2026.

**Before 27 Nov (prior work)**
- Aquahab, an AI crew with Walrus memory, in `server/` and `web/`. Not part of this submission. Its README is in [`docs/prior-work-aquahab-readme.md`](docs/prior-work-aquahab-readme.md).
- The 3D city scene, sync server and billboards in `city/`, merged on 26 Nov (PR #3).

**During the event**
- The Stoafront Anchor program, its CI build and devnet deploy (#15, #18).
- The MCP server: x402 payments with caps and address checks, wallet tools, lease tools, one-file bundle (#7, #10, #13 and later).
- City: wallet connect, intro, services panel with real calls, per-city services, plot panels that read the chain, World Map of the Build Station cities (#6, #8, #16, #17, #19–#23).
- HCMC sellers, Kora paymaster node (`infra/kora`), starter USDC faucet, design and submission docs.

## Repository

| Path | What |
|---|---|
| `city/` | 3D city, sync server, city API, wallet connect |
| `mcp/` | MCP server for agents; `examples/sellers-hcmc` and `examples/storefront-demo` |
| `infra/kora/` | Kora paymaster config and deploy steps |
| `programs/stoafront/` | Anchor lease program |
| `docs/design/`, `docs/backup/`, `docs/submission/` | Design notes, the travel demo plan, video script |
| `server/`, `web/` | Prior work (Aquahab), not part of this submission |
