use anchor_lang::prelude::*;

pub mod constants;
pub mod error;
pub mod escrow;
pub mod events;
pub mod instructions;
pub mod state;

pub use constants::*;
pub use error::StoafrontError;
pub use instructions::*;
pub use state::*;

declare_id!("9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1");

/// Shared length check for user-supplied strings.
pub fn validate_length(value: &str, maximum: usize) -> Result<()> {
    require!(value.as_bytes().len() <= maximum, StoafrontError::StringTooLong);
    Ok(())
}

#[program]
pub mod stoafront {
    use super::*;

    /// Creates a vacant plot.
    pub fn init_plot(ctx: Context<InitPlot>, plot_id: u32) -> Result<()> {
        instructions::init_plot::handle_init_plot(ctx, plot_id)
    }

    /// Leases an unoccupied or expired plot and charges its rent in devnet USDC to the treasury.
    pub fn lease(
        ctx: Context<Lease>,
        days: u32,
        name: String,
        endpoint: String,
        price_per_call: u64,
        pay_to: Pubkey,
    ) -> Result<()> {
        instructions::lease::handle_lease(ctx, days, name, endpoint, price_per_call, pay_to)
    }

    /// Extends a live lease from its current expiration and charges rent in devnet USDC.
    pub fn renew(ctx: Context<Renew>, days: u32) -> Result<()> {
        instructions::renew::handle_renew(ctx, days)
    }

    /// Updates the endpoint, price and billboard. Only the current tenant may call it.
    pub fn update(
        ctx: Context<UpdatePlot>,
        endpoint: String,
        price_per_call: u64,
        billboard_uri: String,
    ) -> Result<()> {
        instructions::update::handle_update(ctx, endpoint, price_per_call, billboard_uri)
    }

    /// Vacates a plot. The tenant can do it any time; anyone after the lease expires.
    pub fn vacate(ctx: Context<Vacate>) -> Result<()> {
        instructions::vacate::handle_vacate(ctx)
    }

    // ---- Escrowed service calls. Invariants are numbered in docs/design/escrow.md. ----

    /// Opens the tenant's escrow book and vault on this plot.
    pub fn open_ledger(ctx: Context<OpenLedger>) -> Result<()> {
        instructions::open_ledger::handle_open_ledger(ctx)
    }

    /// Adds seller collateral to the vault.
    pub fn post_bond(ctx: Context<MoveBond>, amount: u64) -> Result<()> {
        instructions::bond::handle_post_bond(ctx, amount)
    }

    /// Withdraws seller collateral that no open call is using.
    pub fn withdraw_bond(ctx: Context<MoveBond>, amount: u64) -> Result<()> {
        instructions::bond::handle_withdraw_bond(ctx, amount)
    }

    /// A buyer pays the plot's price into the vault and opens a call.
    pub fn open_call(ctx: Context<OpenCall>, args: OpenCallArgs) -> Result<()> {
        instructions::open_call::handle_open_call(ctx, args)
    }

    /// The seller commits to a result hash.
    pub fn deliver(ctx: Context<Deliver>, result_hash: [u8; 32]) -> Result<()> {
        instructions::deliver::handle_deliver(ctx, result_hash)
    }

    /// The buyer contests a delivered result inside the challenge window.
    pub fn dispute(ctx: Context<Dispute>, evidence_hash: [u8; 32]) -> Result<()> {
        instructions::deliver::handle_dispute(ctx, evidence_hash)
    }

    /// The buyer accepts a delivered result; the seller is paid.
    pub fn accept(ctx: Context<PayoutCall>) -> Result<()> {
        instructions::close_call::handle_accept(ctx)
    }

    /// Anyone pays the seller once the challenge window has passed without a dispute.
    pub fn settle_after_window(ctx: Context<PayoutCall>) -> Result<()> {
        instructions::close_call::handle_settle_after_window(ctx)
    }

    /// Anyone refunds the buyer when the seller missed the delivery deadline.
    pub fn refund_expired(ctx: Context<RefundCall>) -> Result<()> {
        instructions::close_call::handle_refund_expired(ctx)
    }

    /// The arbiter rules for the buyer: refund plus the slashed bond.
    pub fn resolve_for_buyer(ctx: Context<RefundCall>) -> Result<()> {
        instructions::close_call::handle_resolve_for_buyer(ctx)
    }

    /// The arbiter rules for the seller: the seller is paid.
    pub fn resolve_for_seller(ctx: Context<PayoutCall>) -> Result<()> {
        instructions::close_call::handle_resolve_for_seller(ctx)
    }

    /// Anyone refunds the buyer when the arbiter did not rule in time.
    pub fn refund_unresolved(ctx: Context<RefundCall>) -> Result<()> {
        instructions::close_call::handle_refund_unresolved(ctx)
    }
}
