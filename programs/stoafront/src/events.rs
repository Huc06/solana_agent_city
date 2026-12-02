use anchor_lang::prelude::*;

// Events let the chain listener index changes without parsing logs.

#[event]
pub struct PlotInitialized {
    pub plot_id: u32,
    pub plot: Pubkey,
}

#[event]
pub struct PlotLeased {
    pub plot_id: u32,
    pub plot: Pubkey,
    pub tenant: Pubkey,
    pub pay_to: Pubkey,
    pub price_per_call: u64,
    pub paid_until: i64,
    pub rent_paid: u64,
}

#[event]
pub struct PlotRenewed {
    pub plot_id: u32,
    pub plot: Pubkey,
    pub tenant: Pubkey,
    pub paid_until: i64,
    pub rent_paid: u64,
}

#[event]
pub struct PlotUpdated {
    pub plot_id: u32,
    pub plot: Pubkey,
    pub price_per_call: u64,
}

#[event]
pub struct PlotVacated {
    pub plot_id: u32,
    pub plot: Pubkey,
    pub by: Pubkey,
}

#[event]
pub struct LedgerOpened {
    pub plot: Pubkey,
    pub ledger: Pubkey,
    pub tenant: Pubkey,
}

#[event]
pub struct BondChanged {
    pub ledger: Pubkey,
    pub bond: u64,
    pub delta: i64,
}

#[event]
pub struct CallOpened {
    pub ledger: Pubkey,
    pub call: Pubkey,
    pub buyer: Pubkey,
    pub pay_to: Pubkey,
    pub amount: u64,
    pub request_hash: [u8; 32],
    pub deliver_by: i64,
}

#[event]
pub struct CallDelivered {
    pub call: Pubkey,
    pub result_hash: [u8; 32],
    pub challenge_until: i64,
}

#[event]
pub struct CallDisputed {
    pub call: Pubkey,
    pub evidence_hash: [u8; 32],
    pub resolve_by: i64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum CallOutcome {
    /// The buyer accepted the result.
    Accepted,
    /// Nobody disputed within the challenge window.
    SettledAfterWindow,
    /// The seller did not deliver in time.
    RefundedExpired,
    /// The arbiter ruled for the buyer; the seller's bond was slashed.
    ResolvedForBuyer,
    /// The arbiter ruled for the seller.
    ResolvedForSeller,
    /// The arbiter did not rule in time; the buyer was refunded without a slash.
    RefundedUnresolved,
}

#[event]
pub struct CallClosed {
    pub ledger: Pubkey,
    pub call: Pubkey,
    pub outcome: CallOutcome,
    pub to_seller: u64,
    pub fee: u64,
    pub to_buyer: u64,
    pub slashed: u64,
}
