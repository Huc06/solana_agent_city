//! Escrowed service calls. Each test name states the rule it checks; the invariant numbers
//! refer to docs/design/escrow.md.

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
const ARBITER: Address = CITY_AUTHORITY;
const TREASURY_OWNER: Address = address!("CpedPVCVFSvkhzGiCKe8QkCuQrHai4L5zjaANNHuDRLk");
const SYSTEM_PROGRAM: Address = address!("11111111111111111111111111111111");
const START: i64 = 1_700_000_000;
const PRICE: u64 = 25_000;
const FEE_BPS: u64 = 100;
const CHALLENGE_SECS: i64 = 3_600;
const RESOLVE_SECS: i64 = 3 * 86_400;
const DELIVER_SECS: u32 = 600;
const PLOT: u32 = 7;

struct Env {
    svm: LiteSVM,
    seller: Keypair,
    buyer: Keypair,
    stranger: Keypair,
    kora: Keypair,
    mint: Address,
    seller_usdc: Address,
    buyer_usdc: Address,
    stranger_usdc: Address,
    treasury_usdc: Address,
}

fn program_binary() -> &'static str {
    concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/stoafront.so")
}

fn disc(name: &str) -> Vec<u8> {
    Sha256::digest(format!("global:{name}")).as_slice()[..8].to_vec()
}

fn string(value: &str) -> Vec<u8> {
    let mut data = (value.len() as u32).to_le_bytes().to_vec();
    data.extend_from_slice(value.as_bytes());
    data
}

fn pda<const N: usize>(seeds: &[&[u8]; N]) -> Address {
    Address::derive_program_address(seeds, &PROGRAM_ID).expect("valid PDA").0
}

fn plot_address(plot_id: u32) -> Address {
    pda(&[b"plot", &plot_id.to_le_bytes()])
}

fn ledger_address(plot_id: u32, tenant: &Address) -> Address {
    pda(&[b"ledger", plot_address(plot_id).as_ref(), tenant.as_ref()])
}

fn vault_address(ledger: &Address) -> Address {
    pda(&[b"vault", ledger.as_ref()])
}

fn call_address(ledger: &Address, buyer: &Address, nonce: u64) -> Address {
    pda(&[b"call", ledger.as_ref(), buyer.as_ref(), &nonce.to_le_bytes()])
}

fn hash(tag: &str) -> [u8; 32] {
    Sha256::digest(tag.as_bytes()).into()
}

/// The fields of a call needed to build the instructions that close it.
#[derive(Clone, Copy, Debug)]
struct CallRef {
    ledger: Address,
    call: Address,
    buyer: Address,
    rent_payer: Address,
}

impl Env {
    fn new() -> Self {
        assert!(
            Path::new(program_binary()).exists(),
            "build the local-test program first: anchor build --ignore-keys -- --features local-test"
        );
        let mut svm = LiteSVM::new().with_sigverify(false);
        svm.add_program_from_file(PROGRAM_ID, program_binary()).unwrap();
        let (seller, buyer, stranger, kora) = (Keypair::new(), Keypair::new(), Keypair::new(), Keypair::new());
        for key in [CITY_AUTHORITY, seller.pubkey(), buyer.pubkey(), stranger.pubkey(), kora.pubkey()] {
            svm.airdrop(&key, 10_000_000_000).unwrap();
        }
        let mint = CreateMint::new(&mut svm, &seller).decimals(6).send().unwrap();
        let mut account = |svm: &mut LiteSVM, owner: &Address, amount: u64| {
            let address = CreateAccount::new(svm, &seller, &mint).owner(owner).send().unwrap();
            if amount > 0 {
                MintTo::new(svm, &seller, &mint, &address, amount).send().unwrap();
            }
            address
        };
        let seller_usdc = account(&mut svm, &seller.pubkey(), 5_000_000);
        let buyer_usdc = account(&mut svm, &buyer.pubkey(), 5_000_000);
        let stranger_usdc = account(&mut svm, &stranger.pubkey(), 5_000_000);
        let treasury_usdc = account(&mut svm, &TREASURY_OWNER, 0);

        let mut env = Env { svm, seller, buyer, stranger, kora, mint, seller_usdc, buyer_usdc, stranger_usdc, treasury_usdc };
        env.set_time(START);
        env.send(init_plot_ix(PLOT), CITY_AUTHORITY, &[]).unwrap();
        let seller_key = env.seller.pubkey();
        let ix = env.lease_ix(PLOT, &seller_key, env.seller_usdc, &seller_key, 1);
        env.send(ix, seller_key, &[&env.seller.insecure_clone()]).unwrap();
        env
    }

    fn set_time(&mut self, unix: i64) {
        let mut clock = self.svm.get_sysvar::<Clock>();
        clock.unix_timestamp = unix;
        self.svm.set_sysvar(&clock);
    }

    fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    fn warp(&mut self, seconds: i64) {
        let now = self.now();
        self.set_time(now + seconds);
    }

    fn send(&mut self, ix: Instruction, payer: Address, signers: &[&Keypair]) -> TransactionResult {
        // A fresh blockhash per transaction, so a repeated instruction is judged by the
        // program rather than rejected as an already processed transaction.
        self.svm.expire_blockhash();
        let mut tx = Transaction::new_with_payer(&[ix], Some(&payer));
        tx.message.recent_blockhash = self.svm.latest_blockhash();
        if !signers.is_empty() {
            tx.partial_sign(signers, self.svm.latest_blockhash());
        }
        self.svm.send_transaction(tx)
    }

    fn balance(&self, token_account: &Address) -> u64 {
        get_spl_account::<TokenAccount>(&self.svm, token_account).unwrap().amount
    }

    fn lamports(&self, address: &Address) -> u64 {
        self.svm.get_account(address).map(|a| a.lamports).unwrap_or(0)
    }

    fn lease_ix(&self, plot_id: u32, tenant: &Address, tenant_usdc: Address, pay_to: &Address, days: u32) -> Instruction {
        let mut data = disc("lease");
        data.extend_from_slice(&days.to_le_bytes());
        data.extend(string("Escrow test shop"));
        data.extend(string("https://example.test/x402"));
        data.extend_from_slice(&PRICE.to_le_bytes());
        data.extend_from_slice(pay_to.as_ref());
        Instruction {
            program_id: PROGRAM_ID,
            accounts: vec![
                AccountMeta::new(plot_address(plot_id), false),
                AccountMeta::new(*tenant, true),
                AccountMeta::new(tenant_usdc, false),
                AccountMeta::new(self.treasury_usdc, false),
                AccountMeta::new_readonly(self.mint, false),
                AccountMeta::new_readonly(litesvm_token::TOKEN_ID, false),
            ],
            data,
        }
    }

    fn open_ledger(&mut self, tenant: &Keypair) -> TransactionResult {
        let ledger = ledger_address(PLOT, &tenant.pubkey());
        let ix = Instruction {
            program_id: PROGRAM_ID,
            accounts: vec![
                AccountMeta::new_readonly(plot_address(PLOT), false),
                AccountMeta::new(ledger, false),
                AccountMeta::new(vault_address(&ledger), false),
                AccountMeta::new_readonly(tenant.pubkey(), true),
                AccountMeta::new(self.kora.pubkey(), true),
                AccountMeta::new_readonly(self.mint, false),
                AccountMeta::new_readonly(litesvm_token::TOKEN_ID, false),
                AccountMeta::new_readonly(SYSTEM_PROGRAM, false),
            ],
            data: disc("open_ledger"),
        };
        let kora = self.kora.insecure_clone();
        self.send(ix, kora.pubkey(), &[tenant, &kora])
    }

    fn bond_ix(&self, name: &str, tenant: &Address, tenant_usdc: Address, amount: u64) -> Instruction {
        let ledger = ledger_address(PLOT, tenant);
        let mut data = disc(name);
        data.extend_from_slice(&amount.to_le_bytes());
        Instruction {
            program_id: PROGRAM_ID,
            accounts: vec![
                AccountMeta::new(ledger, false),
                AccountMeta::new(vault_address(&ledger), false),
                AccountMeta::new_readonly(*tenant, true),
                AccountMeta::new(tenant_usdc, false),
                AccountMeta::new_readonly(self.mint, false),
                AccountMeta::new_readonly(litesvm_token::TOKEN_ID, false),
            ],
            data,
        }
    }

    fn post_bond(&mut self, amount: u64) -> TransactionResult {
        let seller = self.seller.insecure_clone();
        let ix = self.bond_ix("post_bond", &seller.pubkey(), self.seller_usdc, amount);
        self.send(ix, seller.pubkey(), &[&seller])
    }

    fn withdraw_bond(&mut self, amount: u64) -> TransactionResult {
        let seller = self.seller.insecure_clone();
        let ix = self.bond_ix("withdraw_bond", &seller.pubkey(), self.seller_usdc, amount);
        self.send(ix, seller.pubkey(), &[&seller])
    }

    /// A seller with an open book and `bond` posted.
    fn ready(bond: u64) -> Self {
        let mut env = Env::new();
        let seller = env.seller.insecure_clone();
        env.open_ledger(&seller).unwrap();
        env.post_bond(bond).unwrap();
        env
    }

    #[allow(clippy::too_many_arguments)]
    fn open_call_ix(
        &self,
        tenant: &Address,
        buyer: &Address,
        buyer_usdc: Address,
        nonce: u64,
        expected_price: u64,
        expected_pay_to: &Address,
        deliver_secs: u32,
    ) -> Instruction {
        let ledger = ledger_address(PLOT, tenant);
        let mut data = disc("open_call");
        data.extend_from_slice(&nonce.to_le_bytes());
        data.extend_from_slice(&hash(&format!("request {nonce}")));
        data.extend_from_slice(&expected_price.to_le_bytes());
        data.extend_from_slice(expected_pay_to.as_ref());
        data.extend_from_slice(&deliver_secs.to_le_bytes());
        Instruction {
            program_id: PROGRAM_ID,
            accounts: vec![
                AccountMeta::new_readonly(plot_address(PLOT), false),
                AccountMeta::new(ledger, false),
                AccountMeta::new(vault_address(&ledger), false),
                AccountMeta::new(call_address(&ledger, buyer, nonce), false),
                AccountMeta::new_readonly(*buyer, true),
                AccountMeta::new(buyer_usdc, false),
                AccountMeta::new(self.kora.pubkey(), true),
                AccountMeta::new_readonly(self.mint, false),
                AccountMeta::new_readonly(litesvm_token::TOKEN_ID, false),
                AccountMeta::new_readonly(SYSTEM_PROGRAM, false),
            ],
            data,
        }
    }

    fn try_open_call_as(&mut self, buyer: &Keypair, buyer_usdc: Address, nonce: u64) -> Result<CallRef, String> {
        let seller = self.seller.pubkey();
        let ix = self.open_call_ix(&seller, &buyer.pubkey(), buyer_usdc, nonce, PRICE, &seller, DELIVER_SECS);
        let kora = self.kora.insecure_clone();
        self.send(ix, kora.pubkey(), &[buyer, &kora]).map_err(|e| format!("{:?}", e.meta.logs))?;
        let ledger = ledger_address(PLOT, &seller);
        Ok(CallRef { ledger, call: call_address(&ledger, &buyer.pubkey(), nonce), buyer: buyer.pubkey(), rent_payer: kora.pubkey() })
    }

    fn open_call(&mut self, nonce: u64) -> CallRef {
        let buyer = self.buyer.insecure_clone();
        self.try_open_call_as(&buyer, self.buyer_usdc, nonce).expect("open_call")
    }

    fn deliver(&mut self, call: CallRef, signer: &Keypair) -> TransactionResult {
        let mut data = disc("deliver");
        data.extend_from_slice(&hash("result"));
        let ix = Instruction {
            program_id: PROGRAM_ID,
            accounts: vec![
                AccountMeta::new_readonly(call.ledger, false),
                AccountMeta::new(call.call, false),
                AccountMeta::new_readonly(signer.pubkey(), true),
            ],
            data,
        };
        self.send(ix, signer.pubkey(), &[signer])
    }

    fn dispute(&mut self, call: CallRef, signer: &Keypair) -> TransactionResult {
        let mut data = disc("dispute");
        data.extend_from_slice(&hash("evidence"));
        let ix = Instruction {
            program_id: PROGRAM_ID,
            accounts: vec![AccountMeta::new(call.call, false), AccountMeta::new_readonly(signer.pubkey(), true)],
            data,
        };
        self.send(ix, signer.pubkey(), &[signer])
    }

    /// accept, settle_after_window or resolve_for_seller.
    fn payout(&mut self, name: &str, call: CallRef, authority: Address, seller_usdc: Address) -> TransactionResult {
        let ix = Instruction {
            program_id: PROGRAM_ID,
            accounts: vec![
                AccountMeta::new(call.ledger, false),
                AccountMeta::new(vault_address(&call.ledger), false),
                AccountMeta::new(call.call, false),
                AccountMeta::new(call.rent_payer, false),
                AccountMeta::new(seller_usdc, false),
                AccountMeta::new(self.treasury_usdc, false),
                AccountMeta::new_readonly(self.mint, false),
                AccountMeta::new_readonly(authority, true),
                AccountMeta::new_readonly(litesvm_token::TOKEN_ID, false),
            ],
            data: disc(name),
        };
        let signers = self.signer_for(&authority);
        self.send(ix, authority, &signers.iter().collect::<Vec<_>>())
    }

    /// refund_expired, resolve_for_buyer or refund_unresolved.
    fn refund(&mut self, name: &str, call: CallRef, authority: Address, buyer_usdc: Address) -> TransactionResult {
        let ix = Instruction {
            program_id: PROGRAM_ID,
            accounts: vec![
                AccountMeta::new(call.ledger, false),
                AccountMeta::new(vault_address(&call.ledger), false),
                AccountMeta::new(call.call, false),
                AccountMeta::new(call.rent_payer, false),
                AccountMeta::new(buyer_usdc, false),
                AccountMeta::new_readonly(self.mint, false),
                AccountMeta::new_readonly(authority, true),
                AccountMeta::new_readonly(litesvm_token::TOKEN_ID, false),
            ],
            data: disc(name),
        };
        let signers = self.signer_for(&authority);
        self.send(ix, authority, &signers.iter().collect::<Vec<_>>())
    }

    /// Keypairs for the known wallets; the arbiter signs without a key (sigverify is off).
    fn signer_for(&self, address: &Address) -> Vec<Keypair> {
        [&self.seller, &self.buyer, &self.stranger, &self.kora]
            .into_iter()
            .filter(|k| k.pubkey() == *address)
            .map(|k| k.insecure_clone())
            .collect()
    }

    fn accept(&mut self, call: CallRef) -> TransactionResult {
        let (buyer, seller_usdc) = (self.buyer.pubkey(), self.seller_usdc);
        self.payout("accept", call, buyer, seller_usdc)
    }

    fn ledger(&self, tenant: &Address) -> Ledger {
        let data = self.svm.get_account(&ledger_address(PLOT, tenant)).expect("ledger exists").data;
        let u64_at = |o: usize| u64::from_le_bytes(data[o..o + 8].try_into().unwrap());
        Ledger {
            bond: u64_at(72),
            bond_locked: u64_at(80),
            escrowed: u64_at(88),
            open_calls: u32::from_le_bytes(data[96..100].try_into().unwrap()),
            settled_calls: u64_at(100),
            settled_volume: u64_at(108),
            refunded_calls: u64_at(116),
            disputes_won: u64_at(124),
            disputes_lost: u64_at(132),
            slashed_total: u64_at(140),
        }
    }

    fn vault_balance(&self, tenant: &Address) -> u64 {
        self.balance(&vault_address(&ledger_address(PLOT, tenant)))
    }

    /// Invariants 3 and 4, checked from outside after every step.
    fn assert_books(&self) {
        let seller = self.seller.pubkey();
        let l = self.ledger(&seller);
        assert!(self.vault_balance(&seller) >= l.bond + l.escrowed, "vault holds less than bond plus escrow");
        assert!(l.bond_locked <= l.bond, "locked bond exceeds bond");
        assert_eq!(l.bond_locked, l.escrowed, "each escrowed unit is matched by a unit of locked bond");
    }

    fn total_usdc(&self) -> u64 {
        let seller = self.seller.pubkey();
        [self.seller_usdc, self.buyer_usdc, self.stranger_usdc, self.treasury_usdc]
            .iter()
            .map(|a| self.balance(a))
            .sum::<u64>()
            + self.vault_balance(&seller)
    }
}

#[derive(Debug, PartialEq)]
struct Ledger {
    bond: u64,
    bond_locked: u64,
    escrowed: u64,
    open_calls: u32,
    settled_calls: u64,
    settled_volume: u64,
    refunded_calls: u64,
    disputes_won: u64,
    disputes_lost: u64,
    slashed_total: u64,
}

fn init_plot_ix(plot_id: u32) -> Instruction {
    let mut data = disc("init_plot");
    data.extend_from_slice(&plot_id.to_le_bytes());
    Instruction {
        program_id: PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(plot_address(plot_id), false),
            AccountMeta::new(CITY_AUTHORITY, true),
            AccountMeta::new_readonly(SYSTEM_PROGRAM, false),
        ],
        data,
    }
}

fn update_price_ix(tenant: &Address, price: u64) -> Instruction {
    let mut data = disc("update");
    data.extend(string("https://example.test/x402"));
    data.extend_from_slice(&price.to_le_bytes());
    data.extend(string(""));
    Instruction {
        program_id: PROGRAM_ID,
        accounts: vec![AccountMeta::new(plot_address(PLOT), false), AccountMeta::new(*tenant, true)],
        data,
    }
}

fn assert_error(result: TransactionResult, expected: &[&str]) {
    let failure = result.expect_err("instruction should fail");
    assert!(
        failure.meta.logs.iter().any(|line| expected.iter().any(|e| line.contains(e))),
        "expected one of {expected:?} in logs: {:?}",
        failure.meta.logs
    );
}

fn fee(amount: u64) -> u64 {
    amount * FEE_BPS / 10_000
}

// ---------- Opening a call ----------

#[test]
fn open_call_takes_exactly_the_plot_price_into_the_vault() {
    let mut env = Env::ready(1_000_000);
    let before = env.balance(&env.buyer_usdc);
    env.open_call(1);
    assert_eq!(before - env.balance(&env.buyer_usdc), PRICE);
    let l = env.ledger(&env.seller.pubkey());
    assert_eq!((l.escrowed, l.bond_locked, l.open_calls), (PRICE, PRICE, 1));
    assert_eq!(env.vault_balance(&env.seller.pubkey()), 1_000_000 + PRICE);
    env.assert_books();
}

#[test]
fn open_call_fails_if_the_price_changed_in_flight() {
    let mut env = Env::ready(1_000_000);
    let (seller, buyer) = (env.seller.pubkey(), env.buyer.insecure_clone());
    let ix = env.open_call_ix(&seller, &buyer.pubkey(), env.buyer_usdc, 1, PRICE - 1, &seller, DELIVER_SECS);
    let kora = env.kora.insecure_clone();
    assert_error(env.send(ix, kora.pubkey(), &[&buyer, &kora]), &["PriceChanged"]);
}

#[test]
fn open_call_fails_if_the_payout_wallet_is_not_the_one_the_buyer_read() {
    let mut env = Env::ready(1_000_000);
    let (seller, buyer, other) = (env.seller.pubkey(), env.buyer.insecure_clone(), env.stranger.pubkey());
    let ix = env.open_call_ix(&seller, &buyer.pubkey(), env.buyer_usdc, 1, PRICE, &other, DELIVER_SECS);
    let kora = env.kora.insecure_clone();
    assert_error(env.send(ix, kora.pubkey(), &[&buyer, &kora]), &["PayToChanged"]);
}

#[test]
fn open_call_needs_a_live_lease() {
    let mut env = Env::ready(1_000_000);
    env.warp(2 * 86_400);
    let buyer = env.buyer.insecure_clone();
    let error = env.try_open_call_as(&buyer, env.buyer_usdc, 1).unwrap_err();
    assert!(error.contains("LeaseExpired"), "{error}");
}

#[test]
fn open_call_needs_free_bond_to_cover_the_price() {
    let mut env = Env::ready(PRICE + PRICE / 2);
    env.open_call(1);
    let buyer = env.buyer.insecure_clone();
    let error = env.try_open_call_as(&buyer, env.buyer_usdc, 2).unwrap_err();
    assert!(error.contains("InsufficientBond"), "{error}");
}

#[test]
fn a_seller_cannot_buy_from_itself() {
    let mut env = Env::ready(1_000_000);
    let seller = env.seller.insecure_clone();
    let error = env.try_open_call_as(&seller, env.seller_usdc, 1).unwrap_err();
    assert!(error.contains("SelfDealing"), "{error}");
}

#[test]
fn delivery_time_must_be_between_one_minute_and_seven_days() {
    let mut env = Env::ready(1_000_000);
    let (seller, buyer, kora) = (env.seller.pubkey(), env.buyer.insecure_clone(), env.kora.insecure_clone());
    for secs in [59, 7 * 86_400 + 1] {
        let ix = env.open_call_ix(&seller, &buyer.pubkey(), env.buyer_usdc, 1, PRICE, &seller, secs);
        assert_error(env.send(ix, kora.pubkey(), &[&buyer, &kora]), &["InvalidDeliverWindow"]);
    }
}

#[test]
fn a_token_account_of_another_mint_is_refused() {
    let mut env = Env::ready(1_000_000);
    let buyer = env.buyer.insecure_clone();
    let seller = env.seller.insecure_clone();
    let other_mint = CreateMint::new(&mut env.svm, &seller).decimals(6).send().unwrap();
    let fake = CreateAccount::new(&mut env.svm, &seller, &other_mint).owner(&buyer.pubkey()).send().unwrap();
    MintTo::new(&mut env.svm, &seller, &other_mint, &fake, 1_000_000).send().unwrap();
    let error = env.try_open_call_as(&buyer, fake, 1).unwrap_err();
    assert!(error.contains("ConstraintTokenMint") || error.contains("2014"), "{error}");
}

#[test]
fn a_book_left_by_an_earlier_tenant_takes_no_new_calls_but_its_calls_still_settle() {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    let seller = env.seller.insecure_clone();
    env.deliver(call, &seller).unwrap();

    // The lease runs out and the stranger leases the plot.
    env.warp(2 * 86_400);
    let stranger = env.stranger.insecure_clone();
    let ix = env.lease_ix(PLOT, &stranger.pubkey(), env.stranger_usdc, &stranger.pubkey(), 1);
    env.send(ix, stranger.pubkey(), &[&stranger]).unwrap();

    let buyer = env.buyer.insecure_clone();
    let error = env.try_open_call_as(&buyer, env.buyer_usdc, 2).unwrap_err();
    assert!(error.contains("ConstraintSeeds") || error.contains("AccountNotInitialized"), "{error}");

    let before = env.balance(&env.seller_usdc);
    env.accept(call).unwrap();
    assert_eq!(env.balance(&env.seller_usdc) - before, PRICE - fee(PRICE));
}

// ---------- Delivering and accepting ----------

#[test]
fn accept_pays_the_seller_the_price_minus_one_percent_and_returns_the_rent() {
    let mut env = Env::ready(1_000_000);
    let kora_before = env.lamports(&env.kora.pubkey());
    let call = env.open_call(1);
    let seller = env.seller.insecure_clone();
    env.deliver(call, &seller).unwrap();
    let (seller_before, treasury_before) = (env.balance(&env.seller_usdc), env.balance(&env.treasury_usdc));
    env.accept(call).unwrap();

    assert_eq!(env.balance(&env.seller_usdc) - seller_before, PRICE - fee(PRICE));
    assert_eq!(env.balance(&env.treasury_usdc) - treasury_before, fee(PRICE));
    assert!(env.svm.get_account(&call.call).map_or(true, |a| a.lamports == 0), "call account closed");
    // Kora paid the transaction fees, but got the call's rent back.
    assert!(kora_before - env.lamports(&env.kora.pubkey()) < 100_000);
    let l = env.ledger(&seller.pubkey());
    assert_eq!((l.settled_calls, l.settled_volume, l.open_calls, l.escrowed), (1, PRICE, 0, 0));
    env.assert_books();
}

#[test]
fn a_price_change_after_opening_does_not_change_what_the_call_pays() {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    let seller = env.seller.insecure_clone();
    env.send(update_price_ix(&seller.pubkey(), PRICE * 10), seller.pubkey(), &[&seller]).unwrap();
    env.deliver(call, &seller).unwrap();
    let before = env.balance(&env.seller_usdc);
    env.accept(call).unwrap();
    assert_eq!(env.balance(&env.seller_usdc) - before, PRICE - fee(PRICE));
}

#[test]
fn only_the_tenant_delivers() {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    let stranger = env.stranger.insecure_clone();
    assert_error(env.deliver(call, &stranger), &["NotTenant"]);
}

#[test]
fn delivery_after_the_deadline_is_refused() {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    env.warp(i64::from(DELIVER_SECS) + 1);
    let seller = env.seller.insecure_clone();
    assert_error(env.deliver(call, &seller), &["DeliveryLate"]);
}

#[test]
fn only_the_buyer_accepts() {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    let seller = env.seller.insecure_clone();
    env.deliver(call, &seller).unwrap();
    let (stranger, seller_usdc) = (env.stranger.pubkey(), env.seller_usdc);
    assert_error(env.payout("accept", call, stranger, seller_usdc), &["NotBuyer"]);
}

#[test]
fn nothing_is_accepted_before_delivery() {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    assert_error(env.accept(call), &["WrongCallStatus"]);
}

#[test]
fn a_call_ends_only_once() {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    let seller = env.seller.insecure_clone();
    env.deliver(call, &seller).unwrap();
    env.accept(call).unwrap();
    assert_error(env.accept(call), &["AccountNotInitialized", "3012"]);
    let (stranger, buyer_usdc) = (env.stranger.pubkey(), env.buyer_usdc);
    env.warp(30 * 86_400);
    assert_error(env.refund("refund_expired", call, stranger, buyer_usdc), &["AccountNotInitialized", "3012"]);
}

#[test]
fn the_payout_goes_only_to_the_recorded_wallet() {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    let seller = env.seller.insecure_clone();
    env.deliver(call, &seller).unwrap();
    let (buyer, stranger_usdc) = (env.buyer.pubkey(), env.stranger_usdc);
    assert_error(env.payout("accept", call, buyer, stranger_usdc), &["WrongTokenOwner"]);
}

#[test]
fn the_rent_goes_back_only_to_whoever_paid_it() {
    let mut env = Env::ready(1_000_000);
    let mut call = env.open_call(1);
    let seller = env.seller.insecure_clone();
    env.deliver(call, &seller).unwrap();
    call.rent_payer = env.stranger.pubkey();
    assert_error(env.accept(call), &["ConstraintHasOne", "2001"]);
}

// ---------- Timeouts: every state has an exit anyone can trigger ----------

#[test]
fn anyone_settles_a_delivered_call_after_the_challenge_window() {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    let seller = env.seller.insecure_clone();
    env.deliver(call, &seller).unwrap();
    let (stranger, seller_usdc) = (env.stranger.pubkey(), env.seller_usdc);
    assert_error(env.payout("settle_after_window", call, stranger, seller_usdc), &["TooEarly"]);
    env.warp(CHALLENGE_SECS + 1);
    let before = env.balance(&env.seller_usdc);
    env.payout("settle_after_window", call, stranger, seller_usdc).unwrap();
    assert_eq!(env.balance(&env.seller_usdc) - before, PRICE - fee(PRICE));
    env.assert_books();
}

#[test]
fn anyone_refunds_the_buyer_when_the_seller_does_not_deliver() {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    let (stranger, buyer_usdc) = (env.stranger.pubkey(), env.buyer_usdc);
    assert_error(env.refund("refund_expired", call, stranger, buyer_usdc), &["TooEarly"]);
    env.warp(i64::from(DELIVER_SECS) + 1);
    let before = env.balance(&env.buyer_usdc);
    env.refund("refund_expired", call, stranger, buyer_usdc).unwrap();
    assert_eq!(env.balance(&env.buyer_usdc) - before, PRICE);
    let l = env.ledger(&env.seller.pubkey());
    assert_eq!((l.refunded_calls, l.bond, l.bond_locked), (1, 1_000_000, 0));
    env.assert_books();
}

#[test]
fn a_delivered_call_cannot_be_refunded_as_undelivered() {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    let seller = env.seller.insecure_clone();
    env.deliver(call, &seller).unwrap();
    env.warp(i64::from(DELIVER_SECS) + 1);
    let (stranger, buyer_usdc) = (env.stranger.pubkey(), env.buyer_usdc);
    assert_error(env.refund("refund_expired", call, stranger, buyer_usdc), &["WrongCallStatus"]);
}

// ---------- Disputes ----------

fn disputed() -> (Env, CallRef) {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    let seller = env.seller.insecure_clone();
    env.deliver(call, &seller).unwrap();
    let buyer = env.buyer.insecure_clone();
    env.dispute(call, &buyer).unwrap();
    (env, call)
}

#[test]
fn a_dispute_must_come_inside_the_challenge_window() {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    let seller = env.seller.insecure_clone();
    env.deliver(call, &seller).unwrap();
    env.warp(CHALLENGE_SECS + 1);
    let buyer = env.buyer.insecure_clone();
    assert_error(env.dispute(call, &buyer), &["WindowClosed"]);
}

#[test]
fn only_the_buyer_disputes() {
    let mut env = Env::ready(1_000_000);
    let call = env.open_call(1);
    let seller = env.seller.insecure_clone();
    env.deliver(call, &seller).unwrap();
    let stranger = env.stranger.insecure_clone();
    assert_error(env.dispute(call, &stranger), &["NotBuyer", "ConstraintSeeds"]);
}

#[test]
fn a_disputed_call_cannot_be_settled_by_waiting() {
    let (mut env, call) = disputed();
    env.warp(CHALLENGE_SECS + 1);
    let (stranger, seller_usdc) = (env.stranger.pubkey(), env.seller_usdc);
    assert_error(env.payout("settle_after_window", call, stranger, seller_usdc), &["WrongCallStatus"]);
}

#[test]
fn only_the_arbiter_resolves() {
    let (mut env, call) = disputed();
    let (stranger, buyer_usdc, seller_usdc) = (env.stranger.pubkey(), env.buyer_usdc, env.seller_usdc);
    assert_error(env.refund("resolve_for_buyer", call, stranger, buyer_usdc), &["NotArbiter"]);
    assert_error(env.payout("resolve_for_seller", call, stranger, seller_usdc), &["NotArbiter"]);
}

#[test]
fn a_buyer_who_wins_gets_the_refund_and_the_slashed_bond() {
    let (mut env, call) = disputed();
    let before = env.balance(&env.buyer_usdc);
    let buyer_usdc = env.buyer_usdc;
    env.refund("resolve_for_buyer", call, ARBITER, buyer_usdc).unwrap();
    assert_eq!(env.balance(&env.buyer_usdc) - before, 2 * PRICE);
    let l = env.ledger(&env.seller.pubkey());
    assert_eq!((l.bond, l.disputes_lost, l.slashed_total, l.open_calls), (1_000_000 - PRICE, 1, PRICE, 0));
    env.assert_books();
}

#[test]
fn a_seller_who_wins_is_paid() {
    let (mut env, call) = disputed();
    let before = env.balance(&env.seller_usdc);
    let seller_usdc = env.seller_usdc;
    env.payout("resolve_for_seller", call, ARBITER, seller_usdc).unwrap();
    assert_eq!(env.balance(&env.seller_usdc) - before, PRICE - fee(PRICE));
    let l = env.ledger(&env.seller.pubkey());
    assert_eq!((l.disputes_won, l.settled_calls, l.bond), (1, 1, 1_000_000));
    env.assert_books();
}

#[test]
fn an_unresolved_dispute_refunds_the_buyer_without_a_slash() {
    let (mut env, call) = disputed();
    let (stranger, buyer_usdc) = (env.stranger.pubkey(), env.buyer_usdc);
    assert_error(env.refund("refund_unresolved", call, stranger, buyer_usdc), &["TooEarly"]);
    env.warp(RESOLVE_SECS + 1);
    assert_error(env.refund("resolve_for_buyer", call, ARBITER, buyer_usdc), &["WindowClosed"]);
    let before = env.balance(&env.buyer_usdc);
    env.refund("refund_unresolved", call, stranger, buyer_usdc).unwrap();
    assert_eq!(env.balance(&env.buyer_usdc) - before, PRICE);
    assert_eq!(env.ledger(&env.seller.pubkey()).slashed_total, 0);
    env.assert_books();
}

// ---------- Bond ----------

#[test]
fn bond_backing_an_open_call_cannot_be_withdrawn() {
    let mut env = Env::ready(100_000);
    env.open_call(1);
    assert_error(env.withdraw_bond(100_000 - PRICE + 1), &["BondLocked"]);
    let before = env.balance(&env.seller_usdc);
    env.withdraw_bond(100_000 - PRICE).unwrap();
    assert_eq!(env.balance(&env.seller_usdc) - before, 100_000 - PRICE);
    env.assert_books();
}

#[test]
fn only_the_tenant_opens_a_book_or_moves_its_bond() {
    let mut env = Env::new();
    let stranger = env.stranger.insecure_clone();
    assert_error(env.open_ledger(&stranger), &["NotTenant"]);
    let seller = env.seller.insecure_clone();
    env.open_ledger(&seller).unwrap();
    env.post_bond(50_000).unwrap();
    let ix = env.bond_ix("withdraw_bond", &seller.pubkey(), env.stranger_usdc, 1);
    let mut ix = ix;
    ix.accounts[2] = AccountMeta::new_readonly(stranger.pubkey(), true);
    assert_error(env.send(ix, stranger.pubkey(), &[&stranger]), &["NotTenant"]);
}

// ---------- Many steps in random order ----------

/// Runs 300 random steps across three buyers and checks after each one that no USDC was
/// created or lost, that the vault covers bond plus escrow, and that locked bond equals escrow.
#[test]
fn random_sequences_never_break_the_books() {
    let mut env = Env::ready(400_000);
    let buyers = [env.buyer.insecure_clone(), env.stranger.insecure_clone()];
    let buyer_accounts = [env.buyer_usdc, env.stranger_usdc];
    let total = env.total_usdc();
    let mut open: Vec<(CallRef, usize, u8)> = Vec::new(); // call, buyer index, 0 open / 1 delivered / 2 disputed
    let mut seed: u64 = 0x5eed;
    let mut next = |n: u64| {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        (seed >> 33) % n
    };
    let mut nonce = 0u64;
    let seller = env.seller.insecure_clone();

    for _ in 0..300 {
        match next(8) {
            0 | 1 => {
                let b = next(2) as usize;
                nonce += 1;
                if let Ok(call) = env.try_open_call_as(&buyers[b], buyer_accounts[b], nonce) {
                    open.push((call, b, 0));
                }
            }
            2 if !open.is_empty() => {
                let i = next(open.len() as u64) as usize;
                if open[i].2 == 0 && env.deliver(open[i].0, &seller).is_ok() {
                    open[i].2 = 1;
                }
            }
            3 if !open.is_empty() => {
                let i = next(open.len() as u64) as usize;
                let (call, b, state) = open[i];
                let done = match state {
                    1 => env.payout("accept", call, buyers[b].pubkey(), env.seller_usdc).is_ok(),
                    2 if next(2) == 0 => env.refund("resolve_for_buyer", call, ARBITER, buyer_accounts[b]).is_ok(),
                    2 => env.payout("resolve_for_seller", call, ARBITER, env.seller_usdc).is_ok(),
                    _ => false,
                };
                if done {
                    open.remove(i);
                }
            }
            4 if !open.is_empty() => {
                let i = next(open.len() as u64) as usize;
                let (call, b, state) = open[i];
                if state == 1 && env.dispute(call, &buyers[b]).is_ok() {
                    open[i].2 = 2;
                }
            }
            5 => env.warp(next(900) as i64),
            6 => {
                let _ = env.withdraw_bond(1 + next(60_000));
            }
            7 => {
                let _ = env.post_bond(1 + next(60_000));
            }
            _ => {}
        }
        // Anyone may close what timed out.
        let stranger = env.stranger.pubkey();
        open.retain(|&(call, b, state)| {
            let closed = match state {
                0 => env.refund("refund_expired", call, stranger, buyer_accounts[b]).is_ok(),
                1 => env.payout("settle_after_window", call, stranger, env.seller_usdc).is_ok(),
                _ => env.refund("refund_unresolved", call, stranger, buyer_accounts[b]).is_ok(),
            };
            !closed
        });
        env.assert_books();
        assert_eq!(env.total_usdc(), total, "USDC was created or lost");
        assert_eq!(env.ledger(&seller.pubkey()).open_calls as usize, open.len());
    }
}
