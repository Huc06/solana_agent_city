//! Every way a call ends. Each closes the call account (rent back to whoever paid it), so a
//! call can end only once (invariant 5), and each state has an exit that anyone can trigger
//! once its deadline passes (invariant 6).

use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::{
    constants::*,
    error::StoafrontError,
    escrow::{add, assert_solvent, fee_for, pay_from_vault, release_call},
    events::{CallClosed, CallOutcome},
    state::{CallStatus, SellerLedger, ServiceCall},
};

#[derive(Accounts)]
pub struct PayoutCall<'info> {
    #[account(
        mut,
        seeds = [LEDGER_SEED, ledger.plot.as_ref(), ledger.tenant.as_ref()],
        bump = ledger.bump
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
    #[account(
        mut,
        close = rent_payer,
        has_one = ledger,
        has_one = rent_payer,
        seeds = [CALL_SEED, ledger.key().as_ref(), call.buyer.as_ref(), &call.nonce.to_le_bytes()],
        bump = call.bump
    )]
    pub call: Box<Account<'info, ServiceCall>>,
    /// CHECK: must equal `call.rent_payer` (has_one); only receives the closed call's rent.
    #[account(mut)]
    pub rent_payer: UncheckedAccount<'info>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::token_program = token_program,
        constraint = seller_usdc.owner == call.pay_to @ StoafrontError::WrongTokenOwner,
        constraint = seller_usdc.key() != vault.key() @ StoafrontError::DuplicateTokenAccounts
    )]
    pub seller_usdc: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::token_program = token_program,
        constraint = treasury_usdc.owner == TREASURY_OWNER @ StoafrontError::InvalidTreasury,
        constraint = treasury_usdc.key() != vault.key() @ StoafrontError::DuplicateTokenAccounts
    )]
    pub treasury_usdc: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(constraint = accepted_usdc_mint(usdc_mint.key()) @ StoafrontError::InvalidUsdcMint)]
    pub usdc_mint: Box<InterfaceAccount<'info, Mint>>,
    /// Buyer for `accept`, arbiter for `resolve_for_seller`, anyone for `settle_after_window`.
    pub authority: Signer<'info>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct RefundCall<'info> {
    #[account(
        mut,
        seeds = [LEDGER_SEED, ledger.plot.as_ref(), ledger.tenant.as_ref()],
        bump = ledger.bump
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
    #[account(
        mut,
        close = rent_payer,
        has_one = ledger,
        has_one = rent_payer,
        seeds = [CALL_SEED, ledger.key().as_ref(), call.buyer.as_ref(), &call.nonce.to_le_bytes()],
        bump = call.bump
    )]
    pub call: Box<Account<'info, ServiceCall>>,
    /// CHECK: must equal `call.rent_payer` (has_one); only receives the closed call's rent.
    #[account(mut)]
    pub rent_payer: UncheckedAccount<'info>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::token_program = token_program,
        constraint = buyer_usdc.owner == call.buyer @ StoafrontError::WrongTokenOwner,
        constraint = buyer_usdc.key() != vault.key() @ StoafrontError::DuplicateTokenAccounts
    )]
    pub buyer_usdc: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(constraint = accepted_usdc_mint(usdc_mint.key()) @ StoafrontError::InvalidUsdcMint)]
    pub usdc_mint: Box<InterfaceAccount<'info, Mint>>,
    /// Arbiter for `resolve_for_buyer`, anyone for the two timeouts.
    pub authority: Signer<'info>,
    pub token_program: Interface<'info, TokenInterface>,
}

/// The buyer accepts a delivered result. Pays the seller now.
pub fn handle_accept(ctx: Context<PayoutCall>) -> Result<()> {
    let call = &ctx.accounts.call;
    require_keys_eq!(ctx.accounts.authority.key(), call.buyer, StoafrontError::NotBuyer);
    require!(call.status == CallStatus::Delivered, StoafrontError::WrongCallStatus);
    payout(ctx, CallOutcome::Accepted)
}

/// Anyone settles a delivered call that nobody disputed in time.
pub fn handle_settle_after_window(ctx: Context<PayoutCall>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let call = &ctx.accounts.call;
    require!(call.status == CallStatus::Delivered, StoafrontError::WrongCallStatus);
    require!(now > call.deadline, StoafrontError::TooEarly);
    payout(ctx, CallOutcome::SettledAfterWindow)
}

/// The arbiter rules a dispute for the seller, inside the ruling window.
pub fn handle_resolve_for_seller(ctx: Context<PayoutCall>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let call = &ctx.accounts.call;
    require_keys_eq!(ctx.accounts.authority.key(), ARBITER, StoafrontError::NotArbiter);
    require!(call.status == CallStatus::Disputed, StoafrontError::WrongCallStatus);
    require!(now <= call.deadline, StoafrontError::WindowClosed);
    payout(ctx, CallOutcome::ResolvedForSeller)
}

/// Anyone refunds a call the seller did not deliver in time. No slash: the seller's record
/// shows the refund.
pub fn handle_refund_expired(ctx: Context<RefundCall>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let call = &ctx.accounts.call;
    require!(call.status == CallStatus::Open, StoafrontError::WrongCallStatus);
    require!(now > call.deliver_by, StoafrontError::TooEarly);
    refund(ctx, CallOutcome::RefundedExpired)
}

/// The arbiter rules a dispute for the buyer: full refund, plus the bond this call locked.
pub fn handle_resolve_for_buyer(ctx: Context<RefundCall>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let call = &ctx.accounts.call;
    require_keys_eq!(ctx.accounts.authority.key(), ARBITER, StoafrontError::NotArbiter);
    require!(call.status == CallStatus::Disputed, StoafrontError::WrongCallStatus);
    require!(now <= call.deadline, StoafrontError::WindowClosed);
    refund(ctx, CallOutcome::ResolvedForBuyer)
}

/// Anyone refunds a dispute the arbiter left unresolved. No slash, since nobody ruled.
pub fn handle_refund_unresolved(ctx: Context<RefundCall>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let call = &ctx.accounts.call;
    require!(call.status == CallStatus::Disputed, StoafrontError::WrongCallStatus);
    require!(now > call.deadline, StoafrontError::TooEarly);
    refund(ctx, CallOutcome::RefundedUnresolved)
}

fn payout(ctx: Context<PayoutCall>, outcome: CallOutcome) -> Result<()> {
    let amount = ctx.accounts.call.amount;
    let fee = fee_for(amount, ctx.accounts.call.fee_bps)?;
    let to_seller = amount.checked_sub(fee).ok_or(error!(StoafrontError::MathOverflow))?;

    pay_from_vault(
        &ctx.accounts.token_program,
        &ctx.accounts.vault,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.seller_usdc,
        &ctx.accounts.ledger,
        to_seller,
    )?;
    pay_from_vault(
        &ctx.accounts.token_program,
        &ctx.accounts.vault,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.treasury_usdc,
        &ctx.accounts.ledger,
        fee,
    )?;

    let ledger = &mut ctx.accounts.ledger;
    release_call(ledger, amount)?;
    ledger.settled_calls = add(ledger.settled_calls, 1)?;
    ledger.settled_volume = add(ledger.settled_volume, amount)?;
    if outcome == CallOutcome::ResolvedForSeller {
        ledger.disputes_won = add(ledger.disputes_won, 1)?;
    }

    emit!(CallClosed {
        ledger: ledger.key(),
        call: ctx.accounts.call.key(),
        outcome,
        to_seller,
        fee,
        to_buyer: 0,
        slashed: 0,
    });
    assert_solvent(&mut ctx.accounts.vault, &ctx.accounts.ledger)
}

fn refund(ctx: Context<RefundCall>, outcome: CallOutcome) -> Result<()> {
    let amount = ctx.accounts.call.amount;
    // A lost dispute costs the seller the bond this call locked, paid to the buyer.
    let slashed = if outcome == CallOutcome::ResolvedForBuyer { amount } else { 0 };
    let to_buyer = amount.checked_add(slashed).ok_or(error!(StoafrontError::MathOverflow))?;

    pay_from_vault(
        &ctx.accounts.token_program,
        &ctx.accounts.vault,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.buyer_usdc,
        &ctx.accounts.ledger,
        to_buyer,
    )?;

    let ledger = &mut ctx.accounts.ledger;
    release_call(ledger, amount)?;
    ledger.refunded_calls = add(ledger.refunded_calls, 1)?;
    if slashed > 0 {
        ledger.bond = ledger.bond.checked_sub(slashed).ok_or(error!(StoafrontError::MathOverflow))?;
        ledger.disputes_lost = add(ledger.disputes_lost, 1)?;
        ledger.slashed_total = add(ledger.slashed_total, slashed)?;
    }

    emit!(CallClosed {
        ledger: ledger.key(),
        call: ctx.accounts.call.key(),
        outcome,
        to_seller: 0,
        fee: 0,
        to_buyer,
        slashed,
    });
    assert_solvent(&mut ctx.accounts.vault, &ctx.accounts.ledger)
}
