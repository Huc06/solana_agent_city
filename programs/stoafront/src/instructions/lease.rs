use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

use crate::{
    constants::*,
    error::StoafrontError,
    events::PlotLeased,
    state::Plot,
    validate_length,
};

#[derive(Accounts)]
pub struct Lease<'info> {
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

pub fn handle_lease(
    ctx: Context<Lease>,
    days: u32,
    name: String,
    endpoint: String,
    price_per_call: u64,
    pay_to: Pubkey,
) -> Result<()> {
    require!((1..=MAX_LEASE_DAYS).contains(&days), StoafrontError::InvalidDays);
    validate_length(&name, MAX_NAME_BYTES)?;
    validate_length(&endpoint, MAX_ENDPOINT_BYTES)?;

    let now = Clock::get()?.unix_timestamp;
    let plot_key = ctx.accounts.plot.to_account_info().key();
    let plot = &mut ctx.accounts.plot;
    require!(
        plot.tenant == Pubkey::default() || plot.paid_until < now,
        StoafrontError::PlotOccupied
    );

    let rent = RENT_PER_DAY
        .checked_mul(u64::from(days))
        .ok_or(error!(StoafrontError::InvalidDays))?;
    let duration = i64::from(days)
        .checked_mul(SECONDS_PER_DAY)
        .ok_or(error!(StoafrontError::InvalidDays))?;
    let paid_until = now
        .checked_add(duration)
        .ok_or(error!(StoafrontError::InvalidDays))?;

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

    plot.tenant = ctx.accounts.tenant.key();
    plot.pay_to = pay_to;
    plot.price_per_call = price_per_call;
    plot.paid_until = paid_until;
    plot.name = name;
    plot.endpoint = endpoint;

    emit!(PlotLeased {
        plot_id: plot.plot_id,
        plot: plot_key,
        tenant: plot.tenant,
        pay_to,
        price_per_call,
        paid_until,
        rent_paid: rent,
    });
    Ok(())
}
