use anchor_lang::prelude::*;

pub mod constants;
pub mod error;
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
}
