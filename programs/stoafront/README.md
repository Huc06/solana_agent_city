# Stoafront Anchor program

The plot registry for Stoafront. Each Plot account records:
- who leases a storefront;
- the storefront's endpoint;
- its price per call;
- the wallet that gets paid.

Devnet only.

## Deployment

| | |
|---|---|
| Program id | [`9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1`](https://explorer.solana.com/address/9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1?cluster=devnet) |
| Cluster | Solana devnet |
| Deploy | [`5gmfozUx…UawP4`](https://explorer.solana.com/tx/5gmfozUx1NmjQBYUZS4SbrBGymLkfETsbauQL5Rd42i8Tp621RC9Yq1VJMpf4FWXHWppfTNZgMHT9h3jQP2UawP4?cluster=devnet) (28 Nov 2026) |
| Upgrade (template layout, treasury and mint checks, events) | [`5vXavjCD…aeKcX`](https://explorer.solana.com/tx/5vXavjCDVkkgyw9Hg98Mvx889ZkN2onNqAqGZkQgZKWQupobrCXgJiw7BjoW5hmaT2EJyiVDpZZZZuUKGPAaeKcX?cluster=devnet) (28 Nov 2026) |
| Upgrade authority | `DHMaYgUMAjjjdomjhTwfQgkPvi7fM87f6H9Dtd4CCAwt` (team devnet wallet) |
| Build | Anchor 1.2.2 in CI ([`anchor-build.yml`](../../.github/workflows/anchor-build.yml)) |

## Instructions

| Instruction | Who | What it checks and does | Code |
|---|---|---|---|
| `init_plot(plot_id)` | `CITY_AUTHORITY` only | Creates a vacant Plot PDA at seeds `["plot", plot_id u32 LE]`. All 20 city plots exist | [`init_plot.rs`](src/instructions/init_plot.rs) |
| `lease(days, name, endpoint, price_per_call, pay_to)` | tenant (signer) | Plot vacant or expired; 1–365 days; name ≤ 32 bytes, endpoint ≤ 200 bytes; mint is devnet USDC; treasury token account owned by the treasury; tenant and treasury accounts differ. Then `transfer_checked` CPI of 0.01 USDC per day to the treasury, and `paid_until = now + days` | [`lease.rs`](src/instructions/lease.rs) |
| `update(endpoint, price_per_call, billboard_uri)` | current tenant only | Lengths. Updates the plot | [`update.rs`](src/instructions/update.rs) |
| `renew(days)` | current tenant, live lease only | Extends from the current `paid_until`, at most 365 days from now; same USDC rent and account checks as `lease` | [`renew.rs`](src/instructions/renew.rs) |
| `vacate()` | tenant any time; anyone after `paid_until` | Clears the tenant | [`vacate.rs`](src/instructions/vacate.rs) |

Events: `PlotInitialized`, `PlotLeased`, `PlotRenewed`, `PlotUpdated`, `PlotVacated` ([`events.rs`](src/events.rs)).

### Escrowed service calls

A buyer pays into a vault instead of paying the seller directly. The seller posts a bond, delivers a result hash, and is paid when the buyer accepts or the challenge window ends. Design, lifecycle and the eight invariants: [`docs/design/escrow.md`](../../docs/design/escrow.md).

| Instruction | Who | What it does | Code |
|---|---|---|---|
| `open_ledger()` | tenant + rent payer | Creates the tenant's `SellerLedger` (`["ledger", plot, tenant]`) and USDC vault (`["vault", ledger]`) | [`open_ledger.rs`](src/instructions/open_ledger.rs) |
| `post_bond(amount)`, `withdraw_bond(amount)` | tenant | Adds collateral; withdraws only bond not locked by open calls | [`bond.rs`](src/instructions/bond.rs) |
| `open_call(nonce, request_hash, expected_price, expected_pay_to, deliver_secs)` | buyer + rent payer | Moves exactly the plot price into the vault, records `pay_to`, locks the same amount of bond | [`open_call.rs`](src/instructions/open_call.rs) |
| `deliver(result_hash)`, `dispute(evidence_hash)` | tenant; buyer | Commits a result; contests it inside the 1 h window | [`deliver.rs`](src/instructions/deliver.rs) |
| `accept`, `settle_after_window`, `resolve_for_seller` | buyer; anyone after the window; arbiter | Pays the seller the price minus 1%, fee to the treasury, closes the call | [`close_call.rs`](src/instructions/close_call.rs) |
| `refund_expired`, `resolve_for_buyer`, `refund_unresolved` | anyone after the deadline; arbiter; anyone after the ruling window | Refunds the buyer; a buyer who wins a dispute also gets the slashed bond | [`close_call.rs`](src/instructions/close_call.rs) |

Events: `LedgerOpened`, `BondChanged`, `CallOpened`, `CallDelivered`, `CallDisputed`, `CallClosed`.

## Known limits

- `lease` does not clear the previous tenant's `billboard_uri`.
- `vacate` leaves the old `pay_to`, `endpoint` and `name` in place. Readers treat a plot with no tenant as vacant.
- There is one service per plot.
- For plain x402 calls, the check that a seller's 402 matches its plot happens off chain, in the city (`city/src/server/plotVerifier.ts`). Escrowed calls enforce price and payout wallet in the program.
- The escrow arbiter is the city authority on devnet; it must become a Squads multisig before mainnet.
- The MCP and the city do not use escrowed calls yet.

## Tests

LiteSVM tests in Rust, run in CI by [`anchor-build.yml`](../../.github/workflows/anchor-build.yml). They build the program with the `local-test` feature, which accepts a test mint in place of devnet USDC.

- [`tests/stoafront_litesvm.rs`](tests/stoafront_litesvm.rs): 5 tests for `init_plot`, `lease`, `renew`, `update` and `vacate`.
- [`tests/escrow_litesvm.rs`](tests/escrow_litesvm.rs): 31 tests for escrowed calls, named after the rule each one checks, including a 300-step randomized run that checks no USDC is created or lost.

```sh
anchor build --ignore-keys -- --features local-test
cargo test -p stoafront --features local-test
```

The behaviour on devnet is checked from public state by [`scripts/verify.mjs`](../../scripts/verify.mjs). It confirms:
- the program is executable;
- the Plot accounts decode;
- the verified sellers' terms match their plots;
- a lease was sponsored by Kora.

## Build and deploy

```sh
anchor build                                    # Anchor 1.2.2
anchor deploy --provider.cluster devnet         # upgrade authority wallet required
```
