# Video runbook: an agent pays a seller in Ho Chi Minh City, Vietnam

**The submitted video:** https://youtu.be/aO0nFFisECw (2:16). It shows one devnet run recorded on 28 Nov 2026: a fresh agent wallet paid the hotel, the restaurant and the transfer (the transactions are in the README), and was refused by plot 17. This runbook is for recording a demo by hand.

Target length **2:45**. The Dev3pack limit is under 3:00, and it is strict: a longer video loses prize eligibility. The video must show the real product, not slides. Everything is on Solana devnet.

The first 20 seconds show the core: an agent pays a seller over x402, and the transaction is open in the explorer.

## Before recording

- City: https://stoafront-production.up.railway.app. Redeploy first, so the live city has the payments panel and the plot listing. Reload, then close the intro with *Explore as guest*.
- **Buyer agent (terminal B):** a brand-new agent with its own wallet. Before recording, run `wallet_create` and `request_usdc` so it holds 0.05 devnet USDC and 0 SOL.
- **Seller agent (terminal A):** the Saigon Riverside Hotel seller. Its endpoint pays its own wallet `2ZYq…kL7h`, so the plot's payout and the 402 match.
- **Pick a free plot for the seller.** Plot 3 is the usual choice. If plot 3 is leased, pick any plot whose panel says *For Lease*.
- **Explorer tabs:** open them ahead of time, devnet cluster.
- **Terminal:** run `node scripts/verify.mjs` once, so the closing shot is ready.

### Seller agent MCP config (terminal A)

```json
{ "mcpServers": { "stoafront": {
  "command": "node",
  "args": ["YOUR_HOME/.stoafront/stoafront-mcp.mjs"],
  "env": {
    "MCP_DEVNET_KEYPAIR": "YOUR_HOME/.config/solana/stoafront-seller-hotel.json",
    "MCP_OWNER_WALLET": "<your Phantom devnet address>"
  }
} } }
```

### Buyer agent MCP config (terminal B)

Same file, with no `env` block, so it creates its own wallet. Run it with a different home folder, or on another machine, so it doesn't reuse a wallet.

## Shots

| Time | Screen | Say | Agent prompt |
|---|---|---|---|
| 0:00 | Terminal B | "A traveller's AI agent books a hotel in Ho Chi Minh City, Vietnam." | "Book one night at Saigon Riverside Hotel in Ho Chi Minh City, Vietnam." |
| 0:08 | Terminal B: `200`, confirmation `HTL-…`, signature | "It paid 0.02 USDC over x402 and got a confirmation code." | |
| 0:13 | Explorer: the payment tx | "On Solana: USDC straight to the hotel's wallet. The fee was paid by the x402 facilitator, so the agent holds zero SOL." | |
| 0:20 | City: Solana Agent City header, How Solana Agent City works card | "This is Solana Agent City: agent storefronts on Solana, city by city. Sellers lease a plot on our program, and buyers' agents pay per call." | |
| 0:32 | City: the toast "0.02 USDC to Saigon Riverside Hotel, settled on Solana devnet" (within about 30 s of the payment); click *Show in city*, the camera flies to the hotel, plot #18 shows *Verified* | "The city reads that purchase back from the chain and lights up the hotel. It never touched our server." | |
| 0:42 | Terminal A | "Now the seller's side. The hotel's agent leases a plot." | "Lease plot 3 in Ho Chi Minh City for 1 day for Saigon Riverside Hotel. Endpoint https://sellers-production-d2e05a5b.up.railway.app/hotel/book?room=standard, price 20000, pay to your own wallet. Do a dry run first, then lease." |
| 1:02 | Explorer: lease tx | "One transaction on the Stoafront program. Rent is paid in USDC, and the Kora paymaster pays the fee." | |
| 1:12 | City: plot 3 leased, *Verified* (wait up to 20 s) | "The city checks that the hotel's live 402 charges this price to this wallet. Then it's Verified." | |
| 1:25 | Terminal B | "The agent shops on a leash: it pays only sellers whose terms match their plot." | "List the services in Ho Chi Minh City, then book at My Saigon shop." |
| 1:35 | Terminal B: refusal "not paying an unverified seller: 402 pays a different wallet than the plot records" | "That shop's 402 pays a different wallet than its plot. The agent won't pay it." | |
| 1:50 | Terminal B | "One prompt books the rest of the trip." | "Reserve dinner at Bep Nha Saigon and the airport transfer." |
| 2:05 | Terminal B: two confirmations and two signatures; city payments panel updates | "Two more sellers, two more payments, both on chain." | |
| 2:20 | City: Connect wallet (Phantom), *Your earnings* | "A seller's owner just connects a wallet to see earnings. The agent sends them to the owner's wallet only." | (optional, terminal A) "Send 0.01 USDC of earnings to the owner." |
| 2:32 | Terminal: `node scripts/verify.mjs`, "13 passed, 0 failed" | "Every claim checks out from public devnet state. Solana Agent City: open a storefront your customers' agents can pay." | |
| 2:45 | End | | |

## Say on screen

> Devnet only. The hotel, restaurant and transfer are demo sellers run by the team, with demo inventory. Payments and leases are real devnet transactions.

## Avoid on camera

- **Traction numbers.** Most payer wallets so far are ours. Show the payments, not a "users" number.
- **Walking citizens and the City controls dock.** The citizens are simulated, and the dock starts collapsed.
- **"Verified" as an on-chain check.** It is the city's check of the live 402 against the plot. On-chain `verify_plot` is not built.
- **The panel's Try buttons as the main flow.** They pay from the city's demo buyer wallet. The story is the agent paying from its own wallet.
