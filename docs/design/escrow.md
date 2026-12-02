# Escrowed service calls

Status: implemented in `programs/stoafront` on branch `feat/escrow-calls`, tested with LiteSVM, not deployed. Roadmap: issue #76, Phase 2.

## Problem

Today a buyer agent pays a seller directly over x402. Two things go wrong:

1. A seller that takes the money and never delivers keeps it.
2. The check that the 402 matches the plot's price and payout wallet runs in our MCP tool. A client that does not use our tool skips it.

Escrowed calls move both rules into the program.

## Accounts

`Plot` is unchanged, so the program upgrades in place on devnet. Three new accounts:

| Account | Seeds | Holds |
|---|---|---|
| `SellerLedger` | `["ledger", plot, tenant]` | bond, bond_locked, escrowed, open_calls, and the record: settled_calls, settled_volume, refunded_calls, disputes_won, disputes_lost, slashed_total |
| vault (USDC token account) | `["vault", ledger]` | the bond and the buyers' escrowed money. Its authority is the ledger PDA |
| `ServiceCall` | `["call", ledger, buyer, nonce]` | buyer, pay_to, rent_payer, amount, fee_bps, request_hash, result_hash, deliver_by, deadline, status |

The ledger is keyed by plot **and** tenant. When a lease ends and someone else leases the plot, the new tenant opens a new ledger. Calls opened under the old tenant still settle against the old ledger, and the old tenant can still withdraw its free bond.

## Lifecycle

```mermaid
stateDiagram-v2
  [*] --> Open: open_call (buyer)
  Open --> Delivered: deliver (tenant, before deliver_by)
  Open --> Refunded: refund_expired (anyone, after deliver_by)
  Delivered --> Paid: accept (buyer)
  Delivered --> Paid: settle_after_window (anyone, after challenge window)
  Delivered --> Disputed: dispute (buyer, inside challenge window)
  Disputed --> Refunded: resolve_for_buyer (arbiter) + slash
  Disputed --> Paid: resolve_for_seller (arbiter)
  Disputed --> Refunded: refund_unresolved (anyone, after ruling window)
```

Every exit closes the `ServiceCall` account, and the rent goes back to whoever paid it (Kora's fee payer in production).

| Instruction | Signer | Checks |
|---|---|---|
| `open_ledger` | tenant + rent payer | the signer is the plot's tenant and the lease is live |
| `post_bond(amount)` | tenant | amount > 0 |
| `withdraw_bond(amount)` | tenant | amount ≤ bond − bond_locked |
| `open_call(nonce, request_hash, expected_price, expected_pay_to, deliver_secs)` | buyer + rent payer | live lease; price > 0; price and pay_to equal what the buyer expected; 60 s ≤ deliver_secs ≤ 7 days; buyer is neither the tenant nor pay_to; free bond ≥ price |
| `deliver(result_hash)` | tenant | Open, not past deliver_by |
| `dispute(evidence_hash)` | buyer | Delivered, inside the 1 h challenge window |
| `accept` | buyer | Delivered |
| `settle_after_window` | anyone | Delivered, challenge window over |
| `refund_expired` | anyone | Open, past deliver_by |
| `resolve_for_buyer` | arbiter | Disputed, inside the 3-day ruling window. Refund + slash |
| `resolve_for_seller` | arbiter | Disputed, inside the ruling window |
| `refund_unresolved` | anyone | Disputed, ruling window over. Refund, no slash |

A payout sends the price minus a 1% platform fee to the seller and the fee to the treasury. The fee rate is recorded on the call when it opens.

## Invariants

Each one is enforced in the program and tested in `programs/stoafront/tests/escrow_litesvm.rs`.

1. **Price.** The buyer pays exactly `plot.price_per_call`. The amount is not an argument. `expected_price` makes the call fail if the seller changed the price after the buyer read it.
2. **Payee.** The payout wallet is recorded from the plot when the call opens and checked against `expected_pay_to`. A payout goes only to a token account owned by that wallet. Changing the plot later does not change an open call.
3. **Solvency.** After every instruction that touches the vault, the program reloads it and requires `vault ≥ bond + escrowed`. It is `≥`, not `=`, so a stray deposit cannot block the ledger.
4. **Collateral.** Every escrowed unit is matched by a unit of locked bond (`bond_locked == escrowed`). A seller can have open calls only up to its free bond, and cannot withdraw bond that backs an open call.
5. **One ending.** Each call ends once: every exit closes the account.
6. **Liveness.** Every state has an exit that anyone can trigger once its deadline passes: `refund_expired`, `settle_after_window`, `refund_unresolved`. No money stays stuck if the seller, the buyer or the arbiter disappears.
7. **Authority.** Only the tenant delivers and moves the bond. Only the buyer accepts or disputes. Only the arbiter rules, and only between the two sides of one disputed call. No AI key signs a transfer of someone else's money.
8. **Record.** The record changes only when a call ends: settled, refunded, or ruled.

The randomized test `random_sequences_never_break_the_books` runs 300 random steps across two buyers. After each step it checks invariants 3 and 4, that no USDC was created or lost, and that `open_calls` matches the calls still open.

## Choices

- **Bond equals the price.** A seller who loses a dispute loses as much as it tried to take. The buyer gets the refund plus the slashed bond.
- **No slash for a missed delivery.** The buyer is refunded and the seller's record shows it. Slashing there would punish sellers for requests they could not serve.
- **No slash when the arbiter does not rule.** Nobody decided, so the buyer gets the money back and the seller keeps its bond.
- **No oracle, no Merkle.** Prices are already in USDC. Batching only pays off at hundreds of calls per session.
- **Rent payer is separate from the buyer**, so a buyer with 0 SOL can open a call through Kora.

## Known limits

- **Arbiter.** On devnet the arbiter is the city authority key. Before mainnet it must be a Squads 2-of-2 vault.
- **Kora limit.** Kora's `max_allowed_lamports` is 1,000,000 (0.001 SOL). A `ServiceCall` account needs about 0.0026 SOL of rent, and a ledger plus its vault about 0.0045 SOL. The limit has to be raised before gasless calls work. The rent comes back when the call closes.
- **Wash trading.** A seller can buy from itself through a second wallet to raise `settled_calls`. Each fake call costs 1% in fees. `settled_volume` and the dispute counts make this visible, but do not prevent it.
- **Missing token account.** A payout needs a USDC token account owned by `pay_to`. If none exists, anyone can create one; until then the call cannot settle, but it does not lose money.
- **Not yet in the MCP or city.** `call_service` still pays over x402 directly. Wiring escrow into the MCP and showing the record in the city come next.
