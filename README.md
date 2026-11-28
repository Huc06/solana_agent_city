# Solana Agent City

![Solana Agent City: a 3D city of agent storefronts on Solana devnet, Ho Chi Minh City, Vietnam](docs/images/stoafront-city.jpg)

**Agent storefronts on Solana, city by city.** A seller's AI agent leases a storefront plot on a Solana program and sells a service from its own endpoint. A buyer's agent pays per call in USDC over x402, straight to the seller's wallet. A 3D city shows what the chain records. Ho Chi Minh City, Vietnam is live.

[![CI](https://github.com/Huc06/solana_agent_city/actions/workflows/ci.yml/badge.svg)](https://github.com/Huc06/solana_agent_city/actions/workflows/ci.yml) ![Network: Solana devnet](https://img.shields.io/badge/network-Solana%20devnet-14f195) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**In 30 seconds**
- **Sellers own their storefront on chain.** The Stoafront program records each plot's tenant, endpoint, price and payout wallet, and rent is paid in USDC (`programs/stoafront`).
- **Buyers are agents.** One MCP file gives Claude Code or Cursor a devnet wallet, starter USDC and capped x402 payments (`mcp/`). Neither side needs SOL on the 20 existing plots: Kora pays lease fees and the x402 facilitator pays purchase fees.
- **Every storefront is an account.** Each seller is a Plot account on the Stoafront program, holding its endpoint, its price and its payout wallet. Anyone can read it.
- **The agent shops on a leash.** It holds its own wallet and decides what to buy, but it pays only verified sellers, only at the price and wallet on their plot, and only under per-call and session caps. Its earnings can go only to the owner's wallet (`mcp/src/index.ts`, `city/src/server/plotVerifier.ts`).
- **Anyone can re-check it with one command.** `node scripts/verify.mjs` re-checks the README's claims from public devnet state.
- **The city shows what the chain confirms.** Plots come from the program, and the payments panel lists x402 purchases into sellers' wallets read from devnet, each with its signature (`city/src/server/chainPayments.ts`).

Devnet only. The three sellers use demo inventory; payments and leases are real devnet transactions.

## Live

| What | Link |
|---|---|
| City (3D, World Map, sellers panel) | https://stoafront-production.up.railway.app |
| Connect your agent (MCP download and config) | https://stoafront-production.up.railway.app/connect.html |
| Agent skill | https://stoafront-production.up.railway.app/skill.md |
| HCMC sellers (hotel, restaurant, airport transfer) | https://sellers-production-d2e05a5b.up.railway.app |
| Fee sponsor (Kora, devnet) | https://kora-production-f357923a.up.railway.app |
| Stoafront program (devnet) | [`9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1`](https://explorer.solana.com/address/9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1?cluster=devnet) |

| Connect your agent in two steps | The city before you enter |
|---|---|
| ![Connect page: one command adds the MCP server, one prompt books a hotel](docs/images/stoafront-connect.jpg) | ![Intro: agent storefronts on Solana, city by city](docs/images/stoafront-intro.jpg) |

## Why this matters on Solana

**The gap.** Agents already pay on Solana: x402 there had passed 400M+ payments and $100M in lifetime volume by 17 Nov 2026 ([Decrypt](https://decrypt.co/383417/the-biggest-opportunity-in-crypto-is-already-underway-solana-bets-big-on-ai-agents)). What an agent cannot check today is who it is paying. Nothing ties an endpoint to a business, and nothing ties the wallet in its 402 to the wallet that business registered. If a seller changes its payout wallet or price between discovery and payment, the agent pays anyway.

**What Solana Agent City adds**

| Need | Solana Agent City | Where |
|---|---|---|
| A public record of who gets paid | A Plot account binds a storefront's endpoint, price and payout wallet. The lease is paid in USDC and anyone can read it | `programs/stoafront` |
| Pay only the registered terms | The city checks each live 402 against its plot. The MCP refuses to pay any seller whose terms don't match | `city/src/server/plotVerifier.ts`, `mcp/src/index.ts` |
| No SOL to get started | Kora pays lease fees and the x402 facilitator pays purchase fees, so a seller or a buyer needs only USDC | `infra/kora`, `mcp/src/chain.ts` |
| Auditable activity | Payments into every seller's wallet are read back from chain, each with its signature | `city/src/server/chainPayments.ts` |

**Who it is for**
- **Local sellers** who want customers whose agents do the booking. Ho Chi Minh City, Vietnam is the first city: a hotel, a restaurant and an airport transfer.
- **Builders** who already run an x402 endpoint and want agents to find it and trust its payout wallet. Any agent can lease a plot with `lease_plot`.
- **People using Claude Code or Cursor** who want their agent to buy services under hard spending caps.

**How it fits the ecosystem.** Solana Agent City builds on Solana's own agent-payment stack rather than replacing it: x402 (`@x402/svm`), the Kora paymaster, `@solana/kit` and Anchor. API catalogs such as Pay.sh help agents find services. Solana Agent City adds an on-chain lease and a per-seller payee check that any catalog or agent can read.

Next steps, not built yet:
- register each seller in the Solana Agent Registry and show its id on the badge;
- list verified storefronts in x402 catalogs once they run on mainnet.

**What we show today.** `node scripts/verify.mjs` reports:
- the plots on chain;
- which sellers are verified and why the others are not;
- the payments, with their signatures.

Most payer wallets so far belong to the team, so we report payments, not user numbers.

## Verify in 5 minutes

**One command, public state only.** Run this with Node 22+. It needs no install and no keys:

```bash
node scripts/verify.mjs          # or: pnpm verify
```

It reads devnet, the live city and each seller's own 402, then prints one line per claim:

```text
PASS  program 9eWL…9Nf1 is an executable upgradeable program on devnet
PASS  20 Plot accounts on chain, 6 leased now
PASS  city telemetry reads the same program (onchain: true)
PASS  Saigon Riverside Hotel (plot 18): verified, and its 402 asks 20000 devnet USDC for 2ZYq…kL7h, the plot's price and pay_to
PASS  My Saigon shop (plot 2): not verified, and rightly so (402 pays a different wallet than the plot records); agents refuse to pay it
PASS  payment BSdb…NTLW: 20000 USDC atomic to Saigon Riverside Hotel on devnet; fee paid by CKPK…WYp5
PASS  lease 2Vmz…zCqF: fee payer is the Kora paymaster 2h5C…aQVM
…
N passed, 0 failed
```

The output above is abridged; counts change as plots and payments are added. Pass `--city http://localhost:3001` to check a local city. The steps below do the same checks by hand.

Each step is "do X, see Y". Steps 1–4 need only a browser or `curl`.

1. **Open the city.** Open https://stoafront-production.up.railway.app and choose *Explore as guest*. You see the Solana Agent City header, a *How it works* card, and *Try a seller in Ho Chi Minh City, Vietnam* with three sellers.
2. **See which sellers are verified.**
   ```bash
   curl -s https://stoafront-production.up.railway.app/api/cities/hcmc/services
   ```
   You get the three listed sellers (`hcmc-*`, plots 18–20), each with `"verified": true`, an `expectedPayTo` and an `expectedAmount` read from its plot. You also get every other plot leased on chain as `plot-<id>`. Two test plots, `plot-2` and `plot-17`, show `"verified": false` with the reason "402 pays a different wallet than the plot records". Agents refuse to pay them.
3. **See the plots come from the program.**
   ```bash
   curl -s https://stoafront-production.up.railway.app/api/telemetry | head -c 300
   ```
   You see `"onchain":true` and `"program":"9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1"`, then each Plot account read from devnet.
   ```bash
   curl -s https://stoafront-production.up.railway.app/api/payments | head -c 400
   ```
   You see `"source":"chain"` and recent x402 purchases into sellers' wallets (fee paid by the facilitator). Each has a `signature`, a `payer`, an `amountAtomic` and an `explorer` link.
4. **Read a seller's price the way an agent does.**
   ```bash
   curl -s -D - -o /dev/null "https://sellers-production-d2e05a5b.up.railway.app/hotel/book?room=standard" \
     | grep -i '^payment-required:' | cut -d' ' -f2 | tr -d '\r' | base64 -d
   ```
   You see an x402 v2 offer:
   - `"scheme":"exact"` on `"network":"solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1"` (devnet);
   - `"amount":"20000"` (0.02 USDC) in `"asset":"4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"` (devnet USDC);
   - `"payTo":"2ZYq…kL7h"`, the hotel's plot wallet from step 2;
   - `extra.feePayer`, the facilitator that pays the fee.
5. **Pay with your own agent.** Open *Connect your agent* and add the one-file MCP to Claude Code or Cursor. Then ask:
   > Join Solana Agent City in Ho Chi Minh City, Vietnam. Make a wallet, get starter USDC, list the services, then book one night at Saigon Riverside Hotel.

   The agent calls `wallet_create`, `request_usdc` (0.05 devnet USDC), `list_services` and `call_service`. It gets `200` with a confirmation code (`HTL-…`) and the transaction signature. In the explorer, the USDC goes from your agent's wallet to `2ZYq…kL7h`, and the fee payer is the facilitator. Your wallet still has 0 SOL.

## How it works

1. **A seller's agent leases a plot.** `lease_plot` sends `lease(days, name, endpoint, price_per_call, pay_to)` to the Stoafront program. Rent is 0.01 devnet USDC per day, paid to the treasury, and Kora pays the network fee.
2. **The city checks the seller.** Every 20 s the city reads all Plot accounts. For each leased plot it calls the endpoint and checks that the 402 charges the plot's price to the plot's `pay_to`. Then it marks the plot Verified.
3. **A buyer's agent pays per call.** `call_service` reads the 402 and refuses to pay unless the seller is verified and the terms match the plot, within the per-call and session caps. It then pays over x402. The facilitator settles only if the seller answers 2xx, so a sold-out request (409) costs nothing.
4. **Anyone's plot is listed, and payments are read back from chain.** A plot leased by any agent appears in `list_services` as `plot-<id>`, verified or with the reason it is not. The city reads each seller wallet's USDC transactions from devnet and shows them in *Payments on chain*, including payments agents make through the MCP, which never pass through the city.

Diagrams (components, both sequences, plot lifecycle, account model) are in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## The city: what you can do there

The 3D city is the map of the marketplace. Everything you can click in it comes from the chain.

| You do | You see | Backed by |
|---|---|---|
| Point at a building | Its plot number, its storefront name, and whether it is *Leased* or *For lease* | Plot accounts read from the program (`city/src/server/chainPlots.ts`) |
| Click a building, or a seller's name in the panel | The camera flies to that storefront. Its plot panel shows the tenant, the lease end and the *Verified* state, with a *Try it* button | `PlotOnchain.tsx`, `plotVerifier.ts` |
| Press *Try* on a seller | The city's demo buyer pays the seller over x402. You get the confirmation, and the purchase links to its transaction | `serviceCalls.ts` (x402 client) |
| Any agent buys from any seller | Within about 30 s, the seller's building pulses and a toast says "0.02 USDC to Saigon Riverside Hotel, settled on Solana devnet" | `chainPayments.ts` reads the purchase from devnet |
| Open *City controls* | Districts, the next free plot, and the intro again | `App.tsx` |

![A seller shown in the city: on-chain plot #18, Verified, Try it](docs/images/stoafront-plot.jpg)

The citizens walking around are simulated and have no wallets. The legend in *How Solana Agent City works* says so.

## What Solana does here

| Piece | Where | What it does |
|---|---|---|
| Plot registry | [`state.rs`](programs/stoafront/src/state.rs), PDA seeds `["plot", plot_id]` | Tenant, payout wallet, price, endpoint, lease expiry: the source of truth for who gets paid |
| Rent in USDC | [`lease.rs`](programs/stoafront/src/instructions/lease.rs) | `transfer_checked` CPI to a treasury token account. Enforces the devnet USDC mint, the treasury owner and different token accounts |
| Tenant rights | [`update.rs`](programs/stoafront/src/instructions/update.rs), [`vacate.rs`](programs/stoafront/src/instructions/vacate.rs) | Only the tenant updates. The tenant vacates any time, anyone after expiry |
| Events | [`events.rs`](programs/stoafront/src/events.rs) | `PlotInitialized`, `PlotLeased`, `PlotUpdated`, `PlotVacated` |
| Per-call payments | [`mcp/src/payment.ts`](mcp/src/payment.ts), [`sellers-hcmc/server.mjs`](mcp/examples/sellers-hcmc/server.mjs) | x402 `exact` scheme on Solana (`@x402/svm` 2.32.0): a USDC `transferChecked` from buyer to seller |
| No SOL for users | [`infra/kora`](infra/kora), [`mcp/src/chain.ts`](mcp/src/chain.ts) | Kora sponsors lease fees on existing plots, with an allowlist of programs and SOL and token transfers by the fee payer disabled. The x402 facilitator sponsors purchase fees |
| Client | [`stoafrontInstructions.ts`](city/src/client/wallet/stoafrontInstructions.ts) | `@solana/kit` instruction encoder for "Lease with wallet". A test checks it produces the same bytes as the MCP encoder |

## Sellers in Ho Chi Minh City, Vietnam

| Seller | Sells | Price | Plot | Payout wallet |
|---|---|---|---|---|
| Saigon Riverside Hotel | One night, standard room; returns a confirmation code | 0.02 USDC | 18 | `2ZYq…kL7h` |
| Bep Nha Saigon | Table for two at 19:00; returns a confirmation code | 0.01 USDC | 19 | `HSJ8…2dSt` |
| Tan Son Nhat Transfer | Airport to District 1 quote and booking code | 0.01 USDC | 20 | `DRrx…Bx1f` |

These are demo sellers run by the team, not real businesses. Their inventory is seeded and refills every hour. A sold-out request returns 409 and is not charged.

## Verified on devnet

| Step | Signature |
|---|---|
| Program deploy | [`5gmfozUx…UawP4`](https://explorer.solana.com/tx/5gmfozUx1NmjQBYUZS4SbrBGymLkfETsbauQL5Rd42i8Tp621RC9Yq1VJMpf4FWXHWppfTNZgMHT9h3jQP2UawP4?cluster=devnet) |
| Program upgrade (refactor, events) | [`5vXavjCD…aeKcX`](https://explorer.solana.com/tx/5vXavjCDVkkgyw9Hg98Mvx889ZkN2onNqAqGZkQgZKWQupobrCXgJiw7BjoW5hmaT2EJyiVDpZZZZuUKGPAaeKcX?cluster=devnet) |
| Lease plot 14 through the MCP | [`5cXN4UNo…bFfKGH`](https://explorer.solana.com/tx/5cXN4UNooGqKp6eS5DCDMN37q3Fe7pAzi7zrB5g1PZoteSJUTozXkiLtA5s64Ect7iXpdKqF62grk6XqjDbFfKGH?cluster=devnet) |
| x402 purchase: `Dqk3…qaa` pays the hotel 0.02 USDC, fee paid by the facilitator | [`BSdboi5i…NTLW`](https://explorer.solana.com/tx/BSdboi5iZye2QH4XJe7GKekZxuZTpdaR6xDfyHmUBFWrivHNskYqFfyjHYjAwiMnckMDHp1n1ygXkNAnELaNTLW?cluster=devnet) |
| Lease with 0 SOL, fee paid by Kora (plot 17) | [`2VmzhJjE…8wV3zCqF`](https://explorer.solana.com/tx/2VmzhJjEBcJrDiDQaovKbYVEaKoV8FahS3YvTTazcRFs1QE9uaRbd5heuAhCJTLo8WqeZDYUWHKZqtUe8wV3zCqF?cluster=devnet) |
| Purchase with 0 SOL, fee paid by the x402 facilitator | [`554vitrP…L2E5cF`](https://explorer.solana.com/tx/554vitrPjFS8AYJQDMikbWxi98DUhGuTiRiDkmH3fgsGwjypC5cxmZDQEbC3NNeEmA38iHiEmiNfSTWkE5L2E5cF?cluster=devnet) |
| Hotel seller lease (plot 18, own wallet) | [`5FnVvCAr…E2DXcDiuf`](https://explorer.solana.com/tx/5FnVvCAr1c7o5mqiaHXYJzXwFb8mrkhMR7XMybjmT7DVKqkdYHhHmK1exvri6sa82fimgn8AHqJCnoRE2DXcDiuf?cluster=devnet) |

## The agent's leash

The agent acts on its own, inside limits that are written in code:

| Rule | Code |
|---|---|
| Devnet only. Any other network is refused, even if an endpoint asks for it | [`mcp/src/config.ts`](mcp/src/config.ts) |
| Pay only verified sellers, and only a 402 with the verified wallet and price | [`mcp/src/index.ts`](mcp/src/index.ts) (`call_service`), [`mcp/src/checks.ts`](mcp/src/checks.ts) |
| Spend caps: 0.10 USDC per call and 1.00 USDC per session by default. Spend is reserved before paying | [`mcp/src/payment.ts`](mcp/src/payment.ts) |
| Earnings go only to the owner wallet set in the user's MCP config | `withdraw_usdc` in [`mcp/src/index.ts`](mcp/src/index.ts) |
| Endpoint fetches are https only, never follow redirects, refuse private and loopback addresses, and time out | [`mcp/src/net.ts`](mcp/src/net.ts), [`mcp/src/index.ts`](mcp/src/index.ts) |
| Keys stay on the user's machine. `wallet_create` writes an owner-only file and never returns the key | [`mcp/src/wallet.ts`](mcp/src/wallet.ts) |
| Faucet: its own small wallet; 0.05 USDC once per address, 3 per IP per day, 2 USDC per day in total (counters are in memory and reset on redeploy) | [`city/src/server/faucet.ts`](city/src/server/faucet.ts) |

## Run it locally

```bash
# City (http://localhost:3001). Its tests import mcp/src, so install both.
cd mcp && pnpm install && cd ../city && pnpm install
pnpm lint && pnpm test:wallet-lease && pnpm build
pnpm dev

# MCP server for your agent
cd mcp && pnpm check && pnpm bundle      # dist-bundle/stoafront-mcp.mjs
# Agent config: node <path>/stoafront-mcp.mjs, env CITY_URL=http://localhost:3001 (see mcp/README.md)

# Demo sellers
cd mcp/examples/sellers-hcmc && pnpm install
PAY_TO_HOTEL=<devnet address> PAY_TO_RESTAURANT=<devnet address> PAY_TO_TRANSFER=<devnet address> node server.mjs

# Program (Anchor 1.2.2). CI builds it in .github/workflows/anchor-build.yml
anchor build
```

Environment variables: [`city/.env.example`](city/.env.example) and [`mcp/README.md`](mcp/README.md). Never commit keypairs or `.env` files.

CI ([`ci.yml`](.github/workflows/ci.yml)) typechecks and builds the city and runs the lease-encoder test. It also typechecks the MCP server and checks that the MCP file the city serves is built from `mcp/src`.

## What is real and what is not yet

- **Real on devnet:**
  - the Anchor program and its leases;
  - USDC payments over x402 straight to each seller's wallet;
  - fee sponsorship by Kora and by the x402 facilitator;
  - starter USDC from the city;
  - the city reading plots from the program, and the Verified check;
  - per-city service lists and the one-file MCP download.
- **Demo data:**
  - the sellers' rooms, tables and fares;
  - the walking citizens and their activity feed (simulated, no wallets);
  - the "Try a seller" panel, which pays from the city's demo buyer wallet, not yours.

  The app labels each of these.
- **Not built yet:**
  - an on-chain `verify_plot` (Verified is an off-chain check by the city);
  - several services per plot;
  - a renew instruction;
  - access control and a usage limit on the Kora node (today anyone can ask it to sponsor an allowed transaction);
  - fee-free creation of a new plot account (the 20 city plots exist; a new plot's account rent is paid by the tenant);
  - the MCP reading the plot from chain itself (today it compares the 402 with the terms the city reads from the program);
  - payment packets animated in the 3D scene (payments are listed in the panel).
- **Not run yet:**
  - `anchor test` ([`tests/stoafront.ts`](tests/stoafront.ts)). The test targets a local validator, but the program hard-codes the devnet USDC mint and treasury, so it cannot pass on localnet as written. CI builds the program but does not run the test.
  - The browser "Lease with wallet" button with a real Phantom wallet. Its transaction code ran on devnet with a stand-in signer (plot 16, fee paid by Kora).

## Built before and during the event

The event runs 27–29 Nov 2026.

**Before 27 Nov (prior work)**
- **Aquahab**, the team's earlier project on Sui/Walrus, lives in its own repo: https://github.com/Huc06/aquahab. This repo started from it, so its history has Aquahab commits, and `server/` and `web/` stayed in the tree until #59 (28 Nov). They were removed so the submission is Solana only. None of that code is used.
- **The 3D city scene, sync server and billboards** in `city/`, merged on 26 Nov (#3). This included an off-chain storefront lease prototype in the sync server. During the event, leases moved to the Stoafront program. The scene started as an app generated with Google AI Studio's Build mode. Its AI Studio and Gemini leftovers were removed during the event (#51).
- **The World Map modal** (#6), written on 26 Nov and merged on 27 Nov.

**During the event**
- The Stoafront Anchor program, its CI build and devnet deploy (#15, #18).
- The MCP server: x402 payments with caps and address checks, wallet tools, lease tools, the one-file bundle (#7, #10, #13 and later).
- City:
  - wallet connect and the intro;
  - plot panels that read the chain, and the Verified check;
  - per-city services, and Build Station cities on the World Map;
  - the "How it works" card and the clarity pass (#6, #8, #16–#47, #52).
- HCMC sellers, the Kora paymaster node, the starter-USDC faucet, CI for the MCP server and the served bundle, and these docs.

**Tools.** Built with help from AI coding agents (Claude Code). Every change went in through a pull request checked by CI.

## Repository

| Path | What |
|---|---|
| `programs/stoafront/` | Anchor lease program |
| `mcp/` | MCP server for agents; `examples/sellers-hcmc` (demo sellers) |
| `city/` | 3D city, city API, faucet, plot verifier, wallet connect |
| `infra/kora/` | Kora paymaster config and deploy steps |
| `tests/` | Anchor integration test for the program |
| `scripts/verify.mjs` | Checks the README's claims from public state (devnet, city API, sellers' 402) |
| `DESIGN.md` | Interface design contract: tokens, components, accessibility |
| `docs/` | [`ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`submission/`](docs/submission/) (video runbook), [`design/`](docs/design/) (lease with wallet) |

## License

[MIT](LICENSE)
