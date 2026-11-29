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
}
