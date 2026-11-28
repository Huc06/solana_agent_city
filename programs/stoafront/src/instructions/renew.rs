use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

use crate::{
    constants::*,
    error::StoafrontError,
    events::PlotRenewed,
    state::Plot,
};

#[derive(Accounts)]
pub struct Renew<'info> {
    #[account(mut, seeds = [PLOT_SEED, &plot.plot_id.to_le_bytes()], bump = plot.bump)]
    pub plot: Account<'info, Plot>,
    #[account(mut)]
    pub tenant: Signer<'info>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = tenant,
        token::token_program = token_program
    )]
    pub tenant_usdc: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::token_program = token_program,
        constraint = treasury_usdc.owner == TREASURY_OWNER @ StoafrontError::InvalidTreasury,
        constraint = treasury_usdc.key() != tenant_usdc.key() @ StoafrontError::DuplicateTokenAccounts,
    )]
    pub treasury_usdc: InterfaceAccount<'info, TokenAccount>,
    #[account(constraint = accepted_usdc_mint(usdc_mint.key()) @ StoafrontError::InvalidUsdcMint)]
    pub usdc_mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
}

pub fn handle_renew(ctx: Context<Renew>, days: u32) -> Result<()> {
    require!((1..=MAX_LEASE_DAYS).contains(&days), StoafrontError::InvalidDays);

    let now = Clock::get()?.unix_timestamp;
    let plot_key = ctx.accounts.plot.to_account_info().key();
    let plot = &mut ctx.accounts.plot;
    require_keys_eq!(plot.tenant, ctx.accounts.tenant.key(), StoafrontError::NotTenant);
    require!(plot.paid_until >= now, StoafrontError::LeaseExpired);

    let rent = RENT_PER_DAY
        .checked_mul(u64::from(days))
        .ok_or(error!(StoafrontError::InvalidDays))?;
    let duration = i64::from(days)
        .checked_mul(SECONDS_PER_DAY)
        .ok_or(error!(StoafrontError::InvalidDays))?;
    let paid_until = plot
        .paid_until
        .checked_add(duration)
        .ok_or(error!(StoafrontError::InvalidDays))?;
    let maximum_paid_until = now
        .checked_add(
            i64::from(MAX_LEASE_DAYS)
                .checked_mul(SECONDS_PER_DAY)
                .ok_or(error!(StoafrontError::InvalidDays))?,
        )
        .ok_or(error!(StoafrontError::InvalidDays))?;
    require!(paid_until <= maximum_paid_until, StoafrontError::InvalidDays);

    token_interface::transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.tenant_usdc.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.treasury_usdc.to_account_info(),
                authority: ctx.accounts.tenant.to_account_info(),
            },
        ),
        rent,
        ctx.accounts.usdc_mint.decimals,
    )?;

    plot.paid_until = paid_until;

    emit!(PlotRenewed {
        plot_id: plot.plot_id,
        plot: plot_key,
        tenant: plot.tenant,
        paid_until,
        rent_paid: rent,
    });
    Ok(())
}
