use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::StoafrontError,
    events::{CallDelivered, CallDisputed},
    state::{CallStatus, SellerLedger, ServiceCall},
};

#[derive(Accounts)]
pub struct Deliver<'info> {
    #[account(
        seeds = [LEDGER_SEED, ledger.plot.as_ref(), ledger.tenant.as_ref()],
        bump = ledger.bump,
        has_one = tenant @ StoafrontError::NotTenant
    )]
    pub ledger: Account<'info, SellerLedger>,
    #[account(
        mut,
        has_one = ledger,
        seeds = [CALL_SEED, ledger.key().as_ref(), call.buyer.as_ref(), &call.nonce.to_le_bytes()],
        bump = call.bump
    )]
    pub call: Account<'info, ServiceCall>,
    pub tenant: Signer<'info>,
}

/// The seller commits to a result by its hash. Opens the buyer's challenge window.
pub fn handle_deliver(ctx: Context<Deliver>, result_hash: [u8; 32]) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let call = &mut ctx.accounts.call;
    require!(call.status == CallStatus::Open, StoafrontError::WrongCallStatus);
    require!(now <= call.deliver_by, StoafrontError::DeliveryLate);
    require!(result_hash != [0u8; 32], StoafrontError::EmptyHash);

    call.result_hash = result_hash;
    call.status = CallStatus::Delivered;
    call.deadline = now
        .checked_add(CHALLENGE_SECS)
        .ok_or(error!(StoafrontError::MathOverflow))?;

    emit!(CallDelivered { call: call.key(), result_hash, challenge_until: call.deadline });
    Ok(())
}

#[derive(Accounts)]
pub struct Dispute<'info> {
    #[account(
        mut,
        has_one = buyer @ StoafrontError::NotBuyer,
        seeds = [CALL_SEED, call.ledger.as_ref(), buyer.key().as_ref(), &call.nonce.to_le_bytes()],
        bump = call.bump
    )]
    pub call: Account<'info, ServiceCall>,
    pub buyer: Signer<'info>,
}

/// The buyer contests a delivered result inside the challenge window. Freezes the call
/// until the arbiter rules or the ruling window runs out.
pub fn handle_dispute(ctx: Context<Dispute>, evidence_hash: [u8; 32]) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let call = &mut ctx.accounts.call;
    require!(call.status == CallStatus::Delivered, StoafrontError::WrongCallStatus);
    require!(now <= call.deadline, StoafrontError::WindowClosed);
    require!(evidence_hash != [0u8; 32], StoafrontError::EmptyHash);

    call.status = CallStatus::Disputed;
    call.deadline = now
        .checked_add(RESOLVE_SECS)
        .ok_or(error!(StoafrontError::MathOverflow))?;

    emit!(CallDisputed { call: call.key(), evidence_hash, resolve_by: call.deadline });
    Ok(())
}
