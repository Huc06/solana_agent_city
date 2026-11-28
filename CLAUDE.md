# CLAUDE.md

Solana Agent City: agent storefronts on Solana, city by city. Devnet only. The product overview is in `README.md`, and the design is in `docs/ARCHITECTURE.md`.

## Layout

| Path | What |
|---|---|
| `programs/stoafront/` | Anchor program (lease registry). Program id `9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1` |
| `mcp/` | MCP server for coding agents (wallet, starter USDC, lease, x402 payments with caps) |
| `city/` | 3D city (Vite + React Three Fiber), city API, faucet, plot verifier |
| `mcp/examples/sellers-hcmc/` | Three demo sellers (x402 endpoints) |
| `infra/kora/` | Kora paymaster config |
| `tests/` | Anchor integration tests for the program |
| `DESIGN.md` | Interface tokens and components (HeroUI v3 dark values, one accent) |

## Commands

```bash
cd city && pnpm install && pnpm --dir ../mcp install   # the city's tests import mcp/src
cd city && pnpm lint && pnpm test:wallet-lease && pnpm build
cd city && pnpm dev                                    # http://localhost:3001
cd mcp && pnpm check && pnpm bundle
anchor build                                            # Anchor 1.2.2; CI builds it in anchor-build.yml
node scripts/verify.mjs                                 # checks the README's claims from public devnet state
```

Earlier work by the same team (Aquahab, on Sui/Walrus) lives in its own repo, https://github.com/Huc06/aquahab, and is not part of Solana Agent City.

## Rules

- Devnet only. Never add a mainnet path, and never commit a keypair, `.env` or API key. Keys come from environment variables (`city/.env.example`, `mcp/README.md`).
- The program id must match in `programs/stoafront/src/lib.rs`, `Anchor.toml`, `city/src/client/wallet/stoafrontInstructions.ts` and `README.md`.
- After changing `mcp/src`, rebuild the file the city serves: `cd mcp && pnpm bundle && cp dist-bundle/stoafront-mcp.mjs ../city/public/mcp/`. CI fails if they differ.
- The README states only what runs today. Keep "What is real" and "Not built yet" in step with the code.
- Commit messages say what changed and why. CI (`.github/workflows/ci.yml`) must pass before merge.
