use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    self, Mint, TokenAccount, TokenInterface, TransferChecked,
};

declare_id!("9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1");

/// The only mint accepted by production/devnet builds.
pub const DEVNET_USDC_MINT: Pubkey = pubkey!("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
pub const RENT_PER_DAY: u64 = 10_000;
pub const SECONDS_PER_DAY: i64 = 86_400;
pub const MAX_LEASE_DAYS: u32 = 365;
pub const MAX_NAME_BYTES: usize = 32;
pub const MAX_ENDPOINT_BYTES: usize = 200;
pub const MAX_BILLBOARD_URI_BYTES: usize = 200;

#[program]
pub mod stoafront {
    use super::*;

    /// Creates a vacant plot. This is intentionally permissionless for the demo.
    pub fn init_plot(ctx: Context<InitPlot>, plot_id: u32) -> Result<()> {
        let plot = &mut ctx.accounts.plot;
        plot.plot_id = plot_id;
        plot.tenant = Pubkey::default();
        plot.pay_to = Pubkey::default();
        plot.price_per_call = 0;
        plot.paid_until = 0;
        plot.name = String::new();
        plot.endpoint = String::new();
        plot.billboard_uri = String::new();
        plot.bump = ctx.bumps.plot;
        Ok(())
    }

    /// Leases an unoccupied or expired plot and charges its rent in devnet USDC.
    pub fn lease(
        ctx: Context<Lease>,
        days: u32,
        name: String,
        endpoint: String,
        price_per_call: u64,
        pay_to: Pubkey,
    ) -> Result<()> {
        require!(
            (1..=MAX_LEASE_DAYS).contains(&days),
            StoafrontError::InvalidDays
        );
        validate_length(&name, MAX_NAME_BYTES)?;
        validate_length(&endpoint, MAX_ENDPOINT_BYTES)?;
        validate_lease_mint(ctx.accounts.usdc_mint.key())?;

        let now = Clock::get()?.unix_timestamp;
        let plot = &mut ctx.accounts.plot;
        require!(
            plot.tenant == Pubkey::default() || plot.paid_until < now,
            StoafrontError::PlotOccupied
        );

        let rent = RENT_PER_DAY
            .checked_mul(u64::from(days))
            .ok_or(error!(StoafrontError::InvalidDays))?;
        let duration = i64::from(days)
            .checked_mul(SECONDS_PER_DAY)
            .ok_or(error!(StoafrontError::InvalidDays))?;
        let paid_until = now
            .checked_add(duration)
            .ok_or(error!(StoafrontError::InvalidDays))?;

        token_interface::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.tenant_usdc.to_account_info(),
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.treasury_usdc.to_account_info(),
                    authority: ctx.accounts.tenant.to_account_info(),
                },
            ),
            rent,
            ctx.accounts.usdc_mint.decimals,
        )?;

        plot.tenant = ctx.accounts.tenant.key();
        plot.pay_to = pay_to;
        plot.price_per_call = price_per_call;
        plot.paid_until = paid_until;
        plot.name = name;
        plot.endpoint = endpoint;
        Ok(())
    }

    /// Updates the externally visible service terms for the current tenant's plot.
    pub fn update(
        ctx: Context<UpdatePlot>,
        endpoint: String,
        price_per_call: u64,
        billboard_uri: String,
    ) -> Result<()> {
        validate_length(&endpoint, MAX_ENDPOINT_BYTES)?;
        validate_length(&billboard_uri, MAX_BILLBOARD_URI_BYTES)?;

        let plot = &mut ctx.accounts.plot;
        require_keys_eq!(
            plot.tenant,
            ctx.accounts.tenant.key(),
            StoafrontError::NotTenant
        );

        plot.endpoint = endpoint;
        plot.price_per_call = price_per_call;
        plot.billboard_uri = billboard_uri;
        Ok(())
    }

    /// Lets the tenant vacate early, or lets anyone reclaim an expired plot.
    pub fn vacate(ctx: Context<Vacate>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let plot = &mut ctx.accounts.plot;
        let is_tenant = plot.tenant == ctx.accounts.authority.key();

        require!(
            is_tenant || now > plot.paid_until,
            StoafrontError::NotExpired
        );

        plot.tenant = Pubkey::default();
        plot.paid_until = 0;
        Ok(())
    }
}

fn validate_length(value: &str, maximum: usize) -> Result<()> {
    require!(
        value.as_bytes().len() <= maximum,
        StoafrontError::StringTooLong
    );
    Ok(())
}

fn validate_lease_mint(mint: Pubkey) -> Result<()> {
    // A locally generated mint makes the local-validator test self-contained. Production builds
    // keep the devnet USDC restriction, including when the program is deployed to devnet.
    #[cfg(not(feature = "local-test"))]
    require_keys_eq!(mint, DEVNET_USDC_MINT, StoafrontError::InvalidUsdcMint);

    #[cfg(feature = "local-test")]
    let _ = mint;

    Ok(())
}

#[derive(Accounts)]
#[instruction(plot_id: u32)]
pub struct InitPlot<'info> {
    #[account(
        init,
        payer = payer,
        space = 8 + Plot::INIT_SPACE,
        seeds = [b"plot", &plot_id.to_le_bytes()],
        bump
    )]
    pub plot: Account<'info, Plot>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Lease<'info> {
    #[account(mut, seeds = [b"plot", &plot.plot_id.to_le_bytes()], bump = plot.bump)]
    pub plot: Account<'info, Plot>,
    #[account(mut)]
    pub tenant: Signer<'info>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = tenant,
        token::token_program = token_program
    )]
    pub tenant_usdc: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::token_program = token_program
    )]
    pub treasury_usdc: InterfaceAccount<'info, TokenAccount>,
    pub usdc_mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct UpdatePlot<'info> {
    #[account(mut, seeds = [b"plot", &plot.plot_id.to_le_bytes()], bump = plot.bump)]
    pub plot: Account<'info, Plot>,
    pub tenant: Signer<'info>,
}

#[derive(Accounts)]
pub struct Vacate<'info> {
    #[account(mut, seeds = [b"plot", &plot.plot_id.to_le_bytes()], bump = plot.bump)]
    pub plot: Account<'info, Plot>,
    pub authority: Signer<'info>,
}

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
}
