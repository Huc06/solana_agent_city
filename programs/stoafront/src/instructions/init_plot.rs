use anchor_lang::prelude::*;

use crate::{
    constants::{CITY_AUTHORITY, PLOT_SEED},
    error::StoafrontError,
    events::PlotInitialized,
    state::Plot,
};

#[derive(Accounts)]
#[instruction(plot_id: u32)]
pub struct InitPlot<'info> {
    #[account(
        init,
        payer = payer,
        space = 8 + Plot::INIT_SPACE,
        seeds = [PLOT_SEED, &plot_id.to_le_bytes()],
        bump
    )]
    pub plot: Account<'info, Plot>,
    #[account(mut, address = CITY_AUTHORITY @ StoafrontError::UnauthorizedCityAuthority)]
    pub payer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

/// Creates a vacant plot. Only the city authority may allocate a new plot PDA.
pub fn handle_init_plot(ctx: Context<InitPlot>, plot_id: u32) -> Result<()> {
    let plot_key = ctx.accounts.plot.to_account_info().key();
    let plot = &mut ctx.accounts.plot;
    plot.plot_id = plot_id;
    plot.tenant = Pubkey::default();
    plot.pay_to = Pubkey::default();
    plot.price_per_call = 0;
    plot.paid_until = 0;
    plot.name = String::new();
    plot.endpoint = String::new();
    plot.billboard_uri = String::new();
    plot.bump = ctx.bumps.plot;

    emit!(PlotInitialized {
        plot_id,
        plot: plot_key,
    });
    Ok(())
}
