//! Shared escrow helpers. Every instruction that moves money out of a seller's vault goes
//! through `pay_from_vault` and ends with `assert_solvent`.

use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

use crate::{constants::*, error::StoafrontError, state::SellerLedger};

/// Moves `amount` out of the vault; the ledger PDA signs.
pub fn pay_from_vault<'info>(
    token_program: &Interface<'info, TokenInterface>,
    vault: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    to: &InterfaceAccount<'info, TokenAccount>,
    ledger: &Account<'info, SellerLedger>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let seeds: &[&[u8]] = &[
        LEDGER_SEED,
        ledger.plot.as_ref(),
        ledger.tenant.as_ref(),
        std::slice::from_ref(&ledger.bump),
    ];
    token_interface::transfer_checked(
        CpiContext::new_with_signer(
            token_program.key(),
            TransferChecked {
                from: vault.to_account_info(),
                mint: mint.to_account_info(),
                to: to.to_account_info(),
                authority: ledger.to_account_info(),
            },
            &[seeds],
        ),
        amount,
        mint.decimals,
    )
}

/// Invariant 3 (solvency): the vault always holds at least the bond plus the escrowed buyer
/// money. Not strict equality, so a stray deposit to the vault cannot block the ledger.
pub fn assert_solvent(vault: &mut Box<InterfaceAccount<'_, TokenAccount>>, ledger: &SellerLedger) -> Result<()> {
    vault.reload()?;
    let owed = ledger
        .bond
        .checked_add(ledger.escrowed)
        .ok_or(error!(StoafrontError::MathOverflow))?;
    require!(vault.amount >= owed, StoafrontError::VaultInsolvent);
    Ok(())
}

/// Platform fee on a payout, rounded down.
pub fn fee_for(amount: u64, fee_bps: u16) -> Result<u64> {
    let fee = u128::from(amount)
        .checked_mul(u128::from(fee_bps))
        .ok_or(error!(StoafrontError::MathOverflow))?
        / u128::from(BPS_DENOMINATOR);
    u64::try_from(fee).map_err(|_| error!(StoafrontError::MathOverflow))
}

/// Releases a finished call from the ledger's books: the escrow and the bond it locked.
pub fn release_call(ledger: &mut SellerLedger, amount: u64) -> Result<()> {
    ledger.escrowed = ledger
        .escrowed
        .checked_sub(amount)
        .ok_or(error!(StoafrontError::MathOverflow))?;
    ledger.bond_locked = ledger
        .bond_locked
        .checked_sub(amount)
        .ok_or(error!(StoafrontError::MathOverflow))?;
    ledger.open_calls = ledger
        .open_calls
        .checked_sub(1)
        .ok_or(error!(StoafrontError::MathOverflow))?;
    Ok(())
}

pub fn add(counter: u64, value: u64) -> Result<u64> {
    counter.checked_add(value).ok_or(error!(StoafrontError::MathOverflow))
}
