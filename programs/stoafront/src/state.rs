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
