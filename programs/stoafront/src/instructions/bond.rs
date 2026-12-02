use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

use crate::{
    constants::*,
    error::StoafrontError,
    escrow::{add, assert_solvent, pay_from_vault},
    events::BondChanged,
    state::SellerLedger,
};

#[derive(Accounts)]
pub struct MoveBond<'info> {
    #[account(
        mut,
        seeds = [LEDGER_SEED, ledger.plot.as_ref(), ledger.tenant.as_ref()],
        bump = ledger.bump,
        has_one = tenant @ StoafrontError::NotTenant
    )]
    pub ledger: Box<Account<'info, SellerLedger>>,
    #[account(
        mut,
        seeds = [VAULT_SEED, ledger.key().as_ref()],
        bump = ledger.vault_bump,
        token::mint = usdc_mint,
        token::authority = ledger,
        token::token_program = token_program
    )]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub tenant: Signer<'info>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = tenant,
        token::token_program = token_program,
        constraint = tenant_usdc.key() != vault.key() @ StoafrontError::DuplicateTokenAccounts
    )]
    pub tenant_usdc: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(constraint = accepted_usdc_mint(usdc_mint.key()) @ StoafrontError::InvalidUsdcMint)]
    pub usdc_mint: Box<InterfaceAccount<'info, Mint>>,
    pub token_program: Interface<'info, TokenInterface>,
}

/// The seller adds collateral. Each open call locks bond equal to its price.
pub fn handle_post_bond(ctx: Context<MoveBond>, amount: u64) -> Result<()> {
    require!(amount > 0, StoafrontError::ZeroAmount);
    token_interface::transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.tenant_usdc.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.tenant.to_account_info(),
            },
        ),
        amount,
        ctx.accounts.usdc_mint.decimals,
    )?;
    let ledger = &mut ctx.accounts.ledger;
    ledger.bond = add(ledger.bond, amount)?;
    let delta = i64::try_from(amount).map_err(|_| error!(StoafrontError::MathOverflow))?;
    emit!(BondChanged { ledger: ledger.key(), bond: ledger.bond, delta });
    assert_solvent(&mut ctx.accounts.vault, &ctx.accounts.ledger)
}

/// Invariant 4: only the free part of the bond (not backing an open call) can leave.
pub fn handle_withdraw_bond(ctx: Context<MoveBond>, amount: u64) -> Result<()> {
    require!(amount > 0, StoafrontError::ZeroAmount);
    let ledger = &ctx.accounts.ledger;
    let free = ledger
        .bond
        .checked_sub(ledger.bond_locked)
        .ok_or(error!(StoafrontError::MathOverflow))?;
    require!(amount <= free, StoafrontError::BondLocked);

    pay_from_vault(
        &ctx.accounts.token_program,
        &ctx.accounts.vault,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.tenant_usdc,
        &ctx.accounts.ledger,
        amount,
    )?;
    let ledger = &mut ctx.accounts.ledger;
    ledger.bond = ledger
        .bond
        .checked_sub(amount)
        .ok_or(error!(StoafrontError::MathOverflow))?;
    let delta = -i64::try_from(amount).map_err(|_| error!(StoafrontError::MathOverflow))?;
    emit!(BondChanged { ledger: ledger.key(), bond: ledger.bond, delta });
    assert_solvent(&mut ctx.accounts.vault, &ctx.accounts.ledger)
}
