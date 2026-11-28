# Solana Agent City design contract

How the city's interface looks and behaves. The city is the stage, so the 2D interface floats over it in a few panels and gets out of the way. The tokens are HeroUI v3's dark-theme values. The one accent is Solana green.

## Principles

- **The city first.** Panels float at the edges. Controls start collapsed, and side panels fold away when the controls open, so panels never overlap each other or the city's center.
- **Say what is real.** Show only what the chain records: plots, prices, payout wallets, purchases with their signatures. Label anything simulated or demo.
- **One accent.** Solana green is used only for primary actions and money amounts. Success and warning colors are used only for verification status, always with a text label.
- **Sentence case.** Headings and labels are in sentence case, not all caps. Numbers use tabular figures.

## Tokens (`city/src/client/styles.css`, `:root`)

| Token | Value | Use |
|---|---|---|
| `--hx-surface` | `oklch(0.2103 0.0059 285.89 / 0.9)` | Floating panels |
| `--hx-surface-2` | `oklch(0.257 0.0037 286.14 / 0.9)` | Nested rows, code, receipts |
| `--hx-border`, `--hx-separator` | `oklch(0.32 …)`, `oklch(0.28 …)` | Panel edges, row dividers |
| `--hx-fg`, `--hx-muted` | `oklch(0.9911 0 0)`, `oklch(0.705 0.015 286.067)` | Primary and supporting text |
| `--hx-accent` | `#14f195` | Primary actions, amounts, focus ring |
| `--hx-success`, `--hx-warning` | HeroUI success and warning | *Verified* and *Not verified* chips |
| `--hx-radius`, `-xl`, `-2xl` | 8, 12, 16 px | Small controls; buttons, rows, code; panels |
| `--hx-shadow-overlay` | inset hairline plus a soft drop | Every floating panel |

Spacing follows a 4 px rhythm. Panels use 16 px padding and sit 24 px from the viewport edges.

## Components

| Component | File | Notes |
|---|---|---|
| Header | `App.tsx` (`.hud-header`) | Name, one-line tagline, live status, plots leased, *Connect your agent* (primary), wallet |
| How Solana Agent City works | `hud/HowItWorks.tsx` | Three steps, each tied to code. Folds to a pill on phones and when the controls open |
| Sellers panel | `hud/ServiceCallPanel.tsx` | Header with Hide/Show, then sellers with *Plot n* and *Verified* chips and a *Try* button. Purchases on chain appear as receipts; each row opens its transaction |
| City controls | `App.tsx` (`.dock-panel`) | Districts, next free plot, replay intro. Nothing decorative |
| Hover label | `App.tsx` (`.hover-label`), `scene/hoverStore.ts` | The plot number, the name, and *Leased* or *For lease* for the building under the pointer |
| Purchase toast | `App.tsx` (`.purchase-toast`) | A new on-chain purchase pulses its building and shows the amount, the seller, *Show in city* and *View tx* |
| Legend | `hud/HowItWorks.tsx` (`.how-legend`) | What lit signs, "For lease" signs and walking people mean |
| Plot panel | `hud/PropertyPanel.tsx`, `hud/PlotOnchain.tsx` | The plot as the program records it, and *Lease with wallet* |
| Connect page | `public/connect.html` | Two steps: one command, one prompt. Same tokens |

## Accessibility

- Every control has a visible 2 px accent focus ring and a text label. Touch targets are at least 32 px.
- Status never relies on color alone; chips always carry text.
- Panels scroll without a visible scrollbar, and content stays reachable with the wheel, touch and keyboard.
- Motion is limited to the 3D scene. The interface respects `prefers-reduced-motion`.
