# TradeJournal — Soroban contract (Stellar testnet)

On-chain journal of the `falace-stellar-agent` paper trades. Every trade the
agent makes is recorded on Stellar testnet so anyone can verify the agent's
history from the chain, not from a local log file.

## Live deployment (testnet)

- **Contract ID:** `CD7QSRZFSTTGO4IKTM7XQH3O3G3DXI3I5DLS2MVMEJI65CR7XCCZJVH5`
- **Deploy tx:** `ee8290dda36ce6e47cfeb2f92ce952d48ddceb18135bb2e1e1bc1e0735ee6f1b`
  (ledger 6352749, 2026-12-20T17:23:21Z — successful)
- **First `record_trade` tx:** `544a41004c3f09f8248ad3a2b52373232cb1ca370c887d4740b1341f393d286f`
  (ledger 6352752 — the real first paper trade: BUY XLM @ $0.1170)
- Explorer: https://stellar.expert/explorer/testnet/tx/ee8290dda36ce6e47cfeb2f92ce952d48ddceb18135bb2e1e1bc1e0735ee6f1b
- Stellar Lab: https://lab.stellar.org/r/testnet/contract/CD7QSRZFSTTGO4IKTM7XQH3O3G3DXI3I5DLS2MVMEJI65CR7XCCZJVH5

Verified read-back from the live ledger:

```json
get_trade(0) → {"entry_price":"1170000","exit_price":"0","pnl":"0","side":"buy","symbol":"XLM","timestamp":1797782576}
trade_count  → 1
get_stats    → {"losses":0,"total_pnl":"0","total_trades":1,"wins":0}
```

## Functions

| Function | What it does |
|---|---|
| `record_trade(symbol, side, entry_price, exit_price, pnl, timestamp)` → `u32` | Append one trade, return its index. Prices and P/L are integers scaled by 1e7 (e.g. $0.1170 = `1170000`) — no floats, fully deterministic. `side` must be `buy`/`sell`, `entry_price` must be > 0. |
| `get_trade(index)` → `Trade` | Read back one trade (panics if the index does not exist). |
| `trade_count()` → `u32` | Number of trades recorded. |
| `get_stats()` → `Stats` | `{ total_trades, total_pnl, wins, losses }` over all trades. |

Trades live in persistent storage. Like all Soroban data they have a TTL —
extend it with `stellar contract extend` if the journal must outlive the
default TTL.

## Build, test, deploy

Prerequisites: Rust ≥ 1.84, Stellar CLI 30.x.

```bash
# from this directory (contracts/trade-journal)
rustup target add wasm32v1-none
cargo test -p trade-journal        # 4 unit tests
stellar contract build             # → target/wasm32v1-none/release/trade_journal.wasm

# deploy (testnet only; deployer is an ephemeral Friendbot-funded account —
# its secret key is discarded right after use, never committed)
stellar keys generate <name> --network testnet --fund
stellar contract deploy \
  --wasm target/wasm32v1-none/release/trade_journal.wasm \
  --source-account <name> --network testnet

# record a trade (example: the first paper trade)
stellar contract invoke --id <CONTRACT_ID> --network testnet \
  --source-account <name> -- record_trade \
  --symbol XLM --side buy --entry-price 1170000 --exit-price 0 --pnl 0 \
  --timestamp 1797782576

# read back (read-only calls are simulated, not sent)
stellar contract invoke --id <CONTRACT_ID> --network testnet \
  --source-account <name> -- get_trade --index 0
stellar contract invoke --id <CONTRACT_ID> --network testnet \
  --source-account <name> -- trade_count
stellar contract invoke --id <CONTRACT_ID> --network testnet \
  --source-account <name> -- get_stats
```

## Note on this server

The Stellar CLI cannot reach the network directly from this VM (its HTTP
client ignores the egress proxy: `client error (Connect)`). Deploy and invoke
here go through `rpc-proxy.py` — a tiny local forward proxy that relays
JSON-RPC to `https://soroban-testnet.stellar.org` via curl:

```bash
python3 rpc-proxy.py &   # listens on http://127.0.0.1:8899
stellar contract deploy --wasm ... --source-account <name> --network testnet \
  --rpc-url http://127.0.0.1:8899 \
  --network-passphrase "Test SDF Network ; September 2015"
```

On a normal laptop/VPS, deploy directly without the proxy.
