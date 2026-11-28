use anchor_lang::prelude::*;

use crate::{constants::PLOT_SEED, error::StoafrontError, events::PlotVacated, state::Plot};

#[derive(Accounts)]
pub struct Vacate<'info> {
    #[account(mut, seeds = [PLOT_SEED, &plot.plot_id.to_le_bytes()], bump = plot.bump)]
    pub plot: Account<'info, Plot>,
    pub authority: Signer<'info>,
}

/// The tenant can vacate at any time. Anyone can reclaim the plot once the lease has expired.
pub fn handle_vacate(ctx: Context<Vacate>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let plot_key = ctx.accounts.plot.to_account_info().key();
    let plot = &mut ctx.accounts.plot;
    let is_tenant = plot.tenant == ctx.accounts.authority.key();
    require!(is_tenant || now > plot.paid_until, StoafrontError::NotExpired);

    plot.tenant = Pubkey::default();
    plot.paid_until = 0;

    emit!(PlotVacated {
        plot_id: plot.plot_id,
        plot: plot_key,
        by: ctx.accounts.authority.key(),
    });
    Ok(())
}
