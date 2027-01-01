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
| 5 | Soroban contract "TradeJournal" v2 — on-chain trade journal with access control (testnet) | ✅ Deployed on testnet — contract `CCQHRBZFMFIBYHIQQKC52PVPBSZQ6DKNETA2EPCFWVWA6ZSDGRTDWI7A`, see § Soroban |
| 6 | LLM market sentiment + FinBERT companion (advisory, read-only) — hourly news + price read by a free OpenRouter LLM, plus a deterministic local FinBERT score on real-article RSS headlines; shown on the dashboards; never affects a signal or a trade | ✅ Working, see § LLM sentiment |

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

Live demo (public web page, snapshot 22 Dec 2026 01:03 WIB, in English):
https://muse.ai/s/dashboard-stellar-public-xbg7iyxulxuaxur/nY8EIM_3Y5c7XpiKTgn5Y4NSRB12yGeZbWBQjNKi9jo
— the full live dashboard runs from the repo as above; the public page is a
snapshot with links to verify every transaction in the explorer.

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

## Soroban — contract "TradeJournal" v2 (testnet)

On-chain trade journal: every trade the agent makes is recorded on the blockchain
(via the contract), so anyone can verify the trade history from the chain — not
only from a local log. Contract code in `contracts/trade-journal/`
(Rust + `soroban-sdk` 30, 9 unit tests passing). The agent records each executed
paper trade automatically (`src/journal.js`); if the recorder keystore is
missing, the agent skips the on-chain record with one log line and the run
continues — recording never fails a run.

**Contract ID (testnet, v2 — current):** `CCQHRBZFMFIBYHIQQKC52PVPBSZQ6DKNETA2EPCFWVWA6ZSDGRTDWI7A`
([view in Stellar Lab](https://lab.stellar.org/r/testnet/contract/CCQHRBZFMFIBYHIQQKC52PVPBSZQ6DKNETA2EPCFWVWA6ZSDGRTDWI7A))

**On-chain proof (verified via Horizon, `successful: true`):**

| Description | Tx hash |
|---|---|
| Deploy contract v2 (ledger 6353368, Dec 21, 2026 01:14 WIB) | `6658e4bd3741e653eb7ab509242045f35a305430c87e0f0624caabc36a36a779` |
| `init(admin)` — admin + first recorder = deployer (ledger 6353371) | `1317a6b41b66199034ae083ee04104b765365c1e7282dbdc8aaef17b1a6a79bc` |
| `record_trade` of the first paper trade — BUY XLM @ $0.1170, Dec 20, 2026 23:02 WIB (ledger 6353376) | `6a52147d7d1b0de9b357496c33b4e461bec0f7656c9c67ffdf0203814c037e61` |

**Read-back verification (straight from the testnet ledger):**

```json
get_trade(0) → {"entry_price":"1170000","exit_price":"0","pnl":"0","side":"buy","symbol":"XLM","timestamp":1797782576}
get_trade(20) → {"entry_price":"1048000","exit_price":"0","pnl":"0","side":"buy","symbol":"XLM","timestamp":1798844004}
trade_count  → 21
get_stats    → {"losses":0,"total_pnl":"0","total_trades":21,"wins":0}
get_admin    → "GACW2NJPEAO7S3PAZEECBUKNYA3L7PL2UMFSAPPCDX6WVP5ERQPIMTL7"
get_recorder → "GACW2NJPEAO7S3PAZEECBUKNYA3L7PL2UMFSAPPCDX6WVP5ERQPIMTL7"
```
(Read-back as of Jan 02, 2027 06:06 WIB; the first block above was verified
at deploy time, when `trade_count` was 1.)

**Security fix in v2 (access control):** v1 let *anyone* call `record_trade`,
so anyone could write fake trades into the journal. v2 closes that hole:
`init(admin)` runs exactly once (a second init panics) and stores the admin;
only the current recorder may call `record_trade` — they must sign the call
(`recorder.require_auth()`); only the admin may rotate the recorder via
`set_recorder(new)` (also signed). 9 unit tests cover the rules, including:
a non-recorder's `record_trade` fails, the recorder's succeeds, a second
`init` fails, `set_recorder` by a non-admin fails, and after rotation the old
recorder fails while the new one succeeds.

**Attack blocked — proven on testnet:** a fake `record_trade` (SELL XLM @
$0.1200) attempted from a random funded account that is *not* the recorder
was rejected before anything reached the chain. The Stellar CLI refused with
the exact error: `Missing signing key for account
GACW2NJPEAO7S3PAZEECBUKNYA3L7PL2UMFSAPPCDX6WVP5ERQPIMTL7` — it could not
produce the recorder's signature the contract demands. A Soroban RPC
simulation of the same attempt confirms the host itself requires an
authorization from the recorder address (`GACW2NJP…`) for that exact call,
with the signature left `void` (unsigned). `trade_count` stayed 1 at that time
— the fake trade never landed.

**Contract functions:** `init(admin)` (once only); `set_recorder(new)` (admin
only, signed); `get_admin()`; `get_recorder()`; `record_trade(symbol, side,
entry_price, exit_price, pnl, timestamp)` → trade index (prices & P/L are
integers × 1e7, e.g. $0.1170 = `1170000`, no floats so it stays deterministic);
`get_trade(index)`; `trade_count()`; `get_stats()` (total trades, total P/L,
wins, losses). Validation: `entry_price` must be > 0, `side` must be
`buy`/`sell`.

**v1 — superseded (kept as history):** contract
`CD7QSRZFSTTGO4IKTM7XQH3O3G3DXI3I5DLS2MVMEJI65CR7XCCZJVH5`, deploy tx
`ee8290dda36ce6e47cfeb2f92ce952d48ddceb18135bb2e1e1bc1e0735ee6f1b` (ledger
6352749), `record_trade` tx
`544a41004c3f09f8248ad3a2b52373232cb1ca370c887d4740b1341f393d286f` (ledger
6352752). v1 had no access control — anyone could record a trade — so it was
replaced by v2. Its one recorded trade (the same first paper trade) is
preserved here for the record; the live journal is v2.

**Rebuild & redeploy (requires Rust ≥ 1.84 + Stellar CLI 30.x):**

```bash
cd contracts/trade-journal
rustup target add wasm32v1-none
cargo test -p trade-journal   # 9 tests
stellar contract build        # → target/wasm32v1-none/release/trade_journal.wasm
# The v2 deployer/recorder key lives ONLY in contracts/trade-journal/recorder-key.json
# (mode 600, gitignored, testnet only) — the agent reads it to record trades.
# Deploy with that key as source account, then init with its public address:
stellar contract deploy --wasm target/wasm32v1-none/release/trade_journal.wasm \
  --source-account <recorder-secret> --network testnet
stellar contract invoke --id <CONTRACT_ID> --network testnet \
  --source-account <recorder-secret> -- init \
  --admin <recorder-public-key>
# Record a trade (example: the first paper trade):
stellar contract invoke --id <CONTRACT_ID> --network testnet \
  --source-account <recorder-secret> -- record_trade \
  --symbol XLM --side buy --entry-price 1170000 --exit-price 0 --pnl 0 \
  --timestamp 1797782576
```

**Honest note:** deploying from this server needs a workaround — the Stellar CLI
cannot go through this server's egress proxy (`client error (Connect)`), so deploys
use a small local forward proxy, `contracts/trade-journal/rpc-proxy.py` (which relays
JSON-RPC to `https://soroban-testnet.stellar.org` via curl), plus the flags
`--rpc-url http://127.0.0.1:8899 --network-passphrase "Test SDF Network ;
September 2015"`. On a normal laptop/VPS, deploy directly without the proxy.
Unlike v1 (whose deployer secret was discarded), the v2 recorder secret is kept
in `contracts/trade-journal/recorder-key.json` (mode 600, gitignored, never
committed) because the agent needs it to record future trades — it is testnet
only and holds no real value. Journal entries live in persistent storage —
like all Soroban data, they have a TTL; extend it with `stellar contract
extend` if the journal must live longer.

## Testnet transactions so far (verify in the explorer)

Explorer: https://stellar.expert/explorer/testnet

| Description | Tx hash |
|---|---|
| **Agent paper trade — BUY 51.2820513 XLM, memo `BUY RSI42 S0.1170`** (ledger 6351784, successful, re-verified via Horizon) | `9784bbe7b980b22c838c1f37195cb8fc2104a4256a57d5481335c543b176326f` |
| **Agent paper trade — BUY 10.7238606 XLM, memo `BUY RSI23 S0.1112`** (ledger 6366793, successful) | `8be45e4183d342d5bf2128ac4f49049f1e4e8a4b19a40ced215bfd88b32c9568` |
| **Agent paper trade — BUY 10.8205591 XLM, memo `BUY RSI16 S0.1106`** (ledger 6368232, successful) | `cac64f669ff5d678297e7c95c7f97dfc15a482b3772564ec943ca0f9c02dd69c` |
| **Agent paper trade — BUY 10.7816712 XLM, memo `BUY RSI21 S0.1106`** (ledger 6368959, successful) | `58805e1b312d36023cee7c6f39638db8bc2d2b232038f27cccfa05540872db92` |
| **Agent paper trade — BUY 10.8303249 XLM, memo `BUY RSI25 S0.1106`** (ledger 6372551, successful) | `298afb76014507531de1631360e4d1b511a8d570d141f6c63a7cca90a874f8dc` |
| **Agent paper trade — BUY 10.8108108 XLM, memo `BUY RSI28 S0.1106`** (ledger 6373271, successful) | `ab054104a71bb35952ab7d54d9858f7716e9693e46329f98faf9d148a6ae348f` |
| **Agent paper trade — BUY 10.8695652 XLM, memo `BUY RSI40 S0.1103`** (ledger 6379031, successful) | `a6806e0450f7622311dab1da476b81616469d603eba68b495945655f6ce65994` |
| **Agent paper trade — BUY 10.8695652 XLM, memo `BUY RSI35 S0.1101`** (ledger 6379751, successful) | `98026179dd0a5c2760472c1e0408a707b92913fa4fe84ad8a8b8cb08b729a432` |
| **Agent paper trade — BUY 10.9090909 XLM, memo `BUY RSI35 S0.1100`** (ledger 6380471, successful) | `e40114e33be72b268d6caed528bc360801d316b339c5833664a9c513c6047305` |
| **Agent paper trade — BUY 10.8499096 XLM, memo `BUY RSI39 S0.1100`** (ledger 6387671, successful) | `b79ec4013b6b740eafbdd765173bf18860b8a68433c6e84788483fbecf0ff564` |
| **Agent paper trade — BUY 10.5448155 XLM, memo `SELL RSI69 S0.1100`** (ledger 6389832, successful) | `b4e95e1259c9fee4767ab01a6b4f6d94425ad83935b4571f2ae756c2cb521c98` |
| **Agent paper trade — BUY 10.3448276 XLM, memo `SELL RSI77 S0.1100`** (ledger 6390551, successful) | `104ad1a7b16ada2e8bff03237b6b0cadb2bd77f67abe0e2e81c8e5133bedca30` |
| **Agent paper trade — BUY 10.4076323 XLM, memo `SELL RSI62 S0.1123`** (ledger 6409271, successful) | `33457651f301aeefa70745a493f7f5ca9fecb5d58b3b9c627188f6bbcfdbfedc` |
| **Agent paper trade — BUY 10.4895105 XLM, memo `SELL RSI65 S0.1123`** (ledger 6412151, successful) | `6eef6c6c6f4297c1eb86a70f98726c6b554e4fbea02f3479966d4624b8afeef3` |
| **Agent paper trade — BUY 10.4712042 XLM, memo `SELL RSI66 S0.1123`** (ledger 6412871, successful) | `25d3104834e5d5eae470f1d0143ec7791a03e5428bbeb50ba4a0ae8c7dd91667` |
| **Agent paper trade — BUY 10.3806228 XLM, memo `SELL RSI72 S0.1124`** (ledger 6413591, successful) | `a91f9a263b1e978df90f3bb44766dbbe7df174aad3729e957ac4b528438f68eb` |
| **Agent paper trade — BUY 10.3448276 XLM, memo `SELL RSI71 S0.1124`** (ledger 6414312, successful) | `0ec2882ece7e9dc348d6dac34e880515eb65199233fae07c3f8144511770cd29` |
| **Agent paper trade — BUY 10.3181427 XLM, memo `SELL RSI71 S0.1124`** (ledger 6415030, successful) | `17be83d176d7b4d97ecd61513b51e1ffdd228e54f0ee4df8e96319e96203f9ad` |
| **Agent paper trade — BUY 10.3270224 XLM, memo `SELL RSI67 S0.1124`** (ledger 6415750, successful) | `859748431b440794f11c2c9b0bb632a4a5da30150c81e810025b4639faa83e9c` |
| **Agent paper trade — BUY 10.2476516 XLM, memo `SELL RSI73 S0.1124`** (ledger 6416471, successful) | `ced856d269ad6b6dfc009e8d3bb530a794ee44c15c5f411bebdfec8a5e7aa09c` |
| **Agent paper trade — BUY 11.4503817 XLM, memo `BUY RSI39 S0.1043`** (ledger 6564070, successful) | `d2856afa228cd0aab33b18883f8f151908958bcfa2f16f814a92914cb399345f` |
| Friendbot funding of the agent account | `19d8528fa0302fb5ee5f7564509ad07f233fb4df8dddef2d96ec82b8a50db52c` |
| Friendbot USDC attempt (result: 10,000 XLM, 0 USDC — parameter ignored) | `dd67dfcbbf70a0be15d01f41c75d3ed69f905a08c854dab50a5a86e0a40050d9` |
| **Soroban TradeJournal — contract deploy** (ledger 6352749, successful) | `ee8290dda36ce6e47cfeb2f92ce952d48ddceb18135bb2e1e1bc1e0735ee6f1b` |
| **Soroban TradeJournal — `record_trade` of the first paper trade** (BUY XLM @ $0.1170, ledger 6352752, successful) | `544a41004c3f09f8248ad3a2b52373232cb1ca370c887d4740b1341f393d286f` |
| **Soroban TradeJournal v2 — contract deploy** (ledger 6353368, successful) | `6658e4bd3741e653eb7ab509242045f35a305430c87e0f0624caabc36a36a779` |
| **Soroban TradeJournal v2 — `init(admin)`** (ledger 6353371, successful) | `1317a6b41b66199034ae083ee04104b765365c1e7282dbdc8aaef17b1a6a79bc` |
| **Soroban TradeJournal v2 — `record_trade` of the first paper trade** (BUY XLM @ $0.1170, ledger 6353376, successful) | `6a52147d7d1b0de9b357496c33b4e461bec0f7656c9c67ffdf0203814c037e61` |
| **Soroban TradeJournal v2 — `record_trade` index 1** (BUY XLM @ $0.1119, ledger 6366818, successful) | `f92b05244e854b5e72f4ae9ffa879c2cd22571cec5a9d5f0d97d0f3a1ad311fa` |
| **Soroban TradeJournal v2 — `record_trade` index 2** (BUY XLM @ $0.1109, ledger 6368233, successful) | `cd76f1006182d7a0b8a25a0e8b4149d1ea3a424ab509f3f5d1f22cd397192129` |
| **Soroban TradeJournal v2 — `record_trade` index 3** (BUY XLM @ $0.1113, ledger 6368960, successful) | `f0d74074927cf267bce137ffb1f69020ed05be4745dea5816f130a3f8734788e` |
| **Soroban TradeJournal v2 — `record_trade` index 4** (BUY XLM @ $0.1108, ledger 6372552, successful) | `51046b866476389564d8ba8ceb9b62ef567aeada7f4c7cb8e217a606d6fff40e` |
| **Soroban TradeJournal v2 — `record_trade` index 5** (BUY XLM @ $0.1110, ledger 6373272, successful) | `3470daadbdde398e1e8ebfe629d3413abb888ffc1923db2117308912a84e548a` |
| **Soroban TradeJournal v2 — `record_trade` index 6** (BUY XLM @ $0.1104, ledger 6379032, successful) | `7b1d6fafaa3fc4803bc6f58a6a3928eaa1538ebb930a85e3746a847b15bf83bf` |
| **Soroban TradeJournal v2 — `record_trade` index 7** (BUY XLM @ $0.1104, ledger 6379752, successful) | `88fc38f7c8b647441c551c8f1c14e3d6964c3068949cef42e03e0105af95d036` |
| **Soroban TradeJournal v2 — `record_trade` index 8** (BUY XLM @ $0.1100, ledger 6380472, successful) | `2d71f65bb755ae7ec673b12dae5edcc995d44e5f2f607d17398a043c5e09be9a` |
| **Soroban TradeJournal v2 — `record_trade` index 9** (BUY XLM @ $0.1106, ledger 6387672, successful) | `8175e19187981a653e69fa668b88d3d175f4c87965989a0bd0bbb378498ca94d` |
| **Soroban TradeJournal v2 — `record_trade` index 10** (BUY XLM @ $0.1138, ledger 6389833, successful) | `33281215c38027b93f28318dc528d64feff2fb09ed9d2422c38e469af77569ba` |
| **Soroban TradeJournal v2 — `record_trade` index 11** (BUY XLM @ $0.1160, ledger 6390552, successful) | `04287fe60f79e93af546487aac26f97468ecdd0775ed6d298e934158388f1912` |
| **Soroban TradeJournal v2 — `record_trade` index 12** (BUY XLM @ $0.1153, ledger 6409272, successful) | `febcbe146d92df14a340a3cccae1c3c64b99f9ce904d7d6c2ee9cce57416eb98` |
| **Soroban TradeJournal v2 — `record_trade` index 13** (BUY XLM @ $0.1144, ledger 6412152, successful) | `5fdc9bb7fff43c6ba796511dc2c2d218a2c368f498a91605051bfbf3788f5e79` |
| **Soroban TradeJournal v2 — `record_trade` index 14** (BUY XLM @ $0.1146, ledger 6412872, successful) | `38638cf7ad8b095706d1f419ea41bc68bfa110e24a6ef631ad136c1cfc3c7c54` |
| **Soroban TradeJournal v2 — `record_trade` index 15** (BUY XLM @ $0.1156, ledger 6413592, successful) | `3b878e4a3474b45d70d314e9795e11d15bae2d2a2b093a12b590b3f38e9021cf` |
| **Soroban TradeJournal v2 — `record_trade` index 16** (BUY XLM @ $0.1160, ledger 6414314, successful) | `08fc6758876f883dee048fa371e60fd093b49a25f7328877192946a29d850dfe` |
| **Soroban TradeJournal v2 — `record_trade` index 17** (BUY XLM @ $0.1163, ledger 6415031, successful) | `d7918c08e08a926166d66bbc48061cc5b30e72ad8c7da3bb3ab17eeab64c2316` |
| **Soroban TradeJournal v2 — `record_trade` index 18** (BUY XLM @ $0.1162, ledger 6415751, successful) | `aa794f97cf5d7d0185e70572233f08ff3fddb321d16b8b8761c13212f4eebabc` |
| **Soroban TradeJournal v2 — `record_trade` index 19** (BUY XLM @ $0.1171, ledger 6416472, successful) | `9928dee0a4a40bcb0f0c26eeb62203e36eef04072904d82aad1538269829b038` |
| **Soroban TradeJournal v2 — `record_trade` index 20** (BUY XLM @ $0.1048, ledger 6564071, successful) | `04590266a45176290e5f31b5b6ecc35308ba3d6f58deeeac993837727d4c827f` |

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
Risk engine: $60 paper capital, $1.20 notional/trade, SL 10% → $0.12 risk (0.2%),
TP 20%, 2% daily brake ($1.20), max 10 open positions per side — small trades so
many on-chain transactions still fit inside the brake  src/agent.js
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

## LLM market sentiment (advisory, read-only)

Once an hour, `tools/sentiment.py` reads recent XLM/crypto market news
(DuckDuckGo Lite, free, no key) plus the live XLM price, and asks **one free
OpenRouter LLM call** for a market-sentiment score (bullish/bearish/neutral,
-100 to +100, with a short summary and drivers). The result is written to
`logs/sentiment.json` and shown on the dashboards.

**FinBERT companion (since 23 Dec 2026).** The same run also scores
real-article RSS headlines (Cointelegraph + Decrypt, up to 8 each) with
**ProsusAI/finbert running locally on CPU** (`tools/finbert_score.py`, model
weights cached — no API call, no quota used) and writes the deterministic
score beside the LLM score as the `"finbert"` field in `logs/sentiment.json`
(same −100 to +100 scale, mean of (P(positive) − P(negative)) × 100).
FinBERT never replaces the LLM: the LLM still writes the summary and
drivers. In the 23 Dec test FinBERT proved deterministic (two passes,
identical scores) and agreed with the LLM on the same input (FinBERT +1.33
vs LLM 0, both neutral); on 12 real-article RSS headlines it scored −27.7
bearish while the LLM said neutral. Both scores are shown so the reader can
see where they agree and where they disagree.

**Known FinBERT limits (honest).** It was trained on English stock-market
text, not crypto: in the test it scored a Korean treasury firm "planning to
sell all its Bitcoin" as neutral (+5.68), and "Bitcoin holds near $45K" as
strongly negative (−88) because the headline also mentioned falling chip
stocks. Peak RAM is ~736 MB, so it is tight on a 1 GB VPS — load-test there
before moving this layer to one.

**It never touches trading.** The agent never reads `sentiment.json`: no signal,
no trade, no journal entry and no risk rule is ever changed by the LLM or by
FinBERT. The sentiment is context for the human (and the judges), not an input
to execution — the trade stays deterministic and re-computable from price data
alone. If the news fetch, the LLM call, the RSS fetch or FinBERT fails, the
script writes an "unavailable" entry for the failed part and keeps going.
Budget guard: max 20 LLM calls/day for this layer, combined with
the Metaculus bot's usage kept under 45/day against OpenRouter's 50/day free
tier; a rate limit just skips that hour.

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
