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

## Soroban contract "TradeJournal" — deployed on Stellar testnet

- Contract ID:
  `CD7QSRZFSTTGO4IKTM7XQH3O3G3DXI3I5DLS2MVMEJI65CR7XCCZJVH5`
- Deploy tx: `ee8290dda36ce6e47cfeb2f92ce952d48ddceb18135bb2e1e1bc1e0735ee6f1b`
  (ledger 6352749, successful)
- `record_trade` tx (first paper trade recorded on-chain):
  `544a41004c3f09f8248ad3a2b52373232cb1ca370c887d4740b1341f393d286f`
  (ledger 6352752, successful)
- Functions: `record_trade`, `get_trade`, `trade_count`, `get_stats`.
  Verified read-back: `get_trade(0)` returns BUY XLM @ $0.1170 (the first
  paper trade). Source code in the repo under `contracts/trade-journal/`
  (Rust, soroban-sdk, 4 unit tests passing).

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
