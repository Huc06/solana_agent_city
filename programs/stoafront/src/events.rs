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
