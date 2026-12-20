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

## Testnet proof (Stellar testnet — verify in the explorer)

Explorer: https://stellar.expert/explorer/testnet

- **Agent paper trade — BUY 51.2820513 XLM, memo `BUY RSI42 S0.1170`**
  (ledger 6351784, successful, re-verified via Horizon):
  `9784bbe7b980b22c838c1f37195cb8fc2104a4256a57d5481335c543b176326f`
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
- Functions: `init`, `set_recorder`, `get_admin`, `get_recorder`,
  `record_trade`, `get_trade`, `trade_count`, `get_stats`.
  Verified read-back: `get_trade(0)` returns BUY XLM @ $0.1170 (the first
  paper trade), `trade_count` is 1. Source code in the repo under
  `contracts/trade-journal/` (Rust, soroban-sdk, 9 unit tests passing).
- **Access control (v2 security fix):** v1 let anyone call `record_trade`,
  so anyone could write fake trades into the journal. v2 only allows the
  designated recorder to record trades (signed call), only the admin can
  rotate the recorder, and `init` runs exactly once. A fake `record_trade`
  attempted from a random funded account was rejected before reaching the
  chain — the exact error was `Missing signing key for account
  GACW2NJPEAO7S3PAZEECBUKNYA3L7PL2UMFSAPPCDX6WVP5ERQPIMTL7` (the recorder's
  signature the contract demands), and `trade_count` stayed 1.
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

Demo video / live link: none (video is optional).
