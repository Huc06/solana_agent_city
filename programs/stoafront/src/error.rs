use anchor_lang::prelude::*;

#[error_code]
pub enum StoafrontError {
    #[msg("The plot is currently leased and has not expired")]
    PlotOccupied,
    #[msg("Only the current tenant may update this plot")]
    NotTenant,
    #[msg("Only the tenant may vacate before the lease expires")]
    NotExpired,
    #[msg("Lease length must be between 1 and 365 days")]
    InvalidDays,
    #[msg("A string field exceeds its maximum byte length")]
    StringTooLong,
    #[msg("The lease payment mint must be devnet USDC")]
    InvalidUsdcMint,
    #[msg("The treasury token account must be owned by the treasury")]
    InvalidTreasury,
    #[msg("The tenant and treasury token accounts must be different")]
    DuplicateTokenAccounts,
    #[msg("Only the city authority may initialize a plot")]
    UnauthorizedCityAuthority,
    #[msg("The lease has expired; use lease to start a new lease")]
    LeaseExpired,
    #[msg("The plot price changed since the buyer read it")]
    PriceChanged,
    #[msg("The plot payout wallet changed since the buyer read it")]
    PayToChanged,
    #[msg("The plot has no price; it does not sell calls")]
    NotForSale,
    #[msg("The seller's free bond does not cover this call")]
    InsufficientBond,
    #[msg("Delivery time must be between 60 seconds and 7 days")]
    InvalidDeliverWindow,
    #[msg("A hash must not be all zeros")]
    EmptyHash,
    #[msg("The buyer and the seller must be different wallets")]
    SelfDealing,
    #[msg("The call is not in the state this instruction needs")]
    WrongCallStatus,
    #[msg("The delivery deadline has passed")]
    DeliveryLate,
    #[msg("The deadline for this step has not passed yet")]
    TooEarly,
    #[msg("The window for this step has closed")]
    WindowClosed,
    #[msg("Only the buyer of this call may do this")]
    NotBuyer,
    #[msg("Only the arbiter may resolve a dispute")]
    NotArbiter,
    #[msg("The amount must be greater than zero")]
    ZeroAmount,
    #[msg("Only the free part of the bond can be withdrawn")]
    BondLocked,
    #[msg("The token account belongs to the wrong wallet")]
    WrongTokenOwner,
    #[msg("Vault holds less than bond plus escrow")]
    VaultInsolvent,
    #[msg("Arithmetic overflow")]
    MathOverflow,
}
