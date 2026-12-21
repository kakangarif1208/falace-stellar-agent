// falace-stellar-agent — AI agent trading/analisa XLM di Stellar TESTNET.
// Satu run = ambil harga nyata -> hitung sinyal (RSI + S/R + tren) -> forecast
// -> cek posisi paper yang terbuka (SL/TP) -> cek brake harian -> kalau sinyal
// BUY/SELL dan brake belum aktif, eksekusi 1 PAPER TRADE sebagai transaksi
// payment testnet nyata (memo = sinyal singkat) -> tulis log JSON.
//
// KEAMANAN (aturan keras):
// - TESTNET SAJA. Network passphrase Testnet, Horizon testnet.
// - Keypair EPHEMERAL: dibuat di memori proses ini saja, di-fund Friendbot
//   (10.000 test XLM), dipakai untuk transaksi, lalu DIBUANG saat proses
//   selesai. Secret key TIDAK PERNAH ditulis ke file, log, kode, atau laporan.
//   Yang dicatat hanya: public address + tx hash.
// - Gotcha riset: tujuan akun baru -> Operation.createAccount (bukan payment,
//   kalau tidak op_no_destination); setTimeout(180); memo teks maks 28 byte.
//
// ATURAN RISIKO TIM (paper, modal $60):
// - Notional per trade $1,20 (2% modal), stop loss 10% dari notional
//   => risiko maks $0,12 = 0,2% modal per trade. TP 20%.
// - Brake harian 2% ($1,20): kalau rugi terealisasi hari ini sudah >= $1,20,
//   agent berhenti buka trade baru hari itu (tetap mencatat analisa).
// - Maks 10 posisi terbuka per sisi: risiko harian terburuk
//   10 x $0,12 = $1,20 = tepat brake 2%, jadi aturan 1%/2% tetap utuh.
//   Ukuran trade dikecilkan supaya banyak posisi (banyak TX on-chain) tetap
//   muat di dalam brake — modal paper tetap $60, ini testnet, bukan uang asli.
import * as StellarSdk from "@stellar/stellar-sdk";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getSpotPrice, getKlines } from "./price.js";
import { computeSignal } from "./signals.js";
import { forecastXlm } from "./forecast.js";
import { recordTradeOnChain } from "./journal.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const LOG_DIR = path.join(ROOT, "logs");
const TRADES_LOG = path.join(LOG_DIR, "trades.json");
const STATE_FILE = path.join(LOG_DIR, "state.json");

const HORIZON = "https://horizon-testnet.stellar.org";
const FRIENDBOT = "https://friendbot.stellar.org";
const PAPER_CAPITAL_USD = 60;
const TRADE_NOTIONAL_USD = 1.2; // 2% modal
const MAX_RISK_USD = 0.12; // 0,2% modal
const DAILY_BRAKE_USD = 1.2; // 2% modal
const STOP_PCT = 0.1; // SL 10% dari harga entry
const TP_PCT = 0.2; // TP 20%
const MAX_OPEN_PER_SIDE = 10; // maks 10 posisi terbuka per sisi — risiko harian
// terburuk 10 x $0,12 = $1,20 = tepat brake 2%, jadi aturan 1%/2% tetap utuh.

const DRY_RUN = process.argv.includes("--dry-run");

// TradeJournal v2 contract (testnet) — every executed paper trade is also
// recorded on-chain here. The recorder key lives ONLY in the keystore file
// (mode 600); if it is missing, on-chain recording is skipped with one log
// line and the run continues — it never fails a run.
const JOURNAL_CONTRACT_ID = "CCQHRBZFMFIBYHIQQKC52PVPBSZQ6DKNETA2EPCFWVWA6ZSDGRTDWI7A";
const RECORDER_KEYSTORE = path.join(ROOT, "contracts", "trade-journal", "recorder-key.json");

async function loadJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}
async function saveJson(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2) + "\n");
}
const todayKey = () => new Date().toISOString().slice(0, 10);

/** Tutup posisi paper yang kena SL/TP pada harga sekarang. @returns realised P/L USD hari ini */
function settlePositions(state, price) {
  const settled = [];
  const stillOpen = [];
  for (const pos of state.openPositions) {
    let closeReason = null;
    let closePrice = null;
    if (pos.side === "BUY") {
      if (price <= pos.entry * (1 - STOP_PCT)) { closeReason = "STOP_LOSS"; closePrice = pos.entry * (1 - STOP_PCT); }
      else if (price >= pos.entry * (1 + TP_PCT)) { closeReason = "TAKE_PROFIT"; closePrice = pos.entry * (1 + TP_PCT); }
    } else {
      if (price >= pos.entry * (1 + STOP_PCT)) { closeReason = "STOP_LOSS"; closePrice = pos.entry * (1 + STOP_PCT); }
      else if (price <= pos.entry * (1 - TP_PCT)) { closeReason = "TAKE_PROFIT"; closePrice = pos.entry * (1 - TP_PCT); }
    }
    if (closeReason) {
      const pnl = pos.side === "BUY"
        ? ((closePrice - pos.entry) / pos.entry) * pos.notionalUsd
        : ((pos.entry - closePrice) / pos.entry) * pos.notionalUsd;
      settled.push({ ...pos, closeReason, closePrice: +closePrice.toFixed(6), pnlUsd: +pnl.toFixed(4), closedAt: new Date().toISOString() });
    } else stillOpen.push(pos);
  }
  state.openPositions = stillOpen;
  return settled;
}

async function main() {
  console.log("=== falace-stellar-agent | TESTNET ONLY ===");
  const t0 = Date.now();

  // 1. Data harga nyata + sinyal + forecast
  const { price, source } = await getSpotPrice();
  const klines1h = await getKlines("1h", 100);
  const klines15m = await getKlines("15m", 100);
  const signal = computeSignal(klines1h, klines15m, price);
  const forecast = await forecastXlm();
  console.log(`Harga XLM/USDT: $${price} (sumber: ${source})`);
  console.log(`Sinyal: ${signal.action} — ${signal.reasons.join(" | ")}`);
  console.log(`Forecast: ${forecast.direction} (confidence ${forecast.confidence}%, skor ${forecast.score})`);

  // 2. State paper trade + brake harian
  const state = await loadJson(STATE_FILE, { openPositions: [], dailyPnl: {} });
  const settled = settlePositions(state, price);
  for (const s of settled) {
    console.log(`Posisi ditutup: ${s.side} @ $${s.entry} -> $${s.closePrice} (${s.closeReason}) P/L $${s.pnlUsd}`);
  }
  const today = todayKey();
  const realizedToday = (state.dailyPnl[today] ?? 0) + settled.reduce((a, s) => a + s.pnlUsd, 0);
  state.dailyPnl[today] = +realizedToday.toFixed(4);
  const brakeActive = realizedToday <= -DAILY_BRAKE_USD;
  console.log(`P/L terealisasi hari ini: $${realizedToday.toFixed(2)} (brake 2% = -$${DAILY_BRAKE_USD}) — brake ${brakeActive ? "AKTIF, tidak buka trade baru" : "tidak aktif"}`);

  // 3. Keputusan trade
  const run = {
    timestamp: new Date().toISOString(),
    price, priceSource: source,
    signal: { action: signal.action, rsi1h: +signal.rsi1h.toFixed(2), rsi15m: +signal.rsi15m.toFixed(2), support: +signal.support.toFixed(4), resistance: +signal.resistance.toFixed(4), trend: signal.trend, reasons: signal.reasons },
    forecast: { direction: forecast.direction, confidence: forecast.confidence, score: forecast.score, reasons: forecast.reasons },
    settledPositions: settled,
    dailyPnlUsd: state.dailyPnl[today],
    brakeActive,
    trade: null,
  };

  if (signal.action === "HOLD") {
    console.log("Sinyal HOLD — tidak ada paper trade pada run ini.");
  } else if (brakeActive) {
    console.log("Brake harian aktif — sinyal diabaikan, tidak ada trade.");
    run.trade = { skipped: true, reason: "daily-brake-2pct" };
  } else if (state.openPositions.filter((p) => p.side === signal.action).length >= MAX_OPEN_PER_SIDE) {
    console.log(`Posisi ${signal.action} sudah ${MAX_OPEN_PER_SIDE} terbuka (maks) — tidak menambah posisi searah.`);
    run.trade = { skipped: true, reason: "position-already-open" };
  } else {
    // 4. Eksekusi paper trade di Stellar testnet (keypair ephemeral, di memori saja)
    const amountXlm = +(TRADE_NOTIONAL_USD / price).toFixed(7);
    const memoText = `${signal.action} RSI${signal.rsi1h.toFixed(0)} S${signal.support.toFixed(4)}`.slice(0, 28);
    console.log(`Paper trade: ${signal.action} ${amountXlm} XLM (~$${TRADE_NOTIONAL_USD}, risiko maks $${MAX_RISK_USD}) — memo: "${memoText}"`);

    if (DRY_RUN) {
      console.log("[dry-run] Transaksi TIDAK dikirim.");
      run.trade = { dryRun: true, side: signal.action, amountXlm, notionalUsd: TRADE_NOTIONAL_USD, memo: memoText };
    } else {
      const server = new StellarSdk.Horizon.Server(HORIZON);
      const agentKp = StellarSdk.Keypair.random(); // EPHEMERAL — secret hanya di memori
      const counterpartyKp = StellarSdk.Keypair.random(); // akun tujuan baru, juga ephemeral
      try {
        // Fund agent via Friendbot (10.000 test XLM, tanpa captcha)
        const fb = await fetch(`${FRIENDBOT}/?addr=${agentKp.publicKey()}`);
        if (!fb.ok) throw new Error(`Friendbot HTTP ${fb.status}`);
        const fbJson = await fb.json();
        console.log(`Friendbot OK — akun agent ${agentKp.publicKey()} ter-fund (tx ${fbJson.hash})`);

        const account = await server.loadAccount(agentKp.publicKey());
        // Tujuan akun BARU -> wajib createAccount (payment langsung gagal op_no_destination)
        const tx = new StellarSdk.TransactionBuilder(account, {
          fee: StellarSdk.BASE_FEE,
          networkPassphrase: StellarSdk.Networks.TESTNET,
        })
          .addOperation(StellarSdk.Operation.createAccount({
            destination: counterpartyKp.publicKey(),
            startingBalance: String(amountXlm),
          }))
          .addMemo(StellarSdk.Memo.text(memoText))
          .setTimeout(180)
          .build();
        tx.sign(agentKp);
        const res = await server.submitTransaction(tx);
        console.log(`TX BERHASIL — hash: ${res.hash}`);
        console.log(`Explorer: https://stellar.expert/explorer/testnet/tx/${res.hash}`);

        run.trade = {
          side: signal.action,
          amountXlm,
          notionalUsd: TRADE_NOTIONAL_USD,
          maxRiskUsd: MAX_RISK_USD,
          entryPrice: price,
          stopPrice: +(signal.action === "BUY" ? price * (1 - STOP_PCT) : price * (1 + STOP_PCT)).toFixed(6),
          takeProfitPrice: +(signal.action === "BUY" ? price * (1 + TP_PCT) : price * (1 - TP_PCT)).toFixed(6),
          memo: memoText,
          agentAddress: agentKp.publicKey(),
          counterpartyAddress: counterpartyKp.publicKey(),
          txHash: res.hash,
          explorerUrl: `https://stellar.expert/explorer/testnet/tx/${res.hash}`,
          ledger: res.ledger,
        };
        state.openPositions.push({
          side: signal.action, entry: price, notionalUsd: TRADE_NOTIONAL_USD,
          amountXlm, txHash: res.hash, openedAt: run.timestamp,
        });
      } finally {
        // Secret key tidak pernah ditulis ke mana pun; keypair hilang bersama proses.
      }

      // 4b. Catat trade ini di jurnal on-chain (TradeJournal v2). Kegagalan
      // di sini TIDAK menggagalkan run — trade tetap tercatat di log lokal.
      try {
        const j = await recordTradeOnChain({
          contractId: JOURNAL_CONTRACT_ID,
          trade: {
            symbol: "XLM",
            side: signal.action.toLowerCase(),
            entryPrice: price,
            exitPrice: 0,
            pnlUsd: 0,
            timestamp: Math.floor(Date.now() / 1000),
          },
          keystorePath: RECORDER_KEYSTORE,
        });
        if (j.skipped) {
          console.log("On-chain journal: recorder keystore not found — skipping on-chain record (paper trade still logged locally).");
        } else {
          console.log(`On-chain journal: trade recorded (index ${j.index}, tx ${j.txHash})`);
          run.trade.journalTxHash = j.txHash;
          run.trade.journalIndex = j.index;
        }
      } catch (e) {
        console.log(`On-chain journal: FAILED (${e.message}) — paper trade still logged locally.`);
      }
    }
  }

  // 5. Simpan log + state
  const trades = await loadJson(TRADES_LOG, []);
  trades.push(run);
  await saveJson(TRADES_LOG, trades);
  await saveJson(STATE_FILE, state);
  console.log(`Log tersimpan: logs/trades.json (${trades.length} run), logs/state.json`);
  console.log(`Selesai dalam ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
}

main().catch((e) => {
  console.error("AGENT GAGAL:", e.message);
  process.exit(1);
});
