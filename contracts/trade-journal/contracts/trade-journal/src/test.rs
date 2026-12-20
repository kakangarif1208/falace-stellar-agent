#![cfg(test)]

use crate::{Trade, TradeJournal, TradeJournalClient};
use soroban_sdk::testutils::Address as _;
use soroban_sdk::testutils::{MockAuth, MockAuthInvoke};
use soroban_sdk::{Address, Env, IntoVal, String, Val, Vec};

/// The real first paper trade: BUY 51.2820513 XLM @ $0.1170 (testnet),
/// timestamp 1797782576 (Dec 20, 2026 23:02 WIB).
const FIRST_TRADE_TS: u64 = 1_797_782_576;

fn client(env: &Env) -> TradeJournalClient<'_> {
    let contract_id = env.register(TradeJournal, ());
    TradeJournalClient::new(env, &contract_id)
}

/// Build the exact args of a `record_trade` call, as Vals, for a MockAuth.
fn record_trade_args(
    env: &Env,
    symbol: &str,
    side: &str,
    entry_price: i128,
    exit_price: i128,
    pnl: i128,
    timestamp: u64,
) -> Vec<Val> {
    let mut args = Vec::new(env);
    args.push_back(String::from_str(env, symbol).into_val(env));
    args.push_back(String::from_str(env, side).into_val(env));
    args.push_back(entry_price.into_val(env));
    args.push_back(exit_price.into_val(env));
    args.push_back(pnl.into_val(env));
    args.push_back(timestamp.into_val(env));
    args
}

/// A client + contract id pair, so tests can build MockAuth entries that
/// point at the deployed (registered) contract.
struct Setup<'a> {
    contract_id: Address,
    client: TradeJournalClient<'a>,
}

fn setup(env: &Env) -> Setup<'_> {
    let contract_id = env.register(TradeJournal, ());
    let client = TradeJournalClient::new(env, &contract_id);
    Setup {
        contract_id,
        client,
    }
}

/// Mock-auth entry: `signer` authorizes calling `fn_name` with `args` on the
/// contract. The caller must keep the returned `MockAuthInvoke` alive for as
/// long as the `MockAuth` is used.
fn mock_auth<'a>(
    signer: &'a Address,
    invoke: &'a MockAuthInvoke<'a>,
) -> MockAuth<'a> {
    MockAuth {
        address: signer,
        invoke,
    }
}

fn record_invoke<'a>(
    contract_id: &'a Address,
    args: Vec<Val>,
) -> MockAuthInvoke<'a> {
    MockAuthInvoke {
        contract: contract_id,
        fn_name: "record_trade",
        args,
        sub_invokes: &[],
    }
}

fn set_recorder_invoke<'a>(
    contract_id: &'a Address,
    new_recorder: Address,
    env: &Env,
) -> MockAuthInvoke<'a> {
    let mut args = Vec::new(env);
    args.push_back(new_recorder.into_val(env));
    MockAuthInvoke {
        contract: contract_id,
        fn_name: "set_recorder",
        args,
        sub_invokes: &[],
    }
}

#[test]
fn test_record_and_read_back() {
    let env = Env::default();
    env.mock_all_auths();
    let client = client(&env);
    let admin = Address::generate(&env);
    client.init(&admin);

    assert_eq!(client.trade_count(), 0);

    let idx = client.record_trade(
        &String::from_str(&env, "XLM"),
        &String::from_str(&env, "buy"),
        &1_170_000, // $0.1170 x 1e7
        &0,         // still open
        &0,
        &FIRST_TRADE_TS,
    );
    assert_eq!(idx, 0);
    assert_eq!(client.trade_count(), 1);

    let t: Trade = client.get_trade(&0);
    assert_eq!(t.symbol, String::from_str(&env, "XLM"));
    assert_eq!(t.side, String::from_str(&env, "buy"));
    assert_eq!(t.entry_price, 1_170_000);
    assert_eq!(t.exit_price, 0);
    assert_eq!(t.pnl, 0);
    assert_eq!(t.timestamp, FIRST_TRADE_TS);
}

#[test]
fn test_stats() {
    let env = Env::default();
    env.mock_all_auths();
    let client = client(&env);
    let admin = Address::generate(&env);
    client.init(&admin);

    // Win: +$0.12 (1_200_000 x 1e-7). Loss: -$0.05 (-500_000 x 1e-7).
    client.record_trade(
        &String::from_str(&env, "XLM"),
        &String::from_str(&env, "buy"),
        &1_170_000,
        &1_400_000,
        &1_200_000,
        &FIRST_TRADE_TS,
    );
    client.record_trade(
        &String::from_str(&env, "SOL"),
        &String::from_str(&env, "sell"),
        &600_000_000,
        &610_000_000,
        &-500_000,
        &FIRST_TRADE_TS,
    );

    let stats = client.get_stats();
    assert_eq!(stats.total_trades, 2);
    assert_eq!(stats.total_pnl, 700_000);
    assert_eq!(stats.wins, 1);
    assert_eq!(stats.losses, 1);
}

#[test]
#[should_panic(expected = "entry_price must be positive")]
fn test_rejects_bad_price() {
    let env = Env::default();
    env.mock_all_auths();
    let client = client(&env);
    let admin = Address::generate(&env);
    client.init(&admin);
    client.record_trade(
        &String::from_str(&env, "XLM"),
        &String::from_str(&env, "buy"),
        &0,
        &0,
        &0,
        &FIRST_TRADE_TS,
    );
}

#[test]
#[should_panic(expected = "side must be 'buy' or 'sell'")]
fn test_rejects_bad_side() {
    let env = Env::default();
    env.mock_all_auths();
    let client = client(&env);
    let admin = Address::generate(&env);
    client.init(&admin);
    client.record_trade(
        &String::from_str(&env, "XLM"),
        &String::from_str(&env, "hold"),
        &1_170_000,
        &0,
        &0,
        &FIRST_TRADE_TS,
    );
}

// ---- v2 access-control tests ----

#[test]
fn test_init_twice_fails() {
    let env = Env::default();
    env.mock_all_auths();
    let client = client(&env);
    let admin = Address::generate(&env);
    client.init(&admin);
    // Second init must panic, even from the same admin.
    let res = client.try_init(&admin);
    assert!(res.is_err());
}

#[test]
fn test_record_trade_rejects_non_recorder() {
    let env = Env::default();
    let s = setup(&env);
    let admin = Address::generate(&env);
    let attacker = Address::generate(&env);

    // init as admin (mock all auths just for setup)
    env.mock_all_auths();
    s.client.init(&admin);
    assert_eq!(s.client.get_recorder(), admin);

    // Attacker signs a record_trade for themselves — the contract requires
    // auth from the RECORDER, so this must fail.
    let args = record_trade_args(&env, "XLM", "buy", 1_170_000, 0, 0, FIRST_TRADE_TS);
    let invoke = record_invoke(&s.contract_id, args);
    let auth = mock_auth(&attacker, &invoke);
    let res = s.client.mock_auths(&[auth]).try_record_trade(
        &String::from_str(&env, "XLM"),
        &String::from_str(&env, "buy"),
        &1_170_000,
        &0,
        &0,
        &FIRST_TRADE_TS,
    );
    assert!(res.is_err());
    assert_eq!(s.client.trade_count(), 0);
}

#[test]
fn test_record_trade_accepts_recorder() {
    let env = Env::default();
    let s = setup(&env);
    let admin = Address::generate(&env);

    env.mock_all_auths();
    s.client.init(&admin);

    // The recorder (== admin after init) signs — must succeed.
    let args = record_trade_args(&env, "XLM", "buy", 1_170_000, 0, 0, FIRST_TRADE_TS);
    let invoke = record_invoke(&s.contract_id, args);
    let auth = mock_auth(&admin, &invoke);
    let idx = s
        .client
        .mock_auths(&[auth])
        .record_trade(
            &String::from_str(&env, "XLM"),
            &String::from_str(&env, "buy"),
            &1_170_000,
            &0,
            &0,
            &FIRST_TRADE_TS,
        );
    assert_eq!(idx, 0);
    assert_eq!(s.client.trade_count(), 1);
}

#[test]
fn test_set_recorder_rejects_non_admin() {
    let env = Env::default();
    let s = setup(&env);
    let admin = Address::generate(&env);
    let attacker = Address::generate(&env);
    let new_recorder = Address::generate(&env);

    env.mock_all_auths();
    s.client.init(&admin);

    // Attacker tries to rotate the recorder to themselves — must fail.
    let invoke = set_recorder_invoke(&s.contract_id, new_recorder.clone(), &env);
    let auth = mock_auth(&attacker, &invoke);
    let res = s
        .client
        .mock_auths(&[auth])
        .try_set_recorder(&new_recorder);
    assert!(res.is_err());
    assert_eq!(s.client.get_recorder(), admin);
}

#[test]
fn test_set_recorder_by_admin_rotates() {
    let env = Env::default();
    let s = setup(&env);
    let admin = Address::generate(&env);
    let new_recorder = Address::generate(&env);

    env.mock_all_auths();
    s.client.init(&admin);

    // Admin rotates the recorder — must succeed.
    let invoke = set_recorder_invoke(&s.contract_id, new_recorder.clone(), &env);
    let auth = mock_auth(&admin, &invoke);
    s.client
        .mock_auths(&[auth])
        .set_recorder(&new_recorder);
    assert_eq!(s.client.get_recorder(), new_recorder);

    // Old recorder (== admin) can no longer record.
    let args = record_trade_args(&env, "XLM", "buy", 1_170_000, 0, 0, FIRST_TRADE_TS);
    let invoke = record_invoke(&s.contract_id, args);
    let auth = mock_auth(&admin, &invoke);
    let res = s.client.mock_auths(&[auth]).try_record_trade(
        &String::from_str(&env, "XLM"),
        &String::from_str(&env, "buy"),
        &1_170_000,
        &0,
        &0,
        &FIRST_TRADE_TS,
    );
    assert!(res.is_err());
    assert_eq!(s.client.trade_count(), 0);

    // New recorder can record.
    let args = record_trade_args(&env, "XLM", "buy", 1_170_000, 0, 0, FIRST_TRADE_TS);
    let invoke = record_invoke(&s.contract_id, args);
    let auth = mock_auth(&new_recorder, &invoke);
    let idx = s.client.mock_auths(&[auth]).record_trade(
        &String::from_str(&env, "XLM"),
        &String::from_str(&env, "buy"),
        &1_170_000,
        &0,
        &0,
        &FIRST_TRADE_TS,
    );
    assert_eq!(idx, 0);
    assert_eq!(s.client.trade_count(), 1);
}
