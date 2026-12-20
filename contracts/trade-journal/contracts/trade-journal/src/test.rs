#![cfg(test)]

use crate::{Trade, TradeJournal, TradeJournalClient};
use soroban_sdk::{Env, String};

fn client(env: &Env) -> TradeJournalClient<'_> {
    let contract_id = env.register(TradeJournal, ());
    TradeJournalClient::new(env, &contract_id)
}

#[test]
fn test_record_and_read_back() {
    let env = Env::default();
    env.mock_all_auths();
    let client = client(&env);

    assert_eq!(client.trade_count(), 0);

    // The real first paper trade: BUY 51.2820513 XLM @ $0.1170 (testnet).
    let idx = client.record_trade(
        &String::from_str(&env, "XLM"),
        &String::from_str(&env, "buy"),
        &1_170_000, // $0.1170 x 1e7
        &0,         // still open
        &0,
        &1_766_250_000,
    );
    assert_eq!(idx, 0);
    assert_eq!(client.trade_count(), 1);

    let t: Trade = client.get_trade(&0);
    assert_eq!(t.symbol, String::from_str(&env, "XLM"));
    assert_eq!(t.side, String::from_str(&env, "buy"));
    assert_eq!(t.entry_price, 1_170_000);
    assert_eq!(t.exit_price, 0);
    assert_eq!(t.pnl, 0);
    assert_eq!(t.timestamp, 1_766_250_000);
}

#[test]
fn test_stats() {
    let env = Env::default();
    env.mock_all_auths();
    let client = client(&env);

    // Win: +$0.12 (1_200_000 x 1e-7). Loss: -$0.05 (-500_000 x 1e-7).
    client.record_trade(
        &String::from_str(&env, "XLM"),
        &String::from_str(&env, "buy"),
        &1_170_000,
        &1_400_000,
        &1_200_000,
        &1_766_250_000,
    );
    client.record_trade(
        &String::from_str(&env, "SOL"),
        &String::from_str(&env, "sell"),
        &600_000_000,
        &610_000_000,
        &-500_000,
        &1_766_250_100,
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
    client.record_trade(
        &String::from_str(&env, "XLM"),
        &String::from_str(&env, "buy"),
        &0,
        &0,
        &0,
        &1_766_250_000,
    );
}

#[test]
#[should_panic(expected = "side must be 'buy' or 'sell'")]
fn test_rejects_bad_side() {
    let env = Env::default();
    env.mock_all_auths();
    let client = client(&env);
    client.record_trade(
        &String::from_str(&env, "XLM"),
        &String::from_str(&env, "hold"),
        &1_170_000,
        &0,
        &0,
        &1_766_250_000,
    );
}
