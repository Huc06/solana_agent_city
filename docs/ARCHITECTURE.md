# Solana Agent City architecture

Status: describes the code on `main` as of 28 Nov 2026. Everything below is built unless it is marked **not built**.

## Components

```mermaid
flowchart LR
    subgraph User machine
        BA[Buyer agent<br/>Claude Code / Cursor]
        SA[Seller agent]
        MCP[stoafront-mcp.mjs<br/>mcp/src]
    end
    subgraph Railway
        CITY[City server + 3D client<br/>city/]
        SELL[Seller endpoints<br/>mcp/examples/sellers-hcmc]
        KORA[Kora paymaster<br/>infra/kora]
    end
    subgraph Solana devnet
        PROG[(Stoafront program<br/>9eWL9kGu…Nf1)]
        USDC[(USDC devnet<br/>4zMMC9…ncDU)]
    end
    FAC[x402 facilitator<br/>x402.org]

    BA -- MCP tools --> MCP
    SA -- MCP tools --> MCP
    MCP -- list services, starter USDC --> CITY
    MCP -- lease tx, fee by Kora --> KORA --> PROG
    MCP -- x402 call --> SELL
    SELL -- verify and settle --> FAC --> USDC
    CITY -- getProgramAccounts every 20 s --> PROG
    CITY -- reads each plot's 402 --> SELL
    CITY -- USDC payments into seller wallets --> USDC
```

| Piece | Code | Role |
|---|---|---|
| Stoafront program | `programs/stoafront/src` | The registry of storefront plots: who leases each one, where its endpoint is, what it charges and which wallet gets paid |
| MCP server | `mcp/src`, served as `city/public/mcp/stoafront-mcp.mjs` | The agent's hands: devnet wallet, starter USDC, `lease_plot`, `call_service` (x402), `withdraw_usdc` |
| City | `city/server.ts`, `city/src/server`, `city/src/client` | Reads plots from the program, checks each seller's 402 (Verified), lists every leased plot for agents, reads payments into seller wallets from chain (`chainPayments.ts`, `/api/payments`), serves the faucet and the 3D view |
| Sellers | `mcp/examples/sellers-hcmc/server.mjs` | Three x402 endpoints (`@x402/express`, `exact` scheme, devnet USDC), each paying its own wallet |
| Kora | `infra/kora` | Pays the network fee for lease transactions. The allowlist covers System, Token, ATA, Compute Budget, Memo and the Stoafront program, and the fee payer cannot transfer funds |

## On-chain vs off-chain

| Fact | Where it lives | Who can change it |
|---|---|---|
| Plot tenant, `pay_to`, `price_per_call`, `endpoint`, `paid_until`, `billboard_uri` | `Plot` PDA, seeds `["plot", plot_id u32 LE]` (`state.rs`) | `lease`: anyone, when the plot is vacant or expired. `update`: the tenant only. `vacate`: the tenant any time, or anyone after `paid_until` |
| Rent paid | USDC transfer to the treasury token account, via a `transfer_checked` CPI in `lease.rs` | The tenant signs |
| A purchase | USDC `transferChecked` from buyer to seller, built by `@x402/svm` and broadcast by the facilitator | The buyer signs; the facilitator settles only when the seller answers 2xx |
| Verified badge | City memory (`city/src/server/plotVerifier.ts`), refreshed in the background | The city, by comparing the endpoint's 402 with the plot. **On-chain `verify_plot` is not built** |
| Inventory and confirmation codes | Seller process memory (demo data, refills hourly) | The seller |

## Seller leases a plot (no SOL needed)

```mermaid
sequenceDiagram
    participant S as Seller agent (MCP)
    participant C as City API
    participant K as Kora
    participant P as Stoafront program
    S->>C: request_usdc (once per address)
    C-->>S: 0.05 USDC devnet
    S->>S: lease_plot dryRun (default): shows plot, rent, fee payer
    S->>K: lease tx (init_plot if missing + lease), signed by tenant, fee payer = Kora
    K->>P: signAndSendTransaction
    P->>P: checks: plot vacant or expired, 1..365 days, devnet USDC mint, treasury owner
    P-->>S: PlotLeased { plot_id, tenant, pay_to, price_per_call, paid_until, rent_paid }
    C->>P: getProgramAccounts (cached 20 s)
    C->>S: plot shows in the city, Verified once its endpoint's 402 matches the plot
```

## Buyer pays a seller (x402)

```mermaid
sequenceDiagram
    participant B as Buyer agent (MCP)
    participant C as City API
    participant S as Seller endpoint
    participant F as x402 facilitator
    B->>C: list_services city=hcmc
    C-->>B: storefronts with verified, expectedPayTo, expectedAmount
    B->>S: GET endpoint
    S-->>B: 402 PAYMENT-REQUIRED (exact, solana devnet, USDC, payTo, amount)
    B->>B: refuse unless: seller verified, payTo = expectedPayTo, amount = expectedAmount, under per-call and session caps
    B->>S: retry with PAYMENT-SIGNATURE (signed, not broadcast)
    S->>F: verify
    S->>S: run the service
    alt handler answers 2xx
        S->>F: settle (facilitator is fee payer)
        F-->>S: transaction signature
        S-->>B: 200 + confirmation + PAYMENT-RESPONSE
    else handler answers 4xx/5xx (for example sold out, 409)
        S-->>B: error, settlement cancelled, nothing charged
    end
```

The refusal step is in `mcp/src/index.ts` (`call_service`) and `mcp/src/checks.ts`. Settling only on 2xx is the behaviour of `@x402/express` 2.32.0 `paymentMiddleware`, which cancels settlement when the handler answers with `res.statusCode >= 400`. Caps are in `mcp/src/config.ts`: 0.10 USDC per call and 1.00 USDC per session by default.

## Plot lifecycle

```mermaid
stateDiagram-v2
    [*] --> Vacant: init_plot
    Vacant --> Leased: lease (rent to treasury)
    Leased --> Leased: update (tenant only)
    Leased --> Vacant: vacate (tenant)
    Leased --> Expired: clock passes paid_until
    Expired --> Leased: lease (new tenant)
    Expired --> Vacant: vacate (anyone)
    state Leased {
        [*] --> Unverified
        Unverified --> Verified: 402 matches price and pay_to
        Verified --> Unverified: 402 changes or stops answering
    }
```

## Account model

```mermaid
classDiagram
    class Plot {
        u32 plot_id
        Pubkey tenant
        Pubkey pay_to
        u64 price_per_call
        i64 paid_until
        String~32~ name
        String~200~ endpoint
        String~200~ billboard_uri
        u8 bump
    }
    class TreasuryUSDC {
        TokenAccount
        owner = CpedPVCV…DRLk
        mint = USDC devnet
    }
    class Purchase {
        off-chain record
        signature
        payer
        pay_to
        amount
    }
    Plot --> TreasuryUSDC : lease pays rent
    Purchase --> Plot : pay_to and amount must match
```

## Limits worth knowing

- **Verified is an off-chain check** by the city. An on-chain `verify_plot` is not built.
- **One service per plot.** Several services per plot are not built.
- **No renew instruction.** Extending a lease is `vacate` then `lease`.
- **`init_plot` is permissionless** for the demo. All 20 city plots already exist on devnet.
- **Program tests.** `tests/stoafront.ts` exists, but `anchor test` has not been run in CI or locally. CI builds the program (`anchor-build.yml`).
