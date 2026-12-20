//! TradeJournal — on-chain journal of the falace-stellar-agent paper trades.
//!
//! Every trade the agent makes is recorded on Stellar testnet so judges (and
//! anyone else) can verify the agent's history from the chain, not from a
//! screenshot. Prices and P/L are integers scaled by 1e7 (e.g. $0.1170 is
//! stored as 1_170_000) so the contract is fully deterministic — no floats.
//!
//! Storage note: trades live in persistent storage. Entries have a TTL like
//! everything on Soroban; extend it (`stellar contract extend`) if the
//! journal must outlive the default TTL.

#![no_std]
use soroban_sdk::{contract, contractimpl, contracttype, symbol_short, Env, String, Symbol, Vec};

const TRADES: Symbol = symbol_short!("trades");

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Trade {
    pub symbol: String,
    pub side: String, // "buy" or "sell"
    pub entry_price: i128, // price x 1e7
    pub exit_price: i128, // price x 1e7, 0 = still open
    pub pnl: i128,        // P/L in USD x 1e7 (may be negative)
    pub timestamp: u64,   // unix seconds
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Stats {
    pub total_trades: u32,
    pub total_pnl: i128, // sum of pnl, USD x 1e7
    pub wins: u32,
    pub losses: u32,
}

#[contract]
pub struct TradeJournal;

#[contractimpl]
impl TradeJournal {
    /// Record one trade. Returns the index of the stored trade.
    pub fn record_trade(
        env: Env,
        symbol: String,
        side: String,
        entry_price: i128,
        exit_price: i128,
        pnl: i128,
        timestamp: u64,
    ) -> u32 {
        if entry_price <= 0 {
            panic!("entry_price must be positive");
        }
        if side != String::from_str(&env, "buy") && side != String::from_str(&env, "sell") {
            panic!("side must be 'buy' or 'sell'");
        }
        let mut trades: Vec<Trade> = env
            .storage()
            .persistent()
            .get(&TRADES)
            .unwrap_or(Vec::new(&env));
        let index = trades.len();
        trades.push_back(Trade {
            symbol,
            side,
            entry_price,
            exit_price,
            pnl,
            timestamp,
        });
        env.storage().persistent().set(&TRADES, &trades);
        index
    }

    /// Read back one trade by index (panics if the index does not exist).
    pub fn get_trade(env: Env, index: u32) -> Trade {
        let trades: Vec<Trade> = env
            .storage()
            .persistent()
            .get(&TRADES)
            .unwrap_or(Vec::new(&env));
        trades.get(index).unwrap()
    }

    /// Number of trades recorded so far.
    pub fn trade_count(env: Env) -> u32 {
        let trades: Vec<Trade> = env
            .storage()
            .persistent()
            .get(&TRADES)
            .unwrap_or(Vec::new(&env));
        trades.len()
    }

    /// Aggregate stats over all recorded trades.
    pub fn get_stats(env: Env) -> Stats {
        let trades: Vec<Trade> = env
            .storage()
            .persistent()
            .get(&TRADES)
            .unwrap_or(Vec::new(&env));
        let mut total_pnl: i128 = 0;
        let mut wins: u32 = 0;
        let mut losses: u32 = 0;
        for t in trades.iter() {
            total_pnl += t.pnl;
            if t.pnl > 0 {
                wins += 1;
            } else if t.pnl < 0 {
                losses += 1;
            }
        }
        Stats {
            total_trades: trades.len(),
            total_pnl,
            wins,
            losses,
        }
    }
}

mod test;
