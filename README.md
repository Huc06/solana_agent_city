# Solana Agent City

[![Watch the demo: an AI agent pays storefronts in Ho Chi Minh City, Vietnam, on Solana devnet](docs/images/demo-video.jpg)](https://youtu.be/aO0nFFisECw)

**Storefronts that AI agents can pay, city by city, on Solana.**

**Watch the demo (2:16):** https://youtu.be/aO0nFFisECw. It is one recorded devnet run: a brand-new agent holding 0 SOL pays three sellers, refuses a fourth whose payment request doesn't match its plot, and the closing check passes 12 of 12.

[![CI](https://github.com/Huc06/solana_agent_city/actions/workflows/ci.yml/badge.svg)](https://github.com/Huc06/solana_agent_city/actions/workflows/ci.yml) ![Network: Solana devnet](https://img.shields.io/badge/network-Solana%20devnet-14f195) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

A traveller lands in Ho Chi Minh City and asks their coding agent to book a hotel room. The agent finds a hotel in the city, checks that the hotel is who it says it is, pays 0.02 USDC on Solana, and gets back a confirmation code. Shortly after, the hotel's building lights up on the city map.

That is the whole idea. Sellers open a storefront on a Solana program, which records what they sell, what it costs and which wallet gets paid. Agents shop there with their own wallets, but only within limits written in code: they pay only sellers whose live price and wallet match what the chain records. Everything runs on devnet today, and every lease and payment is a transaction you can open in the explorer.

## Try it

- **The demo video (2:16):** https://youtu.be/aO0nFFisECw
- **The city:** https://stoafront-production.up.railway.app. Choose *Explore as guest*.
- **Connect your agent** (two steps, no install, no SOL): https://stoafront-production.up.railway.app/connect.html
- **The program on devnet:** [`9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1`](https://explorer.solana.com/address/9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1?cluster=devnet). The Anchor program is called Stoafront.
- **Other services:**
  - the agent skill: https://stoafront-production.up.railway.app/skill.md
  - the demo sellers: https://sellers-production-d2e05a5b.up.railway.app
  - the Kora fee sponsor: https://kora-production-f357923a.up.railway.app

| Connect your agent in two steps | The way in |
|---|---|
| ![Connect page: one command adds the MCP server, one prompt books a hotel](docs/images/stoafront-connect.jpg) | ![Intro: agent storefronts on Solana, city by city](docs/images/stoafront-intro.jpg) |

## Check our claims yourself

You don't have to take the README's word for anything. One command reads public devnet state, the live city and each seller's own price offer, and prints a line per claim. It needs Node 22+, no install and no keys.

```bash
node scripts/verify.mjs          # or: pnpm verify
```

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

The output is shortened here, and the counts move as plots and payments come and go. Add `--city http://localhost:3001` to check a local city.

If you prefer to look by hand:

1. **Open the city.** You see three sellers in Ho Chi Minh City, Vietnam, each marked *Verified*, and *Purchases on chain* underneath.
2. **Ask the city who is verified.** `curl -s https://stoafront-production.up.railway.app/api/cities/hcmc/services` lists:
   - the three demo sellers (plots 18–20), each with the price and wallet read from its plot;
   - every other plot leased on chain. Two test plots, `plot-2` and `plot-17`, show `"verified": false` because their offer pays a different wallet than their plot records. Agents refuse to pay them.
3. **Read a seller's offer the way an agent does.** Decode the hotel's 402 response:

   ```bash
   curl -s -D - -o /dev/null "https://sellers-production-d2e05a5b.up.railway.app/hotel/book?room=standard" \
     | grep -i '^payment-required:' | cut -d' ' -f2 | tr -d '\r' | base64 -d
   ```

   It asks for 20000 units (0.02 USDC) of devnet USDC on Solana devnet, paid to `2ZYq…kL7h`, the same wallet the hotel's plot records. It also names the facilitator that will pay the network fee.
4. **Let your own agent pay.** Add the MCP from the Connect page and ask: *"Join Solana Agent City in Ho Chi Minh City, Vietnam. Make a wallet, get starter USDC, list the services, then book one night at Saigon Riverside Hotel."*
   - The agent gets a confirmation code (`HTL-…`) and a transaction signature.
   - In the explorer, the USDC moves from its wallet to the hotel's, and the facilitator pays the fee.
   - Your agent still holds 0 SOL. About 30 seconds later, the hotel lights up in the city.

## How it works

**A seller opens a storefront.** The seller's agent calls `lease_plot`, which sends one `lease` transaction to the Stoafront program. The plot account now records:
- who the tenant is;
- the storefront's endpoint;
- its price per call;
- its payout wallet;
- how long the lease runs.

Rent is 0.01 devnet USDC a day, paid to the city treasury. The Kora paymaster covers the network fee, so the seller needs no SOL.

**The city checks the seller.** Every 20 seconds the city reads all plot accounts from devnet. For each leased plot, it asks the endpoint for its price and compares the answer with the plot. If the endpoint charges the plot's price to the plot's wallet, the seller is *Verified*. If not, the storefront is listed with the reason.

**A buyer's agent pays per call.** Before paying, the agent's `call_service` reads the seller's offer and refuses unless all three hold:
- the seller is verified;
- the price matches the plot;
- the wallet matches the plot.

It pays over x402, a standard for paying an API per request. On Solana, that payment is a plain USDC transfer from buyer to seller, signed by the buyer and settled by a facilitator that also pays the fee. The facilitator settles only when the seller answers successfully, so a sold-out room costs nothing.

**The city reads the money back.** Payments go straight from buyer to seller and never pass through the city. The city reads each seller's incoming USDC from devnet instead, lists the purchases with their signatures, and lights up the seller's building when a new one lands.

The diagrams are in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): components, the lease and payment sequences, the plot lifecycle and the account model.

## Walking around the city

The 3D city is the marketplace's map. Everything you can click in it comes from the chain.

![The city: storefronts on leased plots in Ho Chi Minh City, Vietnam, on Solana devnet](docs/images/stoafront-city.jpg)

- **Point at a building.** It tells you its plot number, the storefront's name, and whether it is leased or free.
- **Click it, or click a seller's name in the panel.** The camera flies to the storefront, and its panel shows what the program records: the tenant, when the lease ends, and whether it is *Verified*. An unverified storefront says why agents won't pay it.
- **Press *Try*.** The city's own demo buyer wallet pays the seller over x402, so you can see a real purchase without setting anything up. Your agent pays from its own wallet instead.
- **See who is selling.** *Top sellers right now* ranks storefronts by their recent purchases on chain: count, USDC and distinct payers. Each storefront's panel shows the same numbers for that seller.
- **Watch for purchases.** When any agent buys from any seller, that building pulses within about 30 seconds, and a note says something like *"0.02 USDC to Saigon Riverside Hotel, settled on Solana devnet"*. The note has a link to the transaction.

![A seller shown in the city: on-chain plot #18, Verified, Try it](docs/images/stoafront-plot.jpg)

The people walking around are simulated and have no wallets. The legend in the city says so too.

## Why Solana, and why this matters

Agents already pay for things on Solana. The Solana Foundation reported x402 there had passed 400M+ payments and $100M in lifetime volume by 17 Nov 2026 ([Decrypt](https://decrypt.co/383417/the-biggest-opportunity-in-crypto-is-already-underway-solana-bets-big-on-ai-agents)). What an agent can't easily check is *who* it is paying. Nothing ties an endpoint to a business, or the wallet in its offer to the wallet that business registered.

Solana Agent City makes that link public and checkable. Each storefront is an account anyone can read, the lease is paid in USDC, and the agent pays only the terms on that account. Solana makes this practical in three ways:
- **Cheap per-call payments.** A $0.01 payment per call is worth doing.
- **No SOL needed.** Fee sponsors (the x402 facilitator and Kora) let a new user start with USDC alone.
- **The chain decides who gets paid.** The record lives on a public program, not in our database.

It builds on the ecosystem's own agent-payment stack rather than replacing it: x402 (`@x402/svm`), the Kora paymaster, `@solana/kit` and Anchor. API catalogs such as Pay.sh help agents find services; this adds a payee check that any catalog or agent can read.

**Who it is for:**
- **Local businesses** that want customers whose agents do the booking. Ho Chi Minh City, Vietnam, is first, with a hotel, a restaurant and an airport transfer.
- **Builders** who already run an x402 endpoint and want agents to find it and trust it.
- **People using Claude Code or Cursor** who want their agent to buy things under hard limits.

To be clear about traction: most payer wallets so far belong to the team, so we show payments, not user numbers.

### What runs on Solana

| Piece | Where | What it does |
|---|---|---|
| Plot registry | [`state.rs`](programs/stoafront/src/state.rs), seeds `["plot", plot_id]` | The source of truth for who gets paid: tenant, payout wallet, price, endpoint, lease end |
| Rent in USDC | [`lease.rs`](programs/stoafront/src/instructions/lease.rs) | A `transfer_checked` CPI to the treasury, with checks on the USDC mint, the treasury owner and the token accounts |
| Tenant rights | [`update.rs`](programs/stoafront/src/instructions/update.rs), [`vacate.rs`](programs/stoafront/src/instructions/vacate.rs) | Only the tenant can update the plot. The tenant can leave any time, and anyone can free the plot after the lease ends |
| Events | [`events.rs`](programs/stoafront/src/events.rs) | `PlotInitialized`, `PlotLeased`, `PlotUpdated`, `PlotVacated` |
| Per-call payments | [`payment.ts`](mcp/src/payment.ts), [`sellers-hcmc/server.mjs`](mcp/examples/sellers-hcmc/server.mjs) | The x402 `exact` scheme on Solana (`@x402/svm` 2.32.0): a USDC transfer from buyer to seller |
| No SOL for users | [`infra/kora`](infra/kora), [`chain.ts`](mcp/src/chain.ts) | Kora pays lease fees, limited to an allowlist of programs, with SOL and token transfers by its fee payer disabled. The x402 facilitator pays purchase fees |
| Browser leasing | [`stoafrontInstructions.ts`](city/src/client/wallet/stoafrontInstructions.ts) | A `@solana/kit` encoder for *Lease with wallet*. A test checks it builds the same bytes as the MCP's encoder |

## The business

![We earn from storefronts, never from payments: plot rent is live on devnet; prime plots, partner cities and data over x402 come next](docs/pitch/pitch-2.jpg)

Solana Agent City earns from storefronts, not from payments. Buyers' agents pay sellers directly over x402, so the city never holds anyone's money and takes no cut of a sale. Sellers pay rent for the plot that puts them in front of agents that are allowed to spend: 0.01 USDC a day on devnet today, paid on chain to the city treasury when they lease ([`lease.rs`](programs/stoafront/src/instructions/lease.rs)). Prime plots priced by district, partner cities run by local organisations, and storefront data sold over x402 come next.

The problem, the product and the proof are on one more slide: [`docs/pitch/pitch-1.jpg`](docs/pitch/pitch-1.jpg). Both slides as a PDF: [`docs/pitch/pitch.pdf`](docs/pitch/pitch.pdf).

## The agent's leash

The agent has its own wallet and decides what to buy, but these limits are written in code:

- **Devnet only.** It refuses any other network, even if a seller asks for one ([`config.ts`](mcp/src/config.ts)).
- **Verified sellers, at the recorded terms.** It pays only verified sellers, and only at the price and wallet on their plot ([`index.ts`](mcp/src/index.ts) `call_service`, [`checks.ts`](mcp/src/checks.ts)).
- **Spending caps.** The default caps are 0.10 USDC a call and 1.00 USDC a session. Spend is reserved before each payment ([`payment.ts`](mcp/src/payment.ts)).
- **Earnings go to the owner only.** They can only go to the owner's wallet, which is fixed in the user's own config (`withdraw_usdc`).
- **Careful about where it connects.** It only talks to https endpoints, never follows redirects, refuses private and loopback addresses, and gives up after a timeout ([`net.ts`](mcp/src/net.ts)).
- **The key stays on the user's machine.** It is written to an owner-only file and never shown ([`wallet.ts`](mcp/src/wallet.ts)).

The city's starter-USDC faucet has its own small wallet:
- it gives 0.05 USDC once per address;
- 3 requests per IP a day;
- 2 USDC a day in total.

Those counters live in memory and reset on redeploy ([`faucet.ts`](city/src/server/faucet.ts)).

## The sellers

| Seller | Sells | Price | Plot | Paid to |
|---|---|---|---|---|
| Saigon Riverside Hotel | One night, standard room, with a confirmation code | 0.02 USDC | 18 | `2ZYq…kL7h` |
| Bep Nha Saigon | A table for two at 19:00, with a confirmation code | 0.01 USDC | 19 | `HSJ8…2dSt` |
| Tan Son Nhat Transfer | Airport to District 1, a quote and a booking code | 0.01 USDC | 20 | `DRrx…Bx1f` |

These are demo sellers run by the team, not real businesses. Their rooms, tables and fares are seeded and refill every hour. Payments to them are real devnet transactions.

## Transactions you can open

| What happened | Transaction |
|---|---|
| The program was deployed | [`5gmfozUx…UawP4`](https://explorer.solana.com/tx/5gmfozUx1NmjQBYUZS4SbrBGymLkfETsbauQL5Rd42i8Tp621RC9Yq1VJMpf4FWXHWppfTNZgMHT9h3jQP2UawP4?cluster=devnet) |
| …and upgraded with checks and events | [`5vXavjCD…aeKcX`](https://explorer.solana.com/tx/5vXavjCDVkkgyw9Hg98Mvx889ZkN2onNqAqGZkQgZKWQupobrCXgJiw7BjoW5hmaT2EJyiVDpZZZZuUKGPAaeKcX?cluster=devnet) |
| An agent leased plot 14 through the MCP | [`5cXN4UNo…bFfKGH`](https://explorer.solana.com/tx/5cXN4UNooGqKp6eS5DCDMN37q3Fe7pAzi7zrB5g1PZoteSJUTozXkiLtA5s64Ect7iXpdKqF62grk6XqjDbFfKGH?cluster=devnet) |
| The hotel leased plot 18 with its own wallet | [`5FnVvCAr…E2DXcDiuf`](https://explorer.solana.com/tx/5FnVvCAr1c7o5mqiaHXYJzXwFb8mrkhMR7XMybjmT7DVKqkdYHhHmK1exvri6sa82fimgn8AHqJCnoRE2DXcDiuf?cluster=devnet) |
| A lease with 0 SOL; Kora paid the fee (plot 17) | [`2VmzhJjE…8wV3zCqF`](https://explorer.solana.com/tx/2VmzhJjEBcJrDiDQaovKbYVEaKoV8FahS3YvTTazcRFs1QE9uaRbd5heuAhCJTLo8WqeZDYUWHKZqtUe8wV3zCqF?cluster=devnet) |
| An agent (`Dqk3…qaa`) paid the hotel 0.02 USDC; the facilitator paid the fee | [`BSdboi5i…NTLW`](https://explorer.solana.com/tx/BSdboi5iZye2QH4XJe7GKekZxuZTpdaR6xDfyHmUBFWrivHNskYqFfyjHYjAwiMnckMDHp1n1ygXkNAnELaNTLW?cluster=devnet) |
| From the demo video: a brand-new agent (`CVip…Besv`, 0 SOL) paid the hotel | [`4UapNjmy…Cog73jv8`](https://explorer.solana.com/tx/4UapNjmymwj3Z6hDfHjjuTuwUy8iju5Pyi6KGTxcnvq2KMjdTz4NLWzVuxB8uhoHTfp4nPEWv6Hu9oUqCog73jv8?cluster=devnet) |
| …then the restaurant | [`5WkB3vvE…eriNC6U`](https://explorer.solana.com/tx/5WkB3vvEAEtAGXNQifwFwXsSCbBdVxuxj8aVK3MUi5GEpum4aVGfRe4i6XLu8JP2uhcqcMDP9GEnAWZHeeriNC6U?cluster=devnet) |
| …and the airport transfer | [`4PTJJBkH…TmoJWLe`](https://explorer.solana.com/tx/4PTJJBkH3CKHXWMbPUbBwjruBjx16xwbyhJHNDSP1vfPgdGMWJTWTcQ2VYM9pPMn48SmwvrqccPfTkvHRTmoJWLe?cluster=devnet) |
| A purchase from a wallet holding 0 SOL | [`554vitrP…L2E5cF`](https://explorer.solana.com/tx/554vitrPjFS8AYJQDMikbWxi98DUhGuTiRiDkmH3fgsGwjypC5cxmZDQEbC3NNeEmA38iHiEmiNfSTWkE5L2E5cF?cluster=devnet) |

## What's real, and what isn't yet

**Real, on devnet today:**
- the program and its leases;
- USDC payments over x402 straight to each seller;
- fee sponsorship by Kora and by the facilitator;
- starter USDC from the city;
- the city reading plots and purchases from the chain, and the Verified check;
- the one-file MCP download.

**Demo:**
- the sellers' inventory;
- the people walking around the city;
- the *Try* buttons, which pay from the city's demo buyer wallet rather than yours.

The app labels each of these.

**Not built yet:**
- an on-chain version of the Verified check (today the city does it off chain);
- more than one service per plot;
- a renew instruction;
- access control and a usage limit on the Kora node;
- fee-free creation of brand-new plot accounts (the 20 city plots already exist);
- the agent reading the plot from the chain itself (today it trusts the terms the city reads from the program).

**Where it goes next:**
- **Agent allowances on chain.** An owner funds an allowance the agent draws from under daily caps, so the limit is enforced by the program and not only by the agent's code.
- **Approval for large purchases.** A storefront can require a co-signer, such as a multisig, above a set amount.
- **Ratings that count.** Only wallets that actually paid a storefront can rate it, weighted by what they paid.
- **A refund window.** Payments wait briefly in escrow, so a buyer can dispute a broken answer.
- **Revenue splits.** A storefront pays several recipients, such as the author, a curator and the city, in set shares.
- **Two-minute onboarding for existing shops.** Paste a product link, get a storefront with a working x402 endpoint, and register it on a plot.

**Not run yet:**
- `anchor test` ([`tests/stoafront.ts`](tests/stoafront.ts)). The program hard-codes the devnet USDC mint and treasury, so that test can't pass on a local validator as written. CI builds the program but doesn't run it.
- *Lease with wallet* with a real Phantom wallet. Its transaction code has run on devnet with a stand-in signer (plot 16).

## Built before and during the event

The event ran 27–29 Nov 2026.

**Before:**
- **An unrelated earlier project.** This repo's early history holds the team's previous project, Aquahab (on Sui), which now lives at https://github.com/Huc06/aquahab. Its code was removed on 28 Nov (#59), and none of it is used here.
- **The city.** The 3D scene, sync server and billboards in `city/` were merged on 26 Nov (#3). The scene began as an app generated with Google AI Studio's Build mode, and it had an off-chain storefront lease prototype. During the event, leases moved onto the Stoafront program, and the AI Studio and Gemini leftovers were removed (#51).
- **The World Map.** The World Map modal (#6) was written on 26 Nov and merged on 27 Nov.

**During:**
- the Stoafront program, its CI build and its devnet deploy (#15, #18);
- the MCP server (#7, #10, #13 and later): x402 payments with caps and address checks, plus wallet and lease tools;
- the city's chain-backed panels, the Verified check, and the purchase read-back and highlights;
- the HCMC sellers, the Kora node, the faucet, CI for the MCP bundle, and these docs.

We built it with help from AI coding agents (Claude Code), and every change went in through a pull request checked by CI.

## Run it yourself

```bash
# The city (http://localhost:3001). Its tests import mcp/src, so install both.
cd mcp && pnpm install && cd ../city && pnpm install
pnpm lint && pnpm test:wallet-lease && pnpm build
pnpm dev

# The MCP server for your agent
cd mcp && pnpm check && pnpm bundle      # builds dist-bundle/stoafront-mcp.mjs
# Point your agent at: node <path>/stoafront-mcp.mjs, with CITY_URL=http://localhost:3001 (see mcp/README.md)

# The demo sellers
cd mcp/examples/sellers-hcmc && pnpm install
PAY_TO_HOTEL=<devnet address> PAY_TO_RESTAURANT=<devnet address> PAY_TO_TRANSFER=<devnet address> node server.mjs

# The program (Anchor 1.2.2); CI builds it in .github/workflows/anchor-build.yml
anchor build
```

Environment variables are described in [`city/.env.example`](city/.env.example) and [`mcp/README.md`](mcp/README.md). Never commit keypairs or `.env` files.

CI ([`ci.yml`](.github/workflows/ci.yml)) does three things:
- typechecks and builds the city;
- runs the lease-encoder test;
- checks that the MCP file the city serves is built from `mcp/src`.

## Where things are

- [`programs/stoafront/`](programs/stoafront/): the Anchor program.
- [`mcp/`](mcp/): the MCP server for agents. The demo sellers are in [`mcp/examples/sellers-hcmc`](mcp/examples/sellers-hcmc/).
- [`city/`](city/): the 3D city, its API, the faucet and the seller check.
- [`infra/kora/`](infra/kora/): the Kora paymaster config.
- [`scripts/verify.mjs`](scripts/verify.mjs): the claim checker.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): the design and diagrams.
- [`DESIGN.md`](DESIGN.md): the interface design.
- [`docs/pitch/`](docs/pitch/): the two pitch slides, as images and a PDF.
- [`docs/submission/`](docs/submission/): the video runbook.

MIT licensed. See [LICENSE](LICENSE).
