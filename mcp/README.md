# solana-agent-city-mcp

MCP wrapper for Solana Agent City storefronts. Devnet only.

Tools:
- `city_telemetry`: free read of storefronts and leases from the city server.
- `wallet_create`: makes a devnet keypair on this machine, prints the address only, refuses to overwrite.
- `wallet_status`: address, devnet SOL and USDC balance, session spend.
- `list_services`: storefronts from the registry (`registry.json`, copy from `registry.example.json`).
- `call_service(serviceId, input?)`: reads the 402 first, checks it, then pays devnet USDC via `@x402/fetch`. Caps apply per call and per session.
- `claim_storefront(endpoint, name?, dryRun=true)`: checks an endpoint's 402 (devnet, `exact`, devnet USDC, price under cap, payTo). The on-chain lease needs the Anchor program, so `dryRun: false` is refused for now.

Environment:
- `MCP_DEVNET_KEYPAIR`: path to a Solana CLI keypair JSON (64 bytes). Never commit it.
- `MCP_PER_CALL_CAP_ATOMIC` (default 100000 = 0.10 USDC), `MCP_SESSION_CAP_ATOMIC` (default 1000000 = 1 USDC).
- `MCP_ALLOW_LOCAL=1`: allows http and localhost endpoints for local testing. Off by default.
- `CITY_URL`: city server for `city_telemetry` (default http://localhost:3001).
- `MCP_DEVNET_RPC`: devnet RPC for `wallet_status` (default https://api.devnet.solana.com).
- `MCP_REGISTRY_PATH`: optional override for the registry file.

Run: `pnpm install && pnpm build && node dist/index.js` (stdio transport).
