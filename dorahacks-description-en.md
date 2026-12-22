# DoraHacks submission description (English)

This file is the English version of the falace-stellar-agent submission
description for Stellar Hacks: Full Orbit on DoraHacks. Same content as the
submitted description — translated, not rewritten. Use it to paste into the
"Create a new Build" description field when updating the submission.

---

## Brief

AI agent for XLM trading and analysis on Stellar testnet + forecasting + an
x402 payment demo (USDC) + a realtime dashboard. Built for Stellar Hacks:
Full Orbit. TESTNET ONLY, no real money.

## What it does

The agent reads the live XLM/USDT price (Binance Vision, CoinGecko fallback),
computes signals from RSI + support/resistance + SMA trend, then executes paper
trades as real testnet payment transactions — every trade is a genuine Stellar
transaction with a memo carrying the signal, so judges can verify its tx hash
in the explorer. The team's risk rules are enforced off-chain by the agent:
max 1% per trade, 2% daily brake. The project also includes XLM forecasting
(direction + confidence + reason + price source) and a realtime dashboard
(price refreshes every 5 seconds, agent status every 10 seconds, no page reload).

## LLM market sentiment (advisory, read-only)

Once an hour, a script reads recent XLM/crypto market news plus the live XLM
price and asks one free OpenRouter LLM call for a market-sentiment score
(bullish/bearish/neutral, -100 to +100, with a short summary and drivers),
shown on the dashboards. Since 23 Dec 2026 the same run also scores
real-article RSS headlines (Cointelegraph + Decrypt) with ProsusAI/finbert
running locally on CPU — a deterministic score on the same −100 to +100
scale, shown beside the LLM score. FinBERT never replaces the LLM (the LLM
still writes the summary and drivers), and it is honest about its limits:
trained on stock-market text, not crypto, it once scored a treasury firm
"planning to sell all its Bitcoin" as neutral, and "Bitcoin holds near $45K"
as strongly negative because the headline also mentioned falling chip stocks.
It never touches trading: the agent never reads the sentiment output, so no
signal, trade, journal entry or risk rule is ever changed by the LLM or by
FinBERT. The sentiment is context for the reader, not an input to execution
— the trade stays deterministic and re-computable from price data alone. If
the news fetch, the LLM call, the RSS fetch or FinBERT fails, that hour is
recorded as unavailable and nothing else is affected.

## Testnet proof (Stellar testnet — verify in the explorer)

Explorer: https://stellar.expert/explorer/testnet

- **Agent paper trade — BUY 51.2820513 XLM, memo `BUY RSI42 S0.1170`**
  (ledger 6351784, successful, re-verified via Horizon):
  `9784bbe7b980b22c838c1f37195cb8fc2104a4256a57d5481335c543b176326f`
- **Agent paper trade — BUY 10.7238606 XLM, memo `BUY RSI23 S0.1112`**
  (ledger 6366793, successful):
  `8be45e4183d342d5bf2128ac4f49049f1e4e8a4b19a40ced215bfd88b32c9568`
- **Agent paper trade — BUY 10.8205591 XLM, memo `BUY RSI16 S0.1106`**
  (ledger 6368232, successful):
  `cac64f669ff5d678297e7c95c7f97dfc15a482b3772564ec943ca0f9c02dd69c`
- **Agent paper trade — BUY 10.7816712 XLM, memo `BUY RSI21 S0.1106`**
  (ledger 6368959, successful):
  `58805e1b312d36023cee7c6f39638db8bc2d2b232038f27cccfa05540872db92`
- **Agent paper trade — BUY 10.8303249 XLM, memo `BUY RSI25 S0.1106`**
  (ledger 6372551, successful):
  `298afb76014507531de1631360e4d1b511a8d570d141f6c63a7cca90a874f8dc`
- **Agent paper trade — BUY 10.8108108 XLM, memo `BUY RSI28 S0.1106`**
  (ledger 6373271, successful):
  `ab054104a71bb35952ab7d54d9858f7716e9693e46329f98faf9d148a6ae348f`
- **Agent paper trade — BUY 10.8695652 XLM, memo `BUY RSI40 S0.1103`**
  (ledger 6379031, successful):
  `a6806e0450f7622311dab1da476b81616469d603eba68b495945655f6ce65994`
- **Agent paper trade — BUY 10.8695652 XLM, memo `BUY RSI35 S0.1101`**
  (ledger 6379751, successful):
  `98026179dd0a5c2760472c1e0408a707b92913fa4fe84ad8a8b8cb08b729a432`
- **Agent paper trade — BUY 10.9090909 XLM, memo `BUY RSI35 S0.1100`**
  (ledger 6380471, successful):
  `e40114e33be72b268d6caed528bc360801d316b339c5833664a9c513c6047305`
- **Agent paper trade — BUY 10.8499096 XLM, memo `BUY RSI39 S0.1100`**
  (ledger 6387671, successful):
  `b79ec4013b6b740eafbdd765173bf18860b8a68433c6e84788483fbecf0ff564`
- **x402 settlement — 0.01 USDC paid through the official OpenZeppelin
  testnet facilitator** (402 → sign → settle → HTTP 200 `{"paid":true}`,
  ledger 6352176, successful):
  `9eecbd176ba8c863553220566d3bbf7faa9b9ca618ad34533db4b487046bf697`

## Soroban contract "TradeJournal" v2 — deployed on Stellar testnet

- Contract ID (v2, current):
  `CCQHRBZFMFIBYHIQQKC52PVPBSZQ6DKNETA2EPCFWVWA6ZSDGRTDWI7A`
- Deploy tx: `6658e4bd3741e653eb7ab509242045f35a305430c87e0f0624caabc36a36a779`
  (ledger 6353368, successful)
- `init(admin)` tx: `1317a6b41b66199034ae083ee04104b765365c1e7282dbdc8aaef17b1a6a79bc`
  (ledger 6353371, successful)
- `record_trade` tx (first paper trade recorded on-chain):
  `6a52147d7d1b0de9b357496c33b4e461bec0f7656c9c67ffdf0203814c037e61`
  (ledger 6353376, successful)
- `record_trade` index 1 (BUY XLM @ $0.1119):
  `f92b05244e854b5e72f4ae9ffa879c2cd22571cec5a9d5f0d97d0f3a1ad311fa`
  (ledger 6366818, successful)
- `record_trade` index 2 (BUY XLM @ $0.1109):
  `cd76f1006182d7a0b8a25a0e8b4149d1ea3a424ab509f3f5d1f22cd397192129`
  (ledger 6368233, successful)
- `record_trade` index 3 (BUY XLM @ $0.1113):
  `f0d74074927cf267bce137ffb1f69020ed05be4745dea5816f130a3f8734788e`
  (ledger 6368960, successful)
- `record_trade` index 4 (BUY XLM @ $0.1108):
  `51046b866476389564d8ba8ceb9b62ef567aeada7f4c7cb8e217a606d6fff40e`
  (ledger 6372552, successful)
- `record_trade` index 5 (BUY XLM @ $0.1110):
  `3470daadbdde398e1e8ebfe629d3413abb888ffc1923db2117308912a84e548a`
  (ledger 6373272, successful)
- `record_trade` index 6 (BUY XLM @ $0.1104):
  `7b1d6fafaa3fc4803bc6f58a6a3928eaa1538ebb930a85e3746a847b15bf83bf`
  (ledger 6379032, successful)
- `record_trade` index 7 (BUY XLM @ $0.1104):
  `88fc38f7c8b647441c551c8f1c14e3d6964c3068949cef42e03e0105af95d036`
  (ledger 6379752, successful)
- `record_trade` index 8 (BUY XLM @ $0.1100):
  `2d71f65bb755ae7ec673b12dae5edcc995d44e5f2f607d17398a043c5e09be9a`
  (ledger 6380472, successful)
- `record_trade` index 9 (BUY XLM @ $0.1106):
  `8175e19187981a653e69fa668b88d3d175f4c87965989a0bd0bbb378498ca94d`
  (ledger 6387672, successful)
- Functions: `init`, `set_recorder`, `get_admin`, `get_recorder`,
  `record_trade`, `get_trade`, `trade_count`, `get_stats`.
  Verified read-back (Dec 22, 2026 01:00 WIB): `get_trade(0)` returns BUY XLM
  @ $0.1170 (the first paper trade), `get_trade(9)` returns BUY XLM @ $0.1106,
  `trade_count` is 10. Source code in the repo under
  `contracts/trade-journal/` (Rust, soroban-sdk, 9 unit tests passing).
- **Access control (v2 security fix):** v1 let anyone call `record_trade`,
  so anyone could write fake trades into the journal. v2 only allows the
  designated recorder to record trades (signed call), only the admin can
  rotate the recorder, and `init` runs exactly once. A fake `record_trade`
  attempted from a random funded account was rejected before reaching the
  chain — the exact error was `Missing signing key for account
  GACW2NJPEAO7S3PAZEECBUKNYA3L7PL2UMFSAPPCDX6WVP5ERQPIMTL7` (the recorder's
  signature the contract demands), and `trade_count` stayed 1 at that time.
- **v1 — superseded:** contract
  `CD7QSRZFSTTGO4IKTM7XQH3O3G3DXI3I5DLS2MVMEJI65CR7XCCZJVH5` (deploy tx
  `ee8290dd…`, `record_trade` tx `544a4100…`) had no access control and was
  replaced by v2; kept here as history.

## How to run

Repository: https://github.com/kakangarif1208/falace-stellar-agent

Prerequisites: Node.js ≥ 22.12.0. No build step, no `.env` file.

```bash
git clone https://github.com/kakangarif1208/falace-stellar-agent
cd falace-stellar-agent
npm install
npm run agent     # analysis + testnet paper trade (one run)
npm run dashboard # realtime dashboard at http://localhost:8080
```

The agent also runs automatically once an hour on a schedule, so the trade journal keeps growing.

x402 demo (server + client) needs a testnet facilitator API key, generated
free with no auth at https://channels.openzeppelin.com/testnet/gen — pass it
as `X402_FACILITATOR_API_KEY` when starting the server (`npm run x402`).
Claiming testnet USDC from the Circle faucet (https://faucet.circle.com/,
network Stellar Testnet) is a manual step — it requires a captcha.

Demo video: none yet (video is optional). Live demo dashboard (public web page, snapshot 22 Dec 2026 01:03 WIB): https://muse.ai/s/dashboard-stellar-public-xbg7iyxulxuaxur/nY8EIM_3Y5c7XpiKTgn5Y4NSRB12yGeZbWBQjNKi9jo
