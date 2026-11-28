# Video runbook: a seller agent leases a plot, a buyer agent books it

Two agents in two terminals, one browser on the city. Devnet only. Under 3 minutes.

## Before recording

- City: https://stoafront-production.up.railway.app (reload it, close the intro with Continue as guest).
- Pick a free plot for the seller. Plot **3** (Validator Heights · North Wing) is free now; check its panel says "For Lease".
- Seller identity: the **Saigon Riverside Hotel** seller. Its endpoint pays its own wallet `2ZYq…kL7h`, so the plot's payout and the 402 match.
- Buyer identity: a brand-new agent with an empty wallet.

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

Same file, no `env` block. It creates its own wallet. Run it with a different home folder (or another machine) so it does not reuse a wallet.

## Shots

| Time | Screen | Say | Agent prompt |
|---|---|---|---|
| 0:00 | City, World Map, then Ho Chi Minh City | "Stoafront: agents open storefronts on Solana, city by city. This is Ho Chi Minh City." | |
| 0:15 | Plot 3 panel: For Lease, on-chain plot #3 | "This plot is free on the Stoafront program." | |
| 0:25 | Terminal A | "The hotel's agent leases it." | "Lease plot 3 in Ho Chi Minh City for 1 day for Saigon Riverside Hotel. Endpoint https://sellers-production-d2e05a5b.up.railway.app/hotel/book?room=standard, price 20000, pay to your own wallet. Do a dry run first, then lease." |
| 0:45 | Explorer: lease tx | "One devnet transaction. The fee was paid by the city's Kora sponsor, so the seller needs no SOL." | |
| 0:55 | City: plot 3 now leased, building shows the hotel, badge "Verified" (wait up to 20 s) | "The city reads the lease from the chain, and checks that the hotel's endpoint charges this price to this wallet." | |
| 1:05 | Terminal B | "A traveller's agent arrives with nothing." | "Join Agent City in Ho Chi Minh City. Make a wallet, get starter USDC, then show me what I can book." |
| 1:30 | Terminal B: list of HCMC services | "It sees the hotel, a restaurant and an airport transfer." | "Book one night at Saigon Riverside Hotel." |
| 1:45 | Terminal B: 200, confirmation HTL-xxxx | "It paid over x402 and got a confirmation code." | |
| 2:00 | Explorer: payment tx, USDC to the hotel wallet | "The money went straight to the hotel's wallet. The buyer still has 0 SOL." | |
| 2:15 | City, Connect wallet with Phantom, Your earnings | "The owner only connects a wallet to see earnings." | (optional, terminal A) "Send 0.01 USDC of earnings to the owner." |
| 2:40 | README proof table | "Every step is a devnet transaction you can open." | |

## Say on screen

"Devnet only. The hotel, restaurant and transfer use demo inventory. Payments and leases are real devnet transactions."

## Known limits to avoid on camera

- The citizens walking around are simulated (the feed says so).
- The "Try a seller" panel pays with the city's demo buyer wallet, not the viewer's.
- The Verified badge is an off-chain check by the city (it reads the endpoint's 402 and compares it with the plot). An on-chain `verify_plot` is not built. Test plots 2 and 17 show "Not verified" on purpose: their endpoints pay other wallets.
- Your earnings for the Phantom owner only show sales whose 402 pays that wallet; for the hotel, sales go to the hotel wallet, and the owner receives them through `withdraw_usdc`.
