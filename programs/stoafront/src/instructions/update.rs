use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::StoafrontError,
    events::PlotUpdated,
    state::Plot,
    validate_length,
};

#[derive(Accounts)]
pub struct UpdatePlot<'info> {
    #[account(mut, seeds = [PLOT_SEED, &plot.plot_id.to_le_bytes()], bump = plot.bump)]
    pub plot: Account<'info, Plot>,
    pub tenant: Signer<'info>,
}

pub fn handle_update(
    ctx: Context<UpdatePlot>,
    endpoint: String,
    price_per_call: u64,
    billboard_uri: String,
) -> Result<()> {
    validate_length(&endpoint, MAX_ENDPOINT_BYTES)?;
    validate_length(&billboard_uri, MAX_BILLBOARD_URI_BYTES)?;

    let plot_key = ctx.accounts.plot.to_account_info().key();
    let plot = &mut ctx.accounts.plot;
    require_keys_eq!(plot.tenant, ctx.accounts.tenant.key(), StoafrontError::NotTenant);

    plot.endpoint = endpoint;
    plot.price_per_call = price_per_call;
    plot.billboard_uri = billboard_uri;

    emit!(PlotUpdated {
        plot_id: plot.plot_id,
        plot: plot_key,
        price_per_call,
    });
    Ok(())
}
