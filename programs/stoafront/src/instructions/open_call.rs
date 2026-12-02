use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

use crate::{
    constants::*,
    error::StoafrontError,
    escrow::{add, assert_solvent},
    events::CallOpened,
    state::{CallStatus, Plot, SellerLedger, ServiceCall},
};

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct OpenCallArgs {
    pub nonce: u64,
    pub request_hash: [u8; 32],
    /// What the buyer read from the plot (or the seller's 402). The call fails if the plot
    /// changed in between, so a seller cannot raise the price or swap the wallet in flight.
    pub expected_price: u64,
    pub expected_pay_to: Pubkey,
    pub deliver_secs: u32,
}

#[derive(Accounts)]
#[instruction(args: OpenCallArgs)]
pub struct OpenCall<'info> {
    #[account(seeds = [PLOT_SEED, &plot.plot_id.to_le_bytes()], bump = plot.bump)]
    pub plot: Account<'info, Plot>,
    /// The book of the plot's current tenant: the seeds use `plot.tenant`, so a book left by
    /// an earlier tenant cannot take new calls.
    #[account(
        mut,
        seeds = [LEDGER_SEED, plot.key().as_ref(), plot.tenant.as_ref()],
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
        init,
        payer = rent_payer,
        space = 8 + ServiceCall::INIT_SPACE,
        seeds = [CALL_SEED, ledger.key().as_ref(), buyer.key().as_ref(), &args.nonce.to_le_bytes()],
        bump
    )]
    pub call: Box<Account<'info, ServiceCall>>,
    pub buyer: Signer<'info>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = buyer,
        token::token_program = token_program,
        constraint = buyer_usdc.key() != vault.key() @ StoafrontError::DuplicateTokenAccounts
    )]
    pub buyer_usdc: Box<InterfaceAccount<'info, TokenAccount>>,
    /// Pays the call's rent and gets it back when the call closes. Kora's fee payer in production.
    #[account(mut)]
    pub rent_payer: Signer<'info>,
    #[account(constraint = accepted_usdc_mint(usdc_mint.key()) @ StoafrontError::InvalidUsdcMint)]
    pub usdc_mint: Box<InterfaceAccount<'info, Mint>>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

/// Invariant 1 (price): the buyer pays exactly the plot's price; the amount is not an argument.
/// Invariant 2 (payee): the payout wallet is recorded now and cannot change for this call.
/// Invariant 4 (collateral): every escrowed unit is matched by a unit of locked seller bond.
pub fn handle_open_call(ctx: Context<OpenCall>, args: OpenCallArgs) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let plot = &ctx.accounts.plot;
    require!(plot.tenant != Pubkey::default() && plot.paid_until >= now, StoafrontError::LeaseExpired);
    require!(plot.price_per_call > 0, StoafrontError::NotForSale);
    require!(plot.price_per_call == args.expected_price, StoafrontError::PriceChanged);
    require_keys_eq!(plot.pay_to, args.expected_pay_to, StoafrontError::PayToChanged);
    require!(
        (MIN_DELIVER_SECS..=MAX_DELIVER_SECS).contains(&args.deliver_secs),
        StoafrontError::InvalidDeliverWindow
    );
    require!(args.request_hash != [0u8; 32], StoafrontError::EmptyHash);
    let buyer = ctx.accounts.buyer.key();
    require!(buyer != plot.tenant && buyer != plot.pay_to, StoafrontError::SelfDealing);

    let amount = plot.price_per_call;
    let ledger = &ctx.accounts.ledger;
    let free_bond = ledger
        .bond
        .checked_sub(ledger.bond_locked)
        .ok_or(error!(StoafrontError::MathOverflow))?;
    require!(free_bond >= amount, StoafrontError::InsufficientBond);

    token_interface::transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.buyer_usdc.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.buyer.to_account_info(),
            },
        ),
        amount,
        ctx.accounts.usdc_mint.decimals,
    )?;

    let deliver_by = now
        .checked_add(i64::from(args.deliver_secs))
        .ok_or(error!(StoafrontError::MathOverflow))?;
    let pay_to = plot.pay_to;
    let ledger_key = ctx.accounts.ledger.key();

    let ledger = &mut ctx.accounts.ledger;
    ledger.escrowed = add(ledger.escrowed, amount)?;
    ledger.bond_locked = add(ledger.bond_locked, amount)?;
    ledger.open_calls = ledger
        .open_calls
        .checked_add(1)
        .ok_or(error!(StoafrontError::MathOverflow))?;

    let call = &mut ctx.accounts.call;
    call.ledger = ledger_key;
    call.buyer = buyer;
    call.pay_to = pay_to;
    call.rent_payer = ctx.accounts.rent_payer.key();
    call.nonce = args.nonce;
    call.amount = amount;
    call.fee_bps = PLATFORM_FEE_BPS;
    call.request_hash = args.request_hash;
    call.result_hash = [0u8; 32];
    call.opened_at = now;
    call.deliver_by = deliver_by;
    call.deadline = deliver_by;
    call.status = CallStatus::Open;
    call.bump = ctx.bumps.call;

    emit!(CallOpened {
        ledger: ledger_key,
        call: call.key(),
        buyer,
        pay_to,
        amount,
        request_hash: args.request_hash,
        deliver_by,
    });
    assert_solvent(&mut ctx.accounts.vault, &ctx.accounts.ledger)
}
