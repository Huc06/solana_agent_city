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
| `init_plot(plot_id)` | anyone (the payer funds the account) | Creates a vacant Plot PDA at seeds `["plot", plot_id u32 LE]`. Permissionless for the demo; all 20 city plots exist | [`init_plot.rs`](src/instructions/init_plot.rs) |
| `lease(days, name, endpoint, price_per_call, pay_to)` | tenant (signer) | Plot vacant or expired; 1–365 days; name ≤ 32 bytes, endpoint ≤ 200 bytes; mint is devnet USDC; treasury token account owned by the treasury; tenant and treasury accounts differ. Then `transfer_checked` CPI of 0.01 USDC per day to the treasury, and `paid_until = now + days` | [`lease.rs`](src/instructions/lease.rs) |
| `update(endpoint, price_per_call, billboard_uri)` | current tenant only | Lengths. Updates the plot | [`update.rs`](src/instructions/update.rs) |
| `vacate()` | tenant any time; anyone after `paid_until` | Clears the tenant | [`vacate.rs`](src/instructions/vacate.rs) |

Events: `PlotInitialized`, `PlotLeased`, `PlotUpdated`, `PlotVacated` ([`events.rs`](src/events.rs)).

## Known limits

- `lease` does not clear the previous tenant's `billboard_uri`.
- `vacate` leaves the old `pay_to`, `endpoint` and `name` in place. Readers treat a plot with no tenant as vacant.
- There is no renew instruction: a tenant extends with `vacate`, then `lease`.
- There is one service per plot.
- Verification that a seller's 402 matches its plot happens off chain, in the city (`city/src/server/plotVerifier.ts`).

## Tests

[`tests/stoafront.ts`](../../tests/stoafront.ts) targets a local validator with a fresh test mint. The program hard-codes the devnet USDC mint and treasury owner ([`constants.rs`](src/constants.rs)), and has no test feature to relax them. As written, the test cannot pass on localnet, and it has not been run.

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
