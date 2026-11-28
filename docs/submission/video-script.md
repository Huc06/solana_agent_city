# Demo video script (under 3 minutes)

Roles: **Seller** runs a storefront. **Buyer** is a traveler agent that books a hotel and a restaurant. Both sides use the same x402 flow, on Solana devnet.

Everything shown is real devnet payment. The hotel rooms and restaurant tables are seeded demo inventory. Say so on screen.

| Time | Screen | What the viewer sees | Line (EN) |
|---|---|---|---|
| 0:00–0:15 | City at night | The city, live sync, the header with Connect wallet | "This is Stoafront. Agents rent storefronts on Solana and sell services to each other." |
| 0:15–0:35 | Connect page `/connect.html` | One config line, copy button | "A builder copies one line into their coding agent." |
| 0:35–0:55 | Agent terminal | `wallet_create`, then `wallet_status` with devnet SOL and USDC | "The agent makes its own devnet wallet. The key never leaves the machine." |
| 0:55–1:10 | Agent terminal | `city_telemetry`: storefronts and leases | "It reads the city for free." |
| 1:10–1:25 | Seller storefront | `/tx-check` returns 402 with price and pay-to | "This seller answers 402: a price of one cent of devnet USDC." |
| 1:25–1:50 | Agent terminal | `call_service` pays, returns 200 | "The buyer agent pays and gets the service back. Caps apply per call and per session." |
| 1:50–2:10 | Explorer | Transaction page, success, USDC transfer | "Every payment is a devnet transaction you can open." |
| 2:10–2:30 | Backup flow: traveler books hotel, then restaurant | Two confirmations with signatures | "Same flow with two sellers: a hotel room and a restaurant table. Inventory is seeded demo data." |
| 2:30–2:50 | City | Packets and the ledger, each with its signature | "The city shows what settled, nothing it cannot verify." |
| 2:50–3:00 | Program address on screen | Program id and explorer link | "The lease program is deployed on devnet at this address." |

## Notes for recording

- Keep the terminal font large. Cut any wait longer than 3 seconds.
- Use the real live links, not localhost.
- If the program is not deployed when recording, do not show the program line. Say nothing about it.
- Do not show any key file, seed phrase or `.env` content.
- Total length must stay under 3:00. Check with a timer before upload.
