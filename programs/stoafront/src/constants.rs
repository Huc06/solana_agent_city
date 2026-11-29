use anchor_lang::prelude::*;

/// Devnet USDC. Production and devnet builds accept only this mint.
pub const DEVNET_USDC_MINT: Pubkey = pubkey!("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");

/// Owner of the treasury USDC token account that receives rent.
pub const TREASURY_OWNER: Pubkey = pubkey!("CpedPVCVFSvkhzGiCKe8QkCuQrHai4L5zjaANNHuDRLk");

/// The city authority permitted to create new plot PDAs.
pub const CITY_AUTHORITY: Pubkey = pubkey!("DHMaYgUMAjjjdomjhTwfQgkPvi7fM87f6H9Dtd4CCAwt");

/// Local LiteSVM tests create an isolated SPL mint. Production/devnet builds accept only devnet USDC.
pub fn accepted_usdc_mint(mint: Pubkey) -> bool {
    #[cfg(feature = "local-test")]
    {
        let _ = mint;
        true
    }

    #[cfg(not(feature = "local-test"))]
    {
        mint == DEVNET_USDC_MINT
    }
}

pub const PLOT_SEED: &[u8] = b"plot";
/// Rent per day in USDC base units (0.01 USDC).
pub const RENT_PER_DAY: u64 = 10_000;
pub const SECONDS_PER_DAY: i64 = 86_400;
pub const MAX_LEASE_DAYS: u32 = 365;
pub const MAX_NAME_BYTES: usize = 32;
pub const MAX_ENDPOINT_BYTES: usize = 200;
pub const MAX_BILLBOARD_URI_BYTES: usize = 200;
