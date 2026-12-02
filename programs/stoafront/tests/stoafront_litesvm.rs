use std::path::Path;

use litesvm::{types::TransactionResult, LiteSVM};
use litesvm_token::{get_spl_account, spl_token::state::Account as TokenAccount, CreateAccount, CreateMint, MintTo};
use sha2::{Digest, Sha256};
use solana_address::{address, Address};
use solana_clock::Clock;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_signer::Signer;
use solana_transaction::Transaction;

const PROGRAM_ID: Address = address!("9eWL9kGu2cyMh2i2F3m2XtDF5vZAXURBPydhw5Hr9Nf1");
const CITY_AUTHORITY: Address = address!("DHMaYgUMAjjjdomjhTwfQgkPvi7fM87f6H9Dtd4CCAwt");
// Must equal TREASURY_OWNER in the program; lease and renew reject any other treasury owner.
const TREASURY_OWNER: Address = address!("CpedPVCVFSvkhzGiCKe8QkCuQrHai4L5zjaANNHuDRLk");
const SYSTEM_PROGRAM: Address = address!("11111111111111111111111111111111");
const SECONDS_PER_DAY: i64 = 86_400;
const RENT_PER_DAY: u64 = 10_000;

struct Fixture {
    svm: LiteSVM,
    tenant: Keypair,
    other: Keypair,
    mint: Address,
    tenant_usdc: Address,
    other_usdc: Address,
    treasury_usdc: Address,
}

fn program_binary() -> &'static str {
    concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/stoafront.so")
}

fn fixture() -> Fixture {
    assert!(
        Path::new(program_binary()).exists(),
        "build the local-test program first: anchor build --ignore-keys -- --features local-test"
    );

    let mut svm = LiteSVM::new().with_sigverify(false);
    svm.add_program_from_file(PROGRAM_ID, program_binary()).unwrap();

    let tenant = Keypair::new();
    let other = Keypair::new();
    svm.airdrop(&CITY_AUTHORITY, 10_000_000_000).unwrap();
    svm.airdrop(&tenant.pubkey(), 10_000_000_000).unwrap();
    svm.airdrop(&other.pubkey(), 10_000_000_000).unwrap();

    let tenant_address = tenant.pubkey();
    let treasury_address = TREASURY_OWNER;
    let mint = CreateMint::new(&mut svm, &tenant).decimals(6).send().unwrap();
    let tenant_usdc = CreateAccount::new(&mut svm, &tenant, &mint)
        .owner(&tenant_address)
        .send()
        .unwrap();
    let treasury_usdc = CreateAccount::new(&mut svm, &tenant, &mint)
        .owner(&treasury_address)
        .send()
        .unwrap();
    MintTo::new(&mut svm, &tenant, &mint, &tenant_usdc, 20_000_000)
        .send()
        .unwrap();
    // The other signer has its own funded USDC account, so a renew it signs reaches the tenant
    // check instead of failing first on the token-owner constraint.
    let other_address = other.pubkey();
    let other_usdc = CreateAccount::new(&mut svm, &tenant, &mint)
        .owner(&other_address)
        .send()
        .unwrap();
    MintTo::new(&mut svm, &tenant, &mint, &other_usdc, 20_000_000)
        .send()
        .unwrap();

    let mut clock = svm.get_sysvar::<Clock>();
    clock.unix_timestamp = 1_700_000_000;
    svm.set_sysvar(&clock);

    Fixture { svm, tenant, other, mint, tenant_usdc, other_usdc, treasury_usdc }
}

fn discriminator(name: &str) -> Vec<u8> {
    Sha256::digest(format!("global:{name}")).as_slice()[..8].to_vec()
}

fn string(value: &str) -> Vec<u8> {
    let mut data = (value.len() as u32).to_le_bytes().to_vec();
    data.extend_from_slice(value.as_bytes());
    data
}

fn plot_address(plot_id: u32) -> Address {
    let plot_id = plot_id.to_le_bytes();
    Address::derive_program_address(&[b"plot", &plot_id], &PROGRAM_ID)
        .expect("valid plot PDA")
        .0
}

fn init_plot_ix(plot_id: u32, payer: Address) -> Instruction {
    let mut data = discriminator("init_plot");
    data.extend_from_slice(&plot_id.to_le_bytes());
    Instruction {
        program_id: PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(plot_address(plot_id), false),
            AccountMeta::new(payer, true),
            AccountMeta::new_readonly(SYSTEM_PROGRAM, false),
        ],
        data,
    }
}

fn lease_ix(fixture: &Fixture, plot_id: u32, days: u32) -> Instruction {
    let mut data = discriminator("lease");
    data.extend_from_slice(&days.to_le_bytes());
    data.extend(string("LiteSVM shop"));
    data.extend(string("https://example.test/x402"));
    data.extend_from_slice(&25_000u64.to_le_bytes());
    data.extend_from_slice(fixture.tenant.pubkey().as_ref());
    rent_ix("lease", fixture, plot_id, data)
}

fn renew_ix(fixture: &Fixture, plot_id: u32, days: u32) -> Instruction {
    let mut data = discriminator("renew");
    data.extend_from_slice(&days.to_le_bytes());
    rent_ix("renew", fixture, plot_id, data)
}

fn rent_ix(_name: &str, fixture: &Fixture, plot_id: u32, data: Vec<u8>) -> Instruction {
    Instruction {
        program_id: PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(plot_address(plot_id), false),
            AccountMeta::new(fixture.tenant.pubkey(), true),
            AccountMeta::new(fixture.tenant_usdc, false),
            AccountMeta::new(fixture.treasury_usdc, false),
            AccountMeta::new_readonly(fixture.mint, false),
            AccountMeta::new_readonly(litesvm_token::TOKEN_ID, false),
        ],
        data,
    }
}

fn renew_as_ix(fixture: &Fixture, plot_id: u32, days: u32, signer: Address) -> Instruction {
    let mut ix = renew_ix(fixture, plot_id, days);
    ix.accounts[1] = AccountMeta::new(signer, true);
    // The signer pays from its own USDC account; the program must still refuse: not the tenant.
    if signer == fixture.other.pubkey() {
        ix.accounts[2] = AccountMeta::new(fixture.other_usdc, false);
    }
    ix
}

fn update_ix(plot_id: u32, signer: Address) -> Instruction {
    let mut data = discriminator("update");
    data.extend(string("https://attacker.test"));
    data.extend_from_slice(&1u64.to_le_bytes());
    data.extend(string(""));
    Instruction {
        program_id: PROGRAM_ID,
        accounts: vec![AccountMeta::new(plot_address(plot_id), false), AccountMeta::new(signer, true)],
        data,
    }
}

fn vacate_ix(plot_id: u32, signer: Address) -> Instruction {
    Instruction {
        program_id: PROGRAM_ID,
        accounts: vec![AccountMeta::new(plot_address(plot_id), false), AccountMeta::new(signer, true)],
        data: discriminator("vacate"),
    }
}

fn send(svm: &mut LiteSVM, instruction: Instruction, payer: Address, signers: &[&Keypair]) -> TransactionResult {
    let mut transaction = Transaction::new_with_payer(&[instruction], Some(&payer));
    // Every transaction needs a recent blockhash, also when no keypair signs (sigverify is off
    // for the city authority, whose key is not in the tests).
    transaction.message.recent_blockhash = svm.latest_blockhash();
    if !signers.is_empty() {
        transaction.partial_sign(signers, svm.latest_blockhash());
    }
    svm.send_transaction(transaction)
}

fn initialize_plot(fixture: &mut Fixture, plot_id: u32) {
    send(&mut fixture.svm, init_plot_ix(plot_id, CITY_AUTHORITY), CITY_AUTHORITY, &[]).unwrap();
}

fn assert_error(result: TransactionResult, expected: &str) {
    let failure = result.expect_err("instruction should fail");
    assert!(
        failure.meta.logs.iter().any(|line| line.contains(expected)),
        "expected {expected} in logs: {:?}",
        failure.meta.logs
    );
}

fn plot_tenant_and_paid_until(svm: &LiteSVM, plot_id: u32) -> (Address, i64) {
    let account = svm.get_account(&plot_address(plot_id)).expect("plot account exists");
    let tenant = Address::new_from_array(account.data[12..44].try_into().unwrap());
    let paid_until = i64::from_le_bytes(account.data[84..92].try_into().unwrap());
    (tenant, paid_until)
}

fn treasury_balance(fixture: &Fixture) -> u64 {
    get_spl_account::<TokenAccount>(&fixture.svm, &fixture.treasury_usdc)
        .unwrap()
        .amount
}

#[test]
fn init_plot_requires_city_authority() {
    let mut fixture = fixture();

    assert_error(
        send(
            &mut fixture.svm,
            init_plot_ix(1, fixture.other.pubkey()),
            fixture.other.pubkey(),
            &[&fixture.other],
        ),
        "UnauthorizedCityAuthority",
    );

    initialize_plot(&mut fixture, 1);
    let (tenant, paid_until) = plot_tenant_and_paid_until(&fixture.svm, 1);
    assert_eq!(tenant, Address::default());
    assert_eq!(paid_until, 0);
}

#[test]
fn lease_vacant_plot_sets_tenant_and_rejects_occupied_plot() {
    let mut fixture = fixture();
    let plot_id = 2;
    initialize_plot(&mut fixture, plot_id);
    let now = fixture.svm.get_sysvar::<Clock>().unix_timestamp;

    let instruction = lease_ix(&fixture, plot_id, 1);
    send(
        &mut fixture.svm,
        instruction,
        fixture.tenant.pubkey(),
        &[&fixture.tenant],
    )
    .unwrap();
    let (tenant, paid_until) = plot_tenant_and_paid_until(&fixture.svm, plot_id);
    assert_eq!(tenant, fixture.tenant.pubkey());
    assert_eq!(paid_until, now + SECONDS_PER_DAY);
    assert_eq!(treasury_balance(&fixture), RENT_PER_DAY);

    let instruction = lease_ix(&fixture, plot_id, 1);
    assert_error(
        send(
            &mut fixture.svm,
            instruction,
            fixture.tenant.pubkey(),
            &[&fixture.tenant],
        ),
        "PlotOccupied",
    );
}

#[test]
fn update_rejects_non_tenant() {
    let mut fixture = fixture();
    let plot_id = 3;
    initialize_plot(&mut fixture, plot_id);
    let instruction = lease_ix(&fixture, plot_id, 1);
    send(
        &mut fixture.svm,
        instruction,
        fixture.tenant.pubkey(),
        &[&fixture.tenant],
    )
    .unwrap();

    assert_error(
        send(
            &mut fixture.svm,
            update_ix(plot_id, fixture.other.pubkey()),
            fixture.other.pubkey(),
            &[&fixture.other],
        ),
        "NotTenant",
    );
}

#[test]
fn renew_extends_from_old_paid_until_moves_rent_and_enforces_authorization_and_cap() {
    let mut fixture = fixture();
    let plot_id = 4;
    initialize_plot(&mut fixture, plot_id);
    let instruction = lease_ix(&fixture, plot_id, 1);
    send(
        &mut fixture.svm,
        instruction,
        fixture.tenant.pubkey(),
        &[&fixture.tenant],
    )
    .unwrap();
    let (_, old_paid_until) = plot_tenant_and_paid_until(&fixture.svm, plot_id);

    let instruction = renew_as_ix(&fixture, plot_id, 1, fixture.other.pubkey());
    assert_error(
        send(
            &mut fixture.svm,
            instruction,
            fixture.other.pubkey(),
            &[&fixture.other],
        ),
        "NotTenant",
    );
    let instruction = renew_ix(&fixture, plot_id, 365);
    assert_error(
        send(
            &mut fixture.svm,
            instruction,
            fixture.tenant.pubkey(),
            &[&fixture.tenant],
        ),
        "InvalidDays",
    );

    let instruction = renew_ix(&fixture, plot_id, 1);
    send(
        &mut fixture.svm,
        instruction,
        fixture.tenant.pubkey(),
        &[&fixture.tenant],
    )
    .unwrap();
    let (_, renewed_paid_until) = plot_tenant_and_paid_until(&fixture.svm, plot_id);
    assert_eq!(renewed_paid_until, old_paid_until + SECONDS_PER_DAY);
    assert_eq!(treasury_balance(&fixture), RENT_PER_DAY * 2);
}

#[test]
fn public_vacate_rejects_before_expiry_and_succeeds_after_clock_warp() {
    let mut fixture = fixture();
    let plot_id = 5;
    initialize_plot(&mut fixture, plot_id);
    let instruction = lease_ix(&fixture, plot_id, 1);
    send(
        &mut fixture.svm,
        instruction,
        fixture.tenant.pubkey(),
        &[&fixture.tenant],
    )
    .unwrap();
    let (_, paid_until) = plot_tenant_and_paid_until(&fixture.svm, plot_id);

    assert_error(
        send(
            &mut fixture.svm,
            vacate_ix(plot_id, fixture.other.pubkey()),
            fixture.other.pubkey(),
            &[&fixture.other],
        ),
        "NotExpired",
    );

    let mut clock = fixture.svm.get_sysvar::<Clock>();
    clock.unix_timestamp = paid_until + 1;
    fixture.svm.set_sysvar(&clock);
    send(
        &mut fixture.svm,
        vacate_ix(plot_id, fixture.other.pubkey()),
        fixture.other.pubkey(),
        &[&fixture.other],
    )
    .unwrap();
    let (tenant, cleared_paid_until) = plot_tenant_and_paid_until(&fixture.svm, plot_id);
    assert_eq!(tenant, Address::default());
    assert_eq!(cleared_paid_until, 0);
}
