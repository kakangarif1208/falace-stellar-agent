//! TradeJournal v2 — on-chain journal of the falace-stellar-agent paper trades.
//!
//! Every trade the agent makes is recorded on Stellar testnet so judges (and
//! anyone else) can verify the agent's history from the chain, not from a
//! screenshot. Prices and P/L are integers scaled by 1e7 (e.g. $0.1170 is
//! stored as 1_170_000) so the contract is fully deterministic — no floats.
//!
//! # v2 access control (the fix over v1)
//!
//! v1 let *anyone* call `record_trade`, so anyone could write fake trades
//! into the journal. v2 closes that hole:
//!
//! - `init(admin)` runs exactly once (a second init panics) and stores the
//!   admin; the admin also becomes the first recorder.
//! - Only the current recorder may call `record_trade` — they must sign the
//!   call (`recorder.require_auth()`), so an unauthenticated or wrong-account
//!   attempt fails in simulation with an auth error and never lands on-chain.
//! - Only the admin may call `set_recorder(new)` (again, signed) to rotate
//!   the recorder; the old recorder stops working immediately after.
//!
//! Storage note: trades live in persistent storage. Entries have a TTL like
//! everything on Soroban; extend it (`stellar contract extend`) if the
//! journal must outlive the default TTL.

#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, Address, Env, String, Symbol, Vec,
};

const TRADES: Symbol = symbol_short!("trades");
const ADMIN: Symbol = symbol_short!("admin");
const RECORDER: Symbol = symbol_short!("recorder");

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
    /// One-time setup. Stores `admin` (who may rotate the recorder) and
    /// makes the admin the first recorder. The admin must sign the call;
    /// a second init always fails.
    pub fn init(env: Env, admin: Address) {
        if env.storage().instance().has(&ADMIN) {
            panic!("already initialized");
        }
        admin.require_auth();
        env.storage().instance().set(&ADMIN, &admin);
        env.storage().instance().set(&RECORDER, &admin);
    }

    /// Change who may record trades. Only the admin, signing the call.
    pub fn set_recorder(env: Env, new_recorder: Address) {
        let admin: Address = env
            .storage()
            .instance()
            .get(&ADMIN)
            .unwrap_or_else(|| panic!("not initialized"));
        admin.require_auth();
        env.storage().instance().set(&RECORDER, &new_recorder);
    }

    /// Who may rotate the recorder (panics if the contract was never initialized).
    pub fn get_admin(env: Env) -> Address {
        env.storage()
            .instance()
            .get(&ADMIN)
            .unwrap_or_else(|| panic!("not initialized"))
    }

    /// Who may record trades right now (panics if never initialized).
    pub fn get_recorder(env: Env) -> Address {
        env.storage()
            .instance()
            .get(&RECORDER)
            .unwrap_or_else(|| panic!("not initialized"))
    }

    /// Record one trade. Returns the index of the stored trade.
    /// Only the current recorder may call this — they must sign the call,
    /// otherwise the invocation fails with an auth error.
    pub fn record_trade(
        env: Env,
        symbol: String,
        side: String,
        entry_price: i128,
        exit_price: i128,
        pnl: i128,
        timestamp: u64,
    ) -> u32 {
        let recorder: Address = env
            .storage()
            .instance()
            .get(&RECORDER)
            .unwrap_or_else(|| panic!("not initialized"));
        recorder.require_auth();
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
