# falace-stellar-agent

An AI agent for XLM trading and analysis on **Stellar testnet** + forecasting +
an **x402 payment demo (USDC)** + a **realtime dashboard**. Built for the
**Stellar Hacks: Full Orbit** hackathon (submission deadline Dec 29, 2026 20:00 UTC).

> ⚠️ **TESTNET ONLY — ZERO real money, ZERO mainnet.** All accounts here are ephemeral
> (created in memory, discarded when the process ends), and all XLM is valueless test XLM
> from Friendbot. Never send real/mainnet assets to any address in this repo.

## What is this

The agent reads the **live XLM/USDT price** (Binance Vision, CoinGecko fallback),
computes signals from **RSI + support/resistance + SMA trend**, then executes
**paper trades** as real testnet payment transactions — every trade is a genuine
Stellar transaction with a memo carrying the signal, so judges can verify its
tx hash in the explorer. The team's risk rules are enforced off-chain by the agent:
**max 1% per trade, 2% daily brake**.

## Features

| # | Feature | Status |
|---|-------|--------|
| 1 | XLM trading/analysis agent (Node.js + `@stellar/stellar-sdk` 17.5.0) — RSI + S/R + trend signals, real testnet paper trades + signal memo, JSON log | ✅ Working, tx hash verified |
| 2 | XLM forecasting (up/down/neutral direction + confidence + reason + price source) | ✅ Working, in log + dashboard |
| 3 | x402 payments via the official OpenZeppelin testnet facilitator (`@x402/express` + `@x402/stellar` v2.34.0) — paid endpoint, $0.01 testnet USDC | ✅ Working end-to-end — settlement tx `9eecbd17…` verified, see § x402 |
| 4 | **Realtime dashboard** — price refreshes every 5 seconds, agent status every 10 seconds, no page reload | ✅ Working, proof below |
| 5 | Soroban contract "TradeJournal" — on-chain trade journal (testnet) | ✅ Deployed on testnet — contract `CD7QSRZFSTTGO4IKTM7XQH3O3G3DXI3I5DLS2MVMEJI65CR7XCCZJVH5`, see § Soroban |

## How to run

Prerequisites: **Node.js ≥ 22.12.0**. No build step, no `.env` file.

```bash
git clone <this-repo>
cd falace-stellar-agent
npm install
```

### 1. Agent (analysis + testnet paper trades)

```bash
npm run agent
# or without a transaction (signal check only): npm run agent:dry
```

One run = fetch the live price → compute the signal → forecast → check the open
paper position (SL/TP) → check the daily brake → if the signal is BUY/SELL and
the brake is not active, execute **1 paper trade** (a testnet payment to a new
ephemeral account via `createAccount`, memo = short signal, max 28 characters) →
write to `logs/`. Re-run any time; the agent never adds to a position that is
already open in the same direction. The agent also runs automatically once an
hour on a schedule, so the trade journal keeps growing without manual runs.

### 2. Realtime dashboard

```bash
npm run dashboard
# open http://localhost:8080
```

A small dependency-free server (`tools/serve.js`) that:

- serves `dashboard/index.html`,
- `GET /api/status` — reads `logs/trades.json` + `logs/state.json` **straight
  from disk on every request**, so the dashboard updates as soon as the agent
  finishes a run (no server restart, no page reload),
- `GET /api/price` — proxies the XLM price from Binance Vision (24h ticker +
  1h klines for the sparkline), CoinGecko fallback — this proxy avoids CORS.

The dashboard fetches `/api/price` every **5 seconds** and `/api/status` every
**10 seconds** and updates the DOM. Shown live: XLM price + 24h change + 24h
volume + high/low, agent status (when it last ran), latest signal + RSI +
support/resistance + reason, open paper trade position, trade history from the log,
latest forecast, plus a **LIVE** indicator + last-update timestamp.

> Plain `file://` is **NOT enough** for the realtime dashboard (fetches to the API
> will be blocked by CORS / local files) — always run it via `npm run dashboard`.

### 3. Forecast only

```bash
npm run forecast
```

### 4. x402 demo (server + client)

```bash
# Terminal 1 — server (needs a testnet facilitator API key, generated free with no auth):
curl https://channels.openzeppelin.com/testnet/gen   # copy its "apiKey"
X402_FACILITATOR_API_KEY=<key> npm run x402
# Terminal 2 — check for 402:
curl -i http://localhost:3000/premium-signal
# Terminal 3 — client (needs testnet USDC, see below):
node src/x402-client.js http://localhost:3000/premium-signal
```

**Honest x402 status (Dec 20, 2026):** the server is **proven** to answer `HTTP 402` +
the `PAYMENT-REQUIRED` header (scheme `exact`, network `stellar:testnet`,
amount `100000` = $0.01 USDC, 7 decimals, asset = testnet USDC contract
`CBIELTK6...`, `areFeesSponsored: true`). The client is **proven** to reach the
point of waiting for funds: it creates an ephemeral payer, funds XLM via Friendbot,
installs the USDC trustline, then polls the balance. **Full payment COMPLETED
Dec 20, 2026 ~23:35 WIB** (see below) — the Circle faucet requires a captcha and
cannot be scripted, so claiming USDC is a manual step.

**Bug found and fixed (Dec 20, 2026 ~23:23 WIB):** the 20 USDC finally arrived in
the first payer, the client proceeded to pay, but the facilitator **failed to
settle**: `Stellar trustline is missing for account GBYIDBJ5... (payTo) — HostError:
Error(Contract, #13)`. Cause: the server created a random receiver account (`payTo`)
but never funded it or installed a USDC trustline, so the facilitator could not
send USDC to it. Fix: the server now funds `payTo` via Friendbot + installs the
USDC trustline at startup (`preparePayTo()` in `src/x402-server.js`, fail-fast) —
verified on Horizon (trustline present, XLM 10,000). The first 20 USDC is stuck in
the old payer (its ephemeral key was lost when the process died; testnet, no value).

**FULL PAYMENT COMPLETED (Dec 20, 2026 ~23:35 WIB):** retry with a new payer
`GADKDOF5GMI7B7N5UWBNHB4ESQLXMKYGARFLIKR77UTPC7MEJTA2TIWG` — 20 USDC arrived
(~10 minutes), the client paid $0.01, the facilitator settled, the server answered
HTTP 200 `{"paid":true}`. Settlement tx (verified via Horizon, `successful: true`,
ledger 6352176): `9eecbd176ba8c863553220566d3bbf7faa9b9ca618ad34533db4b487046bf697` —
contract call `transfer` of 0.01 USDC (100000, 7 decimals) from payer to payTo
`GD24YFXDXPN3H776AUPY2WOP4DSUJNX2HQG5VAINHIXJVWGYSUQSQYHF`; payer balance
afterwards 19.99 USDC. x402 is now complete end-to-end (402 → sign → settle → 200).

**Kakang's manual step (~1 minute, from a phone) to complete the payment:**

1. Run `node src/x402-client.js` — note the **payer address** it prints
   (a one-time-use testnet account, ephemeral).
2. Open https://faucet.circle.com/ on a phone → select network **Stellar, Testnet**.
3. Paste that payer address → solve the captcha → claim.
4. The script detects the USDC balance (polls every 15 seconds, max 20 minutes), then
   automatically: request → 402 → sign auth-entry → send `PAYMENT-SIGNATURE` →
   facilitator settles → prints the result + tx hash.

What was tried and **FAILED** (so don't repeat it): Friendbot with the parameter
`?addr=<G>&asset=USDC:<issuer>` — answered HTTP 200 but the transaction it sent
was still **10,000 XLM, 0 USDC** (tx
`dd67dfcbbf70a0be15d01f41c75d3ed69f905a08c854dab50a5a86e0a40050d9`).
Friendbot ignores the `asset` parameter.

## Soroban — contract "TradeJournal" (testnet)

On-chain trade journal: every trade the agent makes is recorded on the blockchain
(via the contract), so anyone can verify the trade history from the chain — not
only from a local log. Contract code in `contracts/trade-journal/`
(Rust + `soroban-sdk` 30, 4 unit tests passing).

**Contract ID (testnet):** `CD7QSRZFSTTGO4IKTM7XQH3O3G3DXI3I5DLS2MVMEJI65CR7XCCZJVH5`
([view in Stellar Lab](https://lab.stellar.org/r/testnet/contract/CD7QSRZFSTTGO4IKTM7XQH3O3G3DXI3I5DLS2MVMEJI65CR7XCCZJVH5))

**On-chain proof (verified via Horizon, `successful: true`):**

| Description | Tx hash |
|---|---|
| Deploy contract (ledger 6352749, Dec 21, 2026 00:23 WIB) | `ee8290dda36ce6e47cfeb2f92ce952d48ddceb18135bb2e1e1bc1e0735ee6f1b` |
| `record_trade` of the first paper trade — BUY XLM @ $0.1170, Dec 20, 2026 23:02 WIB (ledger 6352752) | `544a41004c3f09f8248ad3a2b52373232cb1ca370c887d4740b1341f393d286f` |

**Read-back verification (straight from the testnet ledger):**

```json
get_trade(0) → {"entry_price":"1170000","exit_price":"0","pnl":"0","side":"buy","symbol":"XLM","timestamp":1797782576}
trade_count  → 1
get_stats    → {"losses":0,"total_pnl":"0","total_trades":1,"wins":0}
```

**Contract functions:** `record_trade(symbol, side, entry_price, exit_price,
pnl, timestamp)` → trade index (prices & P/L are integers × 1e7, e.g. $0.1170 =
`1170000`, no floats so it stays deterministic); `get_trade(index)`;
`trade_count()`; `get_stats()` (total trades, total P/L, wins, losses).
Validation: `entry_price` must be > 0, `side` must be `buy`/`sell`.

**Rebuild & redeploy (requires Rust ≥ 1.84 + Stellar CLI 30.x):**

```bash
cd contracts/trade-journal
rustup target add wasm32v1-none
cargo test -p trade-journal   # 4 tests
stellar contract build        # → target/wasm32v1-none/release/trade_journal.wasm
stellar keys generate <name> --network testnet --fund   # ephemeral deployer account
stellar contract deploy --wasm target/wasm32v1-none/release/trade_journal.wasm \
  --source-account <name> --network testnet
# Record a trade (example: the first paper trade):
stellar contract invoke --id <CONTRACT_ID> --network testnet \
  --source-account <name> -- record_trade \
  --symbol XLM --side buy --entry-price 1170000 --exit-price 0 --pnl 0 \
  --timestamp 1797782576
```

**Honest note:** deploying from this server needs a workaround — the Stellar CLI
cannot go through this server's egress proxy (`client error (Connect)`), so deploys
use a small local forward proxy, `contracts/trade-journal/rpc-proxy.py` (which relays
JSON-RPC to `https://soroban-testnet.stellar.org` via curl), plus the flags
`--rpc-url http://127.0.0.1:8899 --network-passphrase "Test SDF Network ;
September 2015"`. On a normal laptop/VPS, deploy directly without the proxy.
The ephemeral deployer account's secret key was discarded after deployment
(identity file deleted); only its public address is recorded in this repo. Journal
entries live in persistent storage — like all Soroban data, they have a TTL;
extend it with `stellar contract extend` if the journal must live longer.

## Testnet transactions so far (verify in the explorer)

Explorer: https://stellar.expert/explorer/testnet

| Description | Tx hash |
|---|---|
| **Agent paper trade — BUY 51.2820513 XLM, memo `BUY RSI42 S0.1170`** (ledger 6351784, successful, re-verified via Horizon) | `9784bbe7b980b22c838c1f37195cb8fc2104a4256a57d5481335c543b176326f` |
| Friendbot funding of the agent account | `19d8528fa0302fb5ee5f7564509ad07f233fb4df8dddef2d96ec82b8a50db52c` |
| Friendbot USDC attempt (result: 10,000 XLM, 0 USDC — parameter ignored) | `dd67dfcbbf70a0be15d01f41c75d3ed69f905a08c854dab50a5a86e0a40050d9` |
| **Soroban TradeJournal — contract deploy** (ledger 6352749, successful) | `ee8290dda36ce6e47cfeb2f92ce952d48ddceb18135bb2e1e1bc1e0735ee6f1b` |
| **Soroban TradeJournal — `record_trade` of the first paper trade** (BUY XLM @ $0.1170, ledger 6352752, successful) | `544a41004c3f09f8248ad3a2b52373232cb1ca370c887d4740b1341f393d286f` |

- Agent address (first run, ephemeral — secret discarded):
  `GDJ437GOF4KYLIAWHYDUCUQP45ZJAVQLUZQKP6KFV52BYRUAUC4KQMUH`
- Paper-trade destination account (ephemeral, `createAccount` 51.2820513 XLM):
  `GCWGPFWTBDZG54E4Q6TPNPW2T35S3C32ICOJFFTT3WCCTN4HDVISMERJ`

## Realtime dashboard proof (Dec 20, 2026 ~23:03 WIB)

Two `/api/price` fetches 6 seconds apart — the numbers **changed**, they are not
pasted in:

| | Fetch #1 (16:03:07Z) | Fetch #2 (16:03:14Z) |
|---|---|---|
| XLM price | $0.1170 | **$0.1171** |
| 24h change | -2.174% | **-2.09%** |
| 24h volume | 33,245,945 XLM | **33,248,043 XLM** |

And `/api/status` changed too, **without restarting the dashboard server**: `runs: 1` →
`runs: 2` after the agent ran a second time (the second run recorded another BUY
signal but skipped the trade because a BUY position was already open).

## How it works

```
Live price (Binance Vision / CoinGecko)
        │  src/price.js
        ▼
Signal: RSI(14) 1h + 15m, 24h support/resistance, SMA20 vs SMA50   src/signals.js
  BUY  = RSI < 45 on both timeframes + price ≤1.5% above support
  SELL = RSI > 60 + price ≤1.5% below resistance
  otherwise HOLD (the agent never forces a trade)
        │
        ▼
Forecast combined score (RSI 40 + trend 30 + 24h momentum 30)      src/forecast.js
        │
        ▼
Risk engine: $60 paper capital, $6 notional/trade, SL 10% → $0.60 risk (1%),
TP 20%, 2% daily brake ($1.20)                                     src/agent.js
        │
        ▼
Stellar testnet: Friendbot → createAccount (new account) + signal memo
        │  Horizon https://horizon-testnet.stellar.org, setTimeout(180)
        ▼
logs/trades.json + logs/state.json  →  realtime dashboard (tools/serve.js)
```

**Paper trade — an honest note on what it means:** the on-chain transaction is a
*signal journal* — a testnet payment to a new ephemeral account with a signal memo.
The paper position (entry, SL, TP, P/L in USD) is tracked off-chain in
`logs/state.json`; SL/TP settlement is evaluated on every agent run against the
live price. Testnet transactions move no economic value whatsoever.

## Repository structure

```
falace-stellar-agent/
├── src/
│   ├── agent.js        # main agent: signals + risk + testnet execution + logging
│   ├── price.js        # XLM price (Binance Vision, CoinGecko fallback)
│   ├── signals.js      # RSI, SMA, support/resistance, signal logic
│   ├── forecast.js     # XLM forecasting (can run standalone)
│   ├── x402-server.js  # x402 demo server (Express + @x402/express, $0.01 USDC)
│   └── x402-client.js  # x402 client: fund, trustline, wait for USDC, pay
├── dashboard/
│   └── index.html      # realtime dashboard (auto-refresh 5s/10s, no reload)
├── tools/
│   └── serve.js        # realtime dashboard server (Node http, no dependencies)
├── logs/
│   ├── trades.json     # agent run history (signals, forecast, trades, tx hashes)
│   └── state.json      # open paper position + daily P/L
├── package.json
└── README.md
```

## Security

- **Secret keys are never written** to any file, log, code, or report. Keypairs
  are created with `Keypair.random()` in process memory and vanish when the process
  ends. Only public addresses + tx hashes are recorded.
- **There is no `.env` file** and no secret anywhere in this repo. The testnet x402
  facilitator API key is passed only as an environment variable when starting the server.
- Testnet only; no code touches mainnet.
- Gotchas handled: payments to a new account fail with `op_no_destination` → use
  `createAccount`; `setTimeout(180)` (not 30 — `tx_too_late` happened once); text
  memos max 28 bytes; Horizon rate limit 3,600 req/hour/IP (the agent makes only a
  few requests per run); `api.binance.com` returns 451 → use `data-api.binance.vision`.

## Known limitations / risks

1. **BUY signal vs a "down" forecast on the first run** — both are computed from
   the same indicators with different weights (signal: RSI oversold at support;
   forecast: SMA trend + negative 24h momentum). This is shown as-is in the log
   and dashboard, not hidden. Design note: the signal is **mean-reversion** (buy
   when RSI is oversold at support), while the forecast is **trend-following**
   (follows the SMA direction + momentum) — they can disagree, and that is by
   design, not a bug. This signal is a paper trade, not a recommendation.
2. **Testnet is reset periodically** (roughly every quarter) — testnet accounts and
   history can disappear on reset; the tx hashes in this README refer to the
   current testnet state.
3. The realtime dashboard needs its server (`npm run dashboard`); it cannot run
   from plain `file://` with manual reloads.

## License

MIT
