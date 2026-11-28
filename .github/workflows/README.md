# Workflows

| Workflow | Purpose | Trigger |
|---|---|---|
| `ci.yml` (CI) | Per-area checks, run only when that area changes. The `ci` job is the required check. | Pull requests, pushes to `main` |
| `deploy.yml` (Deploy) | Deploys to Railway the services whose files changed since the last successful deploy: `city/` → `city`, `mcp/examples/sellers-hcmc/` → `sellers`, `infra/kora/` → `kora` (built from upstream Kora at a pinned commit plus our config). Needs the `RAILWAY_TOKEN` secret, a Railway project token for `stoafront` / `production`. | CI succeeds on a push to `main`; manual, with a service choice |
| `anchor-build.yml` | Builds the Stoafront Anchor program with Anchor 1.2.2 and keeps `stoafront.so` as an artifact. No secrets; deploys run from a maintainer machine. | Pushes that touch `programs/`, `Anchor.toml` or `Cargo.toml`; manual |

## CI jobs

| Job | Runs when | Checks | Same check on a development machine |
|---|---|---|---|
| `city` | `city/**` or `mcp/src/**` changes | Typecheck, the browser lease encoder against the MCP encoder, Vite build | `cd mcp && pnpm install && cd ../city && pnpm install && pnpm lint && pnpm test:wallet-lease && pnpm build` |
| `mcp` | `mcp/**` or `city/public/mcp/**` changes | Typecheck; the bundle the city serves (`city/public/mcp/stoafront-mcp.mjs`) matches a fresh build of `mcp/src` | `cd mcp && pnpm install && pnpm check && pnpm bundle` |
| `web`, `server` | `web/**`, `server/**` changes | Prior work (Aquahab): typecheck, lint, tests | `cd web && pnpm check`, `cd server && pnpm check` |

After changing `mcp/src`, rebuild the served file: `cd mcp && pnpm bundle && cp dist-bundle/stoafront-mcp.mjs ../city/public/mcp/`.

## Required check

The branch ruleset for `main` requires the `ci` job from `ci.yml`. Per-area jobs are skipped when their area did not change. The gate job still reports the result, and it fails if change detection itself fails.

## Deploys

Merging to `main` runs CI; when CI passes, `deploy.yml` runs `railway up --ci` for each changed service and fails if the Railway build fails. To redeploy by hand, run the Deploy workflow from the Actions tab and pick a service. The `storefront` service on Railway is an old demo and is not deployed by this workflow.
