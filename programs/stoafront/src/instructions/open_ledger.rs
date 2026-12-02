use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::{
    constants::*,
    error::StoafrontError,
    events::LedgerOpened,
    state::{Plot, SellerLedger},
};

#[derive(Accounts)]
pub struct OpenLedger<'info> {
    #[account(seeds = [PLOT_SEED, &plot.plot_id.to_le_bytes()], bump = plot.bump)]
    pub plot: Account<'info, Plot>,
    #[account(
        init,
        payer = rent_payer,
        space = 8 + SellerLedger::INIT_SPACE,
        seeds = [LEDGER_SEED, plot.key().as_ref(), tenant.key().as_ref()],
        bump
    )]
    pub ledger: Box<Account<'info, SellerLedger>>,
    #[account(
        init,
        payer = rent_payer,
        seeds = [VAULT_SEED, ledger.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = ledger,
        token::token_program = token_program
    )]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub tenant: Signer<'info>,
    /// Pays the rent for the ledger and vault. Kora's fee payer in production.
    #[account(mut)]
    pub rent_payer: Signer<'info>,
    #[account(constraint = accepted_usdc_mint(usdc_mint.key()) @ StoafrontError::InvalidUsdcMint)]
    pub usdc_mint: Box<InterfaceAccount<'info, Mint>>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

/// Opens the tenant's escrow book on this plot. Only the current tenant of a live lease.
pub fn handle_open_ledger(ctx: Context<OpenLedger>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let plot = &ctx.accounts.plot;
    require_keys_eq!(plot.tenant, ctx.accounts.tenant.key(), StoafrontError::NotTenant);
    require!(plot.paid_until >= now, StoafrontError::LeaseExpired);

    let ledger = &mut ctx.accounts.ledger;
    ledger.plot = plot.key();
    ledger.tenant = ctx.accounts.tenant.key();
    ledger.bump = ctx.bumps.ledger;
    ledger.vault_bump = ctx.bumps.vault;

    emit!(LedgerOpened { plot: ledger.plot, ledger: ledger.key(), tenant: ledger.tenant });
    Ok(())
}
