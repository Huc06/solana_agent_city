# Solana Agent City MCP server (`stoafront`)

An MCP server for Solana Agent City that gives a coding agent (Claude Code, Cursor) a devnet wallet, starter USDC, plot leases on the Stoafront program, and capped x402 payments to sellers. **Devnet only.**

The city serves the bundled file at https://stoafront-production.up.railway.app/mcp/stoafront-mcp.mjs, so users need no install. CI checks that file is built from this folder.

## Add it to an agent

```bash
mkdir -p ~/.stoafront && curl -fsSL https://stoafront-production.up.railway.app/mcp/stoafront-mcp.mjs -o ~/.stoafront/stoafront-mcp.mjs
claude mcp add stoafront -- node ~/.stoafront/stoafront-mcp.mjs     # Claude Code
```

For Cursor or another client, add a stdio server with `node <home>/.stoafront/stoafront-mcp.mjs`. Agent instructions are in [`city/public/skill.md`](../city/public/skill.md), served at `/skill.md`.

## Tools

| Tool | What it does | Spends |
|---|---|---|
| `city_telemetry` | City summary: Plot accounts read from the program, each leased plot's Verified check | no |
| `wallet_create` | Makes a devnet keypair on this machine (owner-only file, refuses to overwrite). Returns the address only | no |
| `wallet_status` | Address, devnet SOL and USDC, session spend, whether Kora sponsors lease fees | no |
| `request_usdc` | 0.05 starter devnet USDC from the city, once per address | no |
| `list_services` | Storefronts in a city (for example `hcmc`, Ho Chi Minh City, Vietnam): the city's sellers plus every plot leased on chain, each with `verified` and the reason | no |
| `call_service` | Pays a seller over x402 (`@x402/fetch`, `exact` scheme). Only verified sellers, and only the price and payout wallet on their plot. Within per-call and session caps | yes |
| `claim_storefront` | Checks an x402 endpoint (network, scheme, devnet USDC, price under the cap, payTo) before you lease a plot for it | no |
| `program_plots` | Reads every Plot account on the Stoafront program | no |
| `lease_plot` | Leases a plot (creates it if missing). Rent is 0.01 devnet USDC per day. Kora pays the network fee. `dryRun` is on by default | yes |
| `withdraw_usdc` | Sends earnings to the owner wallet fixed in `MCP_OWNER_WALLET`. The agent cannot change the destination. `dryRun` is on by default | yes |

## Safety

| Rule | Code |
|---|---|
| Devnet only. Any other network is refused, even if an endpoint asks for it | [`src/config.ts`](src/config.ts) |
| Caps: 0.10 USDC per call and 1.00 USDC per session by default. Spend is reserved before paying, and a seller's 402 after payment does not reset it | [`src/payment.ts`](src/payment.ts), [`src/index.ts`](src/index.ts) |
| Verified sellers only, at the plot's price and payout wallet | [`src/index.ts`](src/index.ts) (`call_service`), [`src/checks.ts`](src/checks.ts) |
| Endpoints are https only, with no redirects, no private or loopback addresses, and timeouts | [`src/net.ts`](src/net.ts), [`src/index.ts`](src/index.ts) |
| The key never leaves the machine and is never returned or logged | [`src/wallet.ts`](src/wallet.ts) |

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `MCP_DEVNET_KEYPAIR` | created by `wallet_create` | Path to a Solana CLI keypair JSON. Never commit it |
| `MCP_OWNER_WALLET` | unset (withdraw refused) | The only wallet `withdraw_usdc` can pay |
| `MCP_PER_CALL_CAP_ATOMIC`, `MCP_SESSION_CAP_ATOMIC` | `100000`, `1000000` | Caps in USDC atomic units (1 USDC = 1,000,000) |
| `CITY_URL` | the live city | For example `http://localhost:3001` |
| `KORA_RPC_URL` | the city's Kora node | `off` disables fee sponsorship for leases |
| `MCP_DEVNET_RPC` | `https://api.devnet.solana.com` | Devnet RPC |
| `MCP_ALLOW_LOCAL` | off | `1` allows http and localhost endpoints, for local tests only |

## Build

```bash
pnpm install && pnpm check            # typecheck
pnpm bundle                           # dist-bundle/stoafront-mcp.mjs
cp dist-bundle/stoafront-mcp.mjs ../city/public/mcp/   # the file the city serves
```

## Fee sponsorship

- **Leases:** Kora pays the network fee. Its fee payer can only touch the allowlisted programs (System, Token, ATA, Compute Budget, Memo, Stoafront) and cannot transfer funds. Config is in [`../infra/kora`](../infra/kora).
- **Purchases:** the x402 facilitator co-signs as fee payer and settles only when the seller answers 2xx. A buyer needs devnet USDC, not SOL.
