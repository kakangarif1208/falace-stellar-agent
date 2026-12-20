# TradeJournal — Soroban contract (Stellar testnet)

On-chain journal of the `falace-stellar-agent` paper trades. Every trade the
agent makes is recorded on Stellar testnet so anyone can verify the agent's
history from the chain, not from a local log file.

## Live deployment (testnet) — v2 (current)

- **Contract ID:** `CCQHRBZFMFIBYHIQQKC52PVPBSZQ6DKNETA2EPCFWVWA6ZSDGRTDWI7A`
- **Deploy tx:** `6658e4bd3741e653eb7ab509242045f35a305430c87e0f0624caabc36a36a779`
  (ledger 6353368, 2026-12-20T18:14:56Z — successful)
- **`init(admin)` tx:** `1317a6b41b66199034ae083ee04104b765365c1e7282dbdc8aaef17b1a6a79bc`
  (ledger 6353371 — admin + first recorder = deployer
  `GACW2NJPEAO7S3PAZEECBUKNYA3L7PL2UMFSAPPCDX6WVP5ERQPIMTL7`)
- **First `record_trade` tx:** `6a52147d7d1b0de9b357496c33b4e461bec0f7656c9c67ffdf0203814c037e61`
  (ledger 6353376 — the real first paper trade: BUY XLM @ $0.1170)
- Explorer: https://stellar.expert/explorer/testnet/tx/6658e4bd3741e653eb7ab509242045f35a305430c87e0f0624caabc36a36a779
- Stellar Lab: https://lab.stellar.org/r/testnet/contract/CCQHRBZFMFIBYHIQQKC52PVPBSZQ6DKNETA2EPCFWVWA6ZSDGRTDWI7A

Verified read-back from the live ledger:

```json
get_trade(0) → {"entry_price":"1170000","exit_price":"0","pnl":"0","side":"buy","symbol":"XLM","timestamp":1797782576}
trade_count  → 1
get_stats    → {"losses":0,"total_pnl":"0","total_trades":1,"wins":0}
get_admin    → "GACW2NJPEAO7S3PAZEECBUKNYA3L7PL2UMFSAPPCDX6WVP5ERQPIMTL7"
get_recorder → "GACW2NJPEAO7S3PAZEECBUKNYA3L7PL2UMFSAPPCDX6WVP5ERQPIMTL7"
```

## Access control (v2 security fix)

v1 let *anyone* call `record_trade`, so anyone could write fake trades into
the journal. v2 closes that hole: `init(admin)` runs exactly once (a second
init panics); only the current recorder may call `record_trade` (they must
sign the call); only the admin may rotate the recorder via `set_recorder`
(also signed). A fake `record_trade` attempted on testnet from a random
funded account was rejected before reaching the chain — the exact error was
`Missing signing key for account GACW2NJPEAO7S3PAZEECBUKNYA3L7PL2UMFSAPPCDX6WVP5ERQPIMTL7`
— and `trade_count` stayed 1.

**v1 — superseded:** contract
`CD7QSRZFSTTGO4IKTM7XQH3O3G3DXI3I5DLS2MVMEJI65CR7XCCZJVH5` (deploy tx
`ee8290dd…`, `record_trade` tx `544a4100…`) had no access control; kept as
history.

## Functions

| Function | What it does |
|---|---|
| `init(admin)` | One-time setup. Stores the admin and makes the admin the first recorder. The admin must sign; a second init panics. |
| `set_recorder(new)` | Change the recorder. Admin only, signed. |
| `get_admin()` → `Address` | Who may rotate the recorder. |
| `get_recorder()` → `Address` | Who may record trades right now. |
| `record_trade(symbol, side, entry_price, exit_price, pnl, timestamp)` → `u32` | Append one trade, return its index. Only the recorder may call this (signed). Prices and P/L are integers scaled by 1e7 (e.g. $0.1170 = `1170000`) — no floats, fully deterministic. `side` must be `buy`/`sell`, `entry_price` must be > 0. |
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
cargo test -p trade-journal        # 9 unit tests
stellar contract build             # → target/wasm32v1-none/release/trade_journal.wasm

# deploy (testnet only). The v2 recorder key lives ONLY in
# contracts/trade-journal/recorder-key.json (mode 600, gitignored) — the
# agent reads it to record trades. Deploy with that key, then init:
stellar contract deploy \
  --wasm target/wasm32v1-none/release/trade_journal.wasm \
  --source-account <recorder-secret> --network testnet
stellar contract invoke --id <CONTRACT_ID> --network testnet \
  --source-account <recorder-secret> -- init \
  --admin <recorder-public-key>

# record a trade (example: the first paper trade)
stellar contract invoke --id <CONTRACT_ID> --network testnet \
  --source-account <recorder-secret> -- record_trade \
  --symbol XLM --side buy --entry-price 1170000 --exit-price 0 --pnl 0 \
  --timestamp 1797782576

# read back (read-only calls are simulated, not sent)
stellar contract invoke --id <CONTRACT_ID> --network testnet \
  --source-account <recorder-public-key> -- get_trade --index 0
stellar contract invoke --id <CONTRACT_ID> --network testnet \
  --source-account <recorder-public-key> -- trade_count
stellar contract invoke --id <CONTRACT_ID> --network testnet \
  --source-account <recorder-public-key> -- get_stats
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
