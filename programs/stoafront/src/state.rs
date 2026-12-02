use anchor_lang::prelude::*;

/// One storefront plot. Field order and names match the layout already deployed on devnet,
/// so an in-place program upgrade keeps existing plot accounts readable.
#[account]
#[derive(InitSpace)]
pub struct Plot {
    pub plot_id: u32,
    pub tenant: Pubkey,
    pub pay_to: Pubkey,
    pub price_per_call: u64,
    pub paid_until: i64,
    #[max_len(32)]
    pub name: String,
    #[max_len(200)]
    pub endpoint: String,
    #[max_len(200)]
    pub billboard_uri: String,
    pub bump: u8,
}

/// One seller's escrow book on one plot: its bond, the money held for open calls, and its
/// track record. Keyed by plot and tenant, so a new tenant starts a new book and calls opened
/// under an old tenant still settle against the old one.
#[account]
#[derive(InitSpace)]
pub struct SellerLedger {
    pub plot: Pubkey,
    pub tenant: Pubkey,
    /// Collateral the seller has posted. `bond_locked` of it backs open calls.
    pub bond: u64,
    pub bond_locked: u64,
    /// Buyer money held for open calls.
    pub escrowed: u64,
    pub open_calls: u32,
    pub settled_calls: u64,
    pub settled_volume: u64,
    pub refunded_calls: u64,
    pub disputes_won: u64,
    pub disputes_lost: u64,
    pub slashed_total: u64,
    pub bump: u8,
    pub vault_bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum CallStatus {
    Open,
    Delivered,
    Disputed,
}

/// One paid request from a buyer to a seller. Closed (rent returned) when it ends, so a
/// finished call cannot be settled again.
#[account]
#[derive(InitSpace)]
pub struct ServiceCall {
    pub ledger: Pubkey,
    pub buyer: Pubkey,
    /// Recorded from the plot at open time. Payouts go only here.
    pub pay_to: Pubkey,
    /// Paid the account rent; gets it back when the call closes.
    pub rent_payer: Pubkey,
    pub nonce: u64,
    pub amount: u64,
    /// Recorded at open time, so a later fee change cannot touch this call.
    pub fee_bps: u16,
    pub request_hash: [u8; 32],
    pub result_hash: [u8; 32],
    pub opened_at: i64,
    pub deliver_by: i64,
    /// End of the challenge window once delivered; end of the ruling window once disputed.
    pub deadline: i64,
    pub status: CallStatus,
    pub bump: u8,
}
