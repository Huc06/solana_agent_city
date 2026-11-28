# solana-agent-city-mcp

MCP wrapper for Solana Agent City storefronts. Devnet only.

Tools:
- `city_telemetry`: free read of storefronts and leases from the city server.
- `wallet_create`: makes a devnet keypair on this machine, prints the address only, refuses to overwrite.
- `wallet_status`: address, devnet SOL and USDC balance, session spend, and whether Kora fee sponsorship is enabled.
- `list_services`: storefronts from the registry (`registry.json`, copy from `registry.example.json`).
- `call_service(serviceId, input?)`: reads the 402 first, checks it, then pays devnet USDC via `@x402/fetch`. Caps apply per call and per session.
- `claim_storefront(endpoint, name?, dryRun=true)`: checks an endpoint's 402 (devnet, `exact`, devnet USDC, price under cap, payTo). The on-chain lease needs the Anchor program, so `dryRun: false` is refused for now.

Environment:
- `MCP_DEVNET_KEYPAIR`: path to a Solana CLI keypair JSON (64 bytes). Never commit it.
- `MCP_PER_CALL_CAP_ATOMIC` (default 100000 = 0.10 USDC), `MCP_SESSION_CAP_ATOMIC` (default 1000000 = 1 USDC).
- `MCP_ALLOW_LOCAL=1`: allows http and localhost endpoints for local testing. Off by default.
- `CITY_URL`: city server for `city_telemetry` (default http://localhost:3001).
- `MCP_DEVNET_RPC`: devnet RPC for `wallet_status` (default https://api.devnet.solana.com).
- `KORA_RPC_URL`: optional devnet Kora JSON-RPC endpoint. When set, `lease_plot` uses Kora's fee payer and sends the user-signed transaction with `signAndSendTransaction`; the wallet does not need SOL for its network fee.
- `MCP_REGISTRY_PATH`: optional override for the registry file.

Run: `pnpm install && pnpm build && node dist/index.js` (stdio transport).

## Kora and x402 notes

`KORA_RPC_URL` sponsors only the MCP's direct on-chain lease transactions. x402 service payments continue to use the configured wallet as their fee payer. In `@x402/svm` 2.32.0, `registerExactSvmScheme` accepts a payment signer and networks, but no custom fee-payer or transaction-submit hook. Routing it through Kora would require replacing the x402 client's signed-payment transaction flow and could invalidate the exact-payment protocol checks. The Kora x402 example uses Kora on the facilitator side, not as a drop-in client fee payer.

## Fund a devnet wallet (Solana CLI)

Use a separate devnet wallet for the agent. Do not reuse a wallet that holds mainnet funds.

1. **Create the keypair.** Pick a new file path so you do not overwrite an existing wallet:
   ```bash
   solana-keygen new --outfile ~/.config/solana/stoafront-devnet.json
   ```
   The command prints the public address. The file is the private key: keep it on this machine and never paste it into a chat or a log.

2. **Point the MCP server at it.** Set the variable in your MCP config, then restart the server:
   ```bash
   export MCP_DEVNET_KEYPAIR="$HOME/.config/solana/stoafront-devnet.json"
   ```

3. **Get devnet SOL.** Use the address from step 1. Pass `--url devnet` so your CLI default stays unchanged:
   ```bash
   solana airdrop 2 <ADDRESS> --url devnet
   ```
   Devnet airdrops are rate limited. If one fails, wait a few minutes and try again, or use a web faucet.

4. **Get devnet USDC.** `solana airdrop` gives SOL only. Get devnet USDC from a USDC devnet faucet, sent to the same address.

5. **Check the balance.** Ask the agent to call `wallet_status`. It shows SOL and USDC on devnet.

If `wallet_status` reports "no readable devnet wallet", check that `MCP_DEVNET_KEYPAIR` points to the file from step 1.
