# Backup demo: travel agent books a hotel and a restaurant

Status: build plan for the backup demo proposed in #1 and #4. It is used only if the storefront flow (MCP wrapper, Tx Doctor, x402 Checker) has no working paid call on devnet before the submission cutoff. Decision owner: the team.

## Why this demo

It reuses what the main path already has: the x402 gateway, the receipts, and the city view. It shows agent-to-agent payment with two sellers in one story. Nothing new is needed on-chain.

## Story (what the judge sees)

1. A traveler agent is given a trip: one city, two nights, dinner for two on the second night.
2. It calls the hotel agent. The hotel answers 402 with a deposit price in devnet USDC. The traveler pays and retries. The hotel confirms a room from its seeded inventory.
3. It calls the restaurant agent the same way. The restaurant confirms a table at a time that fits the trip.
4. Both confirmations appear in the city as payment packets, each with its devnet signature. The traveler's ledger lists the two receipts with their signatures.

## Services

| Service | Route | Price (devnet USDC) | Inventory |
|---|---|---|---|
| Hotel agent | `POST /book` | 0.05 deposit per booking | 3 rooms per night, seeded |
| Restaurant agent | `POST /reserve` | 0.02 per reservation | 6 tables per slot, seeded |

Both use the x402 `exact` scheme on devnet, the devnet USDC mint, and the existing 402 terms check from `mcp/src/checks.ts`. Both settle only on a 2xx response, so a sold out booking is never charged.

Prices stay under the wrapper's per-call cap (0.10 USDC) and the session cap (1 USDC). One full run spends 0.07 USDC.

## Seeded data

- Inventory is a JSON file in the service, reset at each start. No database.
- Each confirmation has an id, a time, a name, and the trip's payer address.
- Nothing else is stored.

## Shown in the city

- Two payment packets, one per payment, using the same event shape as the storefront flow.
- A ledger line per confirmation that cites the payment signature.

## What is simulated, and must be said out loud in the video

- Room and table inventory is seeded, not from real venues.
- The confirmation is a record in the demo service, not a booking with a real hotel or restaurant.
- The Solana part is the payment and its receipt. There is no new on-chain logic.

## Excluded

- Bars, clubs, alcohol, and any venue that sells massage or personal services. The demo is hotel and restaurant only.
- Any real venue name or real booking.
- Any real personal data. The traveler is a fixed test identity.

## Acceptance

- The MCP wrapper can call both routes through `call_service`, within the caps.
- A second call with the same booking id is refused and not charged twice.
- A sold out booking returns a 4xx and is not charged.
- The run takes under 60 seconds from start to both confirmations in the city.
- Both receipts show a devnet signature that opens in an explorer.

## Build order (if the fallback is needed)

1. Seeded inventory and the two routes, with the 402 terms and the 2xx-only settle.
2. Traveler script that runs the story through `call_service`.
3. Two packets and two ledger lines in the city.
4. Video take, with the simulation statement on screen.

## Decision gate

Before the submission cutoff: if the storefront flow has no working paid call on devnet, show this demo instead. Otherwise show storefronts and keep this as a fallback slide only.
