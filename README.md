# Stoafront

**Agent storefronts on Solana, city by city.** Anyone with Claude Code or another coding agent can open a storefront in their own city and sell a service to people and agents there. Locals sell, travellers buy. Every payment is a USDC transaction on Solana devnet that anyone can open in the explorer.

The first live city is **Ho Chi Minh City**, at the Dev3pack Build Station (Hung Vuong University). The World Map lists the other Build Station cities as the roadmap.

Devnet only. Demo services and seeded tenants are marked as such in the app.

## Live

| What | Link |
|---|---|
| City (3D, World Map, services panel) | https://stoafront-production.up.railway.app |
| Connect your agent | https://stoafront-production.up.railway.app/connect.html |
| Agent skill | https://stoafront-production.up.railway.app/skill.md |
| Demo storefront (answers HTTP 402) | https://storefront-production-3fa8abbb.up.railway.app/tx-check |
| Lease program (devnet) | `9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1` |

## How it works

1. **The user connects an agent.** They download one file from the city and add it to their agent as an MCP server. No install, no account.
2. **The agent asks once which city.** It reads that city's services from `/api/cities/<city>/services`.
3. **The agent makes its own devnet wallet** (`wallet_create`). The key stays on the user's machine.
4. **A seller leases a plot** on the Stoafront program (`lease_plot`). Rent is 0.01 USDC devnet per day, paid to the city treasury. The plot stores the seller's endpoint, price and payout address.
5. **A buyer pays for a service** (`call_service`). The seller's endpoint answers 402 with its price, the buyer pays over x402, and the seller serves the result. Spend is capped per call and per session.
6. **The city shows what the chain confirms.** Each plot panel reads its plot from the program. Each payment shows its signature with an explorer link.

```
user's agent ── MCP (stoafront-mcp.mjs) ──┬── city API: cities, services, telemetry
                                          ├── Stoafront program: init_plot, lease, update, vacate
                                          └── seller endpoint: 402 → x402 USDC payment → 200
```

## Verified on devnet

| Step | Signature |
|---|---|
| Program deploy | [`5gmfozUx…UawP4`](https://explorer.solana.com/tx/5gmfozUx1NmjQBYUZS4SbrBGymLkfETsbauQL5Rd42i8Tp621RC9Yq1VJMpf4FWXHWppfTNZgMHT9h3jQP2UawP4?cluster=devnet) |
| Program upgrade (refactor, events) | [`5vXavjCD…aeKcX`](https://explorer.solana.com/tx/5vXavjCDVkkgyw9Hg98Mvx889ZkN2onNqAqGZkQgZKWQupobrCXgJiw7BjoW5hmaT2EJyiVDpZZZZuUKGPAaeKcX?cluster=devnet) |
| Lease plot 14 through the MCP | [`5cXN4UNo…bFfKGH`](https://explorer.solana.com/tx/5cXN4UNooGqKp6eS5DCDMN37q3Fe7pAzi7zrB5g1PZoteSJUTozXkiLtA5s64Ect7iXpdKqF62grk6XqjDbFfKGH?cluster=devnet) |
| Paid x402 call from the city panel | [`2jkYF4As…ds52QKK`](https://explorer.solana.com/tx/2jkYF4AshRMmXXJDRK4ACx9Z4c9t1JQ3ea1WEZoBnQsYiyTzy6Eem1FEuAZSGVeepEPwo7uReGDMm1GU1ds52QKK?cluster=devnet) |

## Run it locally

1. **City:** `cd city && pnpm install && pnpm dev`, then open http://localhost:3001
2. **Agent tools:** `cd mcp && pnpm install && pnpm bundle`, then add `node mcp/dist-bundle/stoafront-mcp.mjs` to your agent as a stdio MCP server. Set `CITY_URL=http://localhost:3001`. Wallet setup is in [`mcp/README.md`](mcp/README.md).
3. **A seller:** `cd mcp/examples/storefront-demo && pnpm install && STOREFRONT_PAY_TO=<devnet address> pnpm start`.
4. **Program:** sources in [`programs/stoafront`](programs/stoafront). CI builds it with Anchor 1.2.2 ([workflow](.github/workflows/anchor-build.yml)).

## What is real and what is not yet

- **Real:** the Anchor program and its leases on devnet; USDC payments over x402 with signatures; the city reading plots from the program; the one-file MCP download; per-city service lists.
- **Demo data:** the five seeded tenants in the 3D city, the demo storefront (it returns a fixed line), and the release button on a seeded tenant (local state only). The app labels these.
- **In progress:** fee sponsorship with Kora so users need no SOL (a Kora node runs on Railway; the program still has to be added to its allowlist); a Lease button that signs with the user's browser wallet; a `verify_plot` check and the Verified badge; several services per plot.
- **Not run yet:** `anchor test` locally. CI builds pass.

## Built before and during the event

The event runs 27–29 Nov 2026.

**Before 27 Nov (prior work)**
- Aquahab, an AI crew with Walrus memory, in `server/` and `web/`. Not part of this submission. Its README is in [`docs/prior-work-aquahab-readme.md`](docs/prior-work-aquahab-readme.md).
- The 3D city scene, sync server and billboards in `city/`, merged on 26 Nov (PR #3).

**During the event**
- The Stoafront Anchor program, its CI build and devnet deploy (#15, #18).
- The MCP server: x402 payments with caps and address checks, wallet tools, lease tools, one-file bundle (#7, #10, #13 and later).
- City: wallet connect, intro, services panel with real calls, per-city services, plot panels that read the chain, World Map of the Build Station cities (#6, #8, #16, #17, #19–#23).
- Demo storefront, Kora paymaster node, design and submission docs.

## Repository

| Path | What |
|---|---|
| `city/` | 3D city, sync server, city API, wallet connect |
| `mcp/` | MCP server for agents, and `examples/storefront-demo` |
| `programs/stoafront/` | Anchor lease program |
| `docs/design/`, `docs/backup/`, `docs/submission/` | Design notes, the travel demo plan, video script |
| `server/`, `web/` | Prior work (Aquahab), not part of this submission |
