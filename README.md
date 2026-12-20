# falace-stellar-agent

AI agent trading/analisa XLM di **Stellar testnet** + forecasting + demo pembayaran
**x402 (USDC)** + dashboard **realtime**. Dibangun untuk hackathon
**Stellar Hacks: Full Orbit** (deadline submit 29 Des 2026 20:00 UTC).

> ⚠️ **TESTNET SAJA — NOL uang asli, NOL mainnet.** Semua akun di sini ephemeral
> (dibuat di memori, dibuang setelah proses selesai), semua XLM adalah test XLM
> dari Friendbot yang tidak bernilai. Jangan pernah kirim aset asli/mainnet ke
> alamat mana pun di repo ini.

## Apa ini

Agent membaca harga **XLM/USDT nyata** (Binance Vision, fallback CoinGecko),
menghitung sinyal dari **RSI + support/resistance + tren SMA**, lalu mengeksekusi
**paper trade** sebagai transaksi payment **testnet nyata** — setiap trade adalah
transaksi Stellar sungguhan dengan memo berisi sinyal, jadi juri bisa memverifikasi
tx hash-nya di explorer. Aturan risiko tim ditegakkan off-chain oleh agent:
**maks 1% per trade, brake harian 2%**.

## Fitur

| # | Fitur | Status |
|---|-------|--------|
| 1 | Agent trading/analisa XLM (Node.js + `@stellar/stellar-sdk` 17.5.0) — sinyal RSI + S/R + tren, paper trade testnet nyata + memo sinyal, log JSON | ✅ Jalan, tx hash terverifikasi |
| 2 | Forecasting XLM (arah naik/turun/netral + confidence + alasan + sumber harga) | ✅ Jalan, masuk log + dashboard |
| 3 | Pembayaran x402 via facilitator resmi OpenZeppelin testnet (`@x402/express` + `@x402/stellar` v2.34.0) — endpoint berbayar $0.01 USDC testnet | ✅ Jalan end-to-end — settlement tx `9eecbd17…` terverifikasi, lihat § x402 |
| 4 | Dashboard **realtime** — harga refresh tiap 5 detik, status agent tiap 10 detik, tanpa reload halaman | ✅ Jalan, bukti di bawah |
| 5 | Soroban contract "TradeJournal" — jurnal trade on-chain (testnet) | ✅ Deployed testnet — contract `CD7QSRZFSTTGO4IKTM7XQH3O3G3DXI3I5DLS2MVMEJI65CR7XCCZJVH5`, lihat § Soroban |

## Cara menjalankan

Prasyarat: **Node.js ≥ 22.12.0**. Tidak ada build step, tidak ada `.env`.

```bash
git clone <repo-ini>
cd falace-stellar-agent
npm install
```

### 1. Agent (analisa + paper trade testnet)

```bash
npm run agent
# atau tanpa transaksi (cek sinyal saja): npm run agent:dry
```

Satu run = ambil harga nyata → hitung sinyal → forecast → cek posisi paper yang
terbuka (SL/TP) → cek brake harian → kalau sinyal BUY/SELL dan brake belum aktif,
eksekusi **1 paper trade** (payment testnet ke akun ephemeral baru via
`createAccount`, memo = sinyal singkat, maks 28 karakter) → tulis `logs/`.
Jalankan ulang kapan saja; agent tidak menambah posisi searah yang sudah terbuka.

### 2. Dashboard realtime

```bash
npm run dashboard
# buka http://localhost:8080
```

Server kecil tanpa dependensi (`tools/serve.js`) yang:

- menyajikan `dashboard/index.html`,
- `GET /api/status` — membaca `logs/trades.json` + `logs/state.json` **langsung
  dari disk setiap request**, jadi dashboard ikut berubah begitu agent selesai
  jalan (tanpa restart server, tanpa reload halaman),
- `GET /api/price` — mem-proxy harga XLM dari Binance Vision (ticker 24j +
  klines 1h untuk sparkline), fallback CoinGecko — proxy ini menghindari CORS.

Dashboard fetch `/api/price` tiap **5 detik** dan `/api/status` tiap **10 detik**
dan update DOM. Yang tampil live: harga XLM + perubahan 24j + volume 24j +
high/low, status agent (terakhir jalan jam berapa), sinyal terakhir + RSI +
support/resistance + alasan, posisi paper trade terbuka, riwayat trade dari log,
forecast terbaru, plus indikator **LIVE** + timestamp update terakhir.

> `file://` saja **tidak cukup** untuk dashboard realtime (fetch ke API akan
> diblokir CORS / file lokal) — selalu jalankan via `npm run dashboard`.

### 3. Forecast saja

```bash
npm run forecast
```

### 4. Demo x402 (server + client)

```bash
# Terminal 1 — server (butuh API key facilitator testnet, generate gratis tanpa auth):
curl https://channels.openzeppelin.com/testnet/gen   # salin "apiKey"-nya
X402_FACILITATOR_API_KEY=<key> npm run x402
# Terminal 2 — cek 402:
curl -i http://localhost:3000/premium-signal
# Terminal 3 — client (butuh USDC testnet, lihat bawah):
node src/x402-client.js http://localhost:3000/premium-signal
```

**Status jujur x402 (20 Des 2026):** server **terbukti** menjawab `HTTP 402` +
header `PAYMENT-REQUIRED` (scheme `exact`, network `stellar:testnet`,
amount `100000` = $0.01 USDC 7 desimal, aset = kontrak USDC testnet
`CBIELTK6...`, `areFeesSponsored: true`). Client **terbukti** sampai titik
menunggu dana: membuat payer ephemeral, fund XLM via Friendbot, pasang trustline
USDC, lalu polling saldo. **Pembayaran penuh SELESAI 20 Des 2026 ~23:35 WIB**
(lihat bawah) — Circle faucet butuh captcha dan tidak bisa di-script, jadi
klaim USDC-nya langkah manual.

**Bug yang ketemu + diperbaiki (20 Des 2026 ~23:23 WIB):** USDC 20 akhirnya masuk
ke payer pertama, client lanjut bayar, tapi facilitator **gagal settle**:
`Stellar trustline is missing for account GBYIDBJ5... (payTo) — HostError:
Error(Contract, #13)`. Penyebab: server membuat akun penerima (`payTo`) acak
tapi tidak pernah di-fund / dipasangi trustline USDC, jadi facilitator tidak
bisa mengirim USDC ke sana. Perbaikan: server kini fund `payTo` via Friendbot +
pasang trustline USDC saat startup (`preparePayTo()` di `src/x402-server.js`,
fail-fast) — terverifikasi di Horizon (trustline ada, XLM 10.000). 20 USDC
pertama nyangkut di payer lama (key ephemeral hilang bersama proses yang mati;
testnet, tanpa nilai).

**PEMBAYARAN PENUH SELESAI (20 Des 2026 ~23:35 WIB):** percobaan ulang dengan
payer baru `GADKDOF5GMI7B7N5UWBNHB4ESQLXMKYGARFLIKR77UTPC7MEJTA2TIWG` — USDC 20
masuk (~10 menit), client bayar $0,01, facilitator settle, server jawab HTTP 200
`{"paid":true}`. Tx settlement (terverifikasi via Horizon, `successful: true`,
ledger 6352176): `9eecbd176ba8c863553220566d3bbf7faa9b9ca618ad34533db4b487046bf697` —
contract call `transfer` USDC 0,01 (100000, 7 desimal) dari payer ke payTo
`GD24YFXDXPN3H776AUPY2WOP4DSUJNX2HQG5VAINHIXJVWGYSUQSQYHF`; saldo payer sesudahnya
19,99 USDC. x402 kini lengkap end-to-end (402 → sign → settle → 200).

**Langkah manual Kakang (~1 menit, dari HP) untuk menyelesaikan pembayaran:**

1. Jalankan `node src/x402-client.js` — catat **alamat payer** yang dicetak
   (akun testnet sekali pakai, ephemeral).
2. Buka https://faucet.circle.com/ di HP → pilih network **Stellar, Testnet**.
3. Paste alamat payer itu → selesaikan captcha → klaim.
4. Script mendeteksi saldo USDC (poll tiap 15 detik, maks 20 menit), lalu
   otomatis: request → 402 → sign auth-entry → kirim `PAYMENT-SIGNATURE` →
   facilitator settle → cetak hasil + tx hash.

Yang **sudah dicoba dan GAGAL** (jadi jangan ulangi): Friendbot dengan parameter
`?addr=<G>&asset=USDC:<issuer>` — dijawab HTTP 200 tapi transaksi yang dikirim
tetap **10.000 XLM, 0 USDC** (tx
`dd67dfcbbf70a0be15d01f41c75d3ed69f905a08c854dab50a5a86e0a40050d9`).
Parameter `asset` diabaikan Friendbot.

## Soroban — contract "TradeJournal" (testnet)

Jurnal trade on-chain: setiap trade yang dibuat agent dicatat di blockchain
(melalui contract), jadi riwayat trade bisa diverifikasi siapa pun dari chain —
bukan cuma dari log lokal. Kode contract di `contracts/trade-journal/`
(Rust + `soroban-sdk` 30, 4 unit test lolos).

**Contract ID (testnet):** `CD7QSRZFSTTGO4IKTM7XQH3O3G3DXI3I5DLS2MVMEJI65CR7XCCZJVH5`
([lihat di Stellar Lab](https://lab.stellar.org/r/testnet/contract/CD7QSRZFSTTGO4IKTM7XQH3O3G3DXI3I5DLS2MVMEJI65CR7XCCZJVH5))

**Bukti on-chain (terverifikasi via Horizon, `successful: true`):**

| Keterangan | Tx hash |
|---|---|
| Deploy contract (ledger 6352749, 21 Des 2026 00:23 WIB) | `ee8290dda36ce6e47cfeb2f92ce952d48ddceb18135bb2e1e1bc1e0735ee6f1b` |
| `record_trade` trade paper pertama — BUY XLM @ $0.1170, 20 Des 2026 23:02 WIB (ledger 6352752) | `544a41004c3f09f8248ad3a2b52373232cb1ca370c887d4740b1341f393d286f` |

**Verifikasi baca-balik (langsung dari ledger testnet):**

```json
get_trade(0) → {"entry_price":"1170000","exit_price":"0","pnl":"0","side":"buy","symbol":"XLM","timestamp":1797782576}
trade_count  → 1
get_stats    → {"losses":0,"total_pnl":"0","total_trades":1,"wins":0}
```

**Fungsi contract:** `record_trade(symbol, side, entry_price, exit_price,
pnl, timestamp)` → index trade (harga & P/L integer × 1e7, misal $0.1170 =
`1170000`, tanpa float agar deterministik); `get_trade(index)`;
`trade_count()`; `get_stats()` (total trade, total P/L, menang, kalah).
Validasi: `entry_price` harus > 0, `side` harus `buy`/`sell`.

**Bangun & deploy ulang (butuh Rust ≥ 1.84 + Stellar CLI 30.x):**

```bash
cd contracts/trade-journal
rustup target add wasm32v1-none
cargo test -p trade-journal   # 4 test
stellar contract build        # → target/wasm32v1-none/release/trade_journal.wasm
stellar keys generate <nama> --network testnet --fund   # akun deployer ephemeral
stellar contract deploy --wasm target/wasm32v1-none/release/trade_journal.wasm \
  --source-account <nama> --network testnet
# Catat trade (contoh: trade paper pertama):
stellar contract invoke --id <CONTRACT_ID> --network testnet \
  --source-account <nama> -- record_trade \
  --symbol XLM --side buy --entry-price 1170000 --exit-price 0 --pnl 0 \
  --timestamp 1797782576
```

**Catatan jujur:** deploy dari server ini butuh trik — Stellar CLI tidak bisa
lewat egress proxy server ini (`client error (Connect)`), jadi deploy memakai
forward proxy lokal kecil `contracts/trade-journal/rpc-proxy.py` (meneruskan
JSON-RPC ke `https://soroban-testnet.stellar.org` via curl) dan flag
`--rpc-url http://127.0.0.1:8899 --network-passphrase "Test SDF Network ;
September 2015"`. Di laptop/VPS biasa, deploy langsung tanpa proxy.
Secret key akun deployer ephemeral sudah dibuang setelah deploy (file identity
dihapus); hanya alamat publiknya yang tercatat di repo ini. Entri journal
tersimpan di persistent storage — seperti semua data Soroban, ada TTL-nya;
perpanjang dengan `stellar contract extend` bila jurnal harus hidup lama.

## Transaksi testnet yang sudah terjadi (verifikasi di explorer)

Explorer: https://stellar.expert/explorer/testnet

| Keterangan | Tx hash |
|---|---|
| **Paper trade agent — BUY 51.2820513 XLM, memo `BUY RSI42 S0.1170`** (ledger 6351784, sukses, terverifikasi ulang via Horizon) | `9784bbe7b980b22c838c1f37195cb8fc2104a4256a57d5481335c543b176326f` |
| Friendbot fund akun agent | `19d8528fa0302fb5ee5f7564509ad07f233fb4df8dddef2d96ec82b8a50db52c` |
| Percobaan Friendbot USDC (hasil: 10.000 XLM, 0 USDC — parameter diabaikan) | `dd67dfcbbf70a0be15d01f41c75d3ed69f905a08c854dab50a5a86e0a40050d9` |
| **Soroban TradeJournal — deploy contract** (ledger 6352749, sukses) | `ee8290dda36ce6e47cfeb2f92ce952d48ddceb18135bb2e1e1bc1e0735ee6f1b` |
| **Soroban TradeJournal — `record_trade` trade paper pertama** (BUY XLM @ $0.1170, ledger 6352752, sukses) | `544a41004c3f09f8248ad3a2b52373232cb1ca370c887d4740b1341f393d286f` |

- Alamat agent (run pertama, ephemeral — secret sudah dibuang):
  `GDJ437GOF4KYLIAWHYDUCUQP45ZJAVQLUZQKP6KFV52BYRUAUC4KQMUH`
- Akun tujuan paper trade (ephemeral, `createAccount` 51.2820513 XLM):
  `GCWGPFWTBDZG54E4Q6TPNPW2T35S3C32ICOJFFTT3WCCTN4HDVISMERJ`

## Bukti realtime dashboard (20 Des 2026 ~23:03 WIB)

Dua fetch `/api/price` berselang 6 detik — angka **berubah**, bukan tempelan:

| | Fetch #1 (16:03:07Z) | Fetch #2 (16:03:14Z) |
|---|---|---|
| Harga XLM | $0.1170 | **$0.1171** |
| Perubahan 24j | -2.174% | **-2.09%** |
| Volume 24j | 33.245.945 XLM | **33.248.043 XLM** |

Dan `/api/status` ikut berubah **tanpa restart server dashboard**: `runs: 1` →
`runs: 2` setelah agent dijalankan kedua kalinya (run ke-2 mencatat sinyal BUY
lagi tapi melewati trade karena posisi BUY sudah terbuka).

## Cara kerja

```
Harga nyata (Binance Vision / CoinGecko)
        │  src/price.js
        ▼
Sinyal: RSI(14) 1h + 15m, support/resistance 24j, SMA20 vs SMA50   src/signals.js
  BUY  = RSI < 45 di kedua timeframe + harga ≤1,5% di atas support
  SELL = RSI > 60 + harga ≤1,5% di bawah resistance
  selain itu HOLD (agent tidak memaksakan trade)
        │
        ▼
Forecast skor gabungan (RSI 40 + tren 30 + momentum 24j 30)        src/forecast.js
        │
        ▼
Risk engine: modal paper $60, notional $6/trade, SL 10% → risiko $0,60 (1%),
TP 20%, brake harian 2% ($1,20)                                    src/agent.js
        │
        ▼
Stellar testnet: Friendbot → createAccount (akun baru) + memo sinyal
        │  Horizon https://horizon-testnet.stellar.org, setTimeout(180)
        ▼
logs/trades.json + logs/state.json  →  dashboard realtime (tools/serve.js)
```

**Paper trade, jujur soal maknanya:** transaksi on-chain adalah *jurnal* sinyal —
payment testnet ke akun ephemeral baru dengan memo sinyal. Posisi paper
(entry, SL, TP, P/L USD) dilacak off-chain di `logs/state.json`; settlement
SL/TP dievaluasi tiap run agent terhadap harga live. Transaksi testnet tidak
memindahkan nilai ekonomi apa pun.

## Struktur repo

```
falace-stellar-agent/
├── src/
│   ├── agent.js        # agent utama: sinyal + risk + eksekusi testnet + log
│   ├── price.js        # harga XLM (Binance Vision, fallback CoinGecko)
│   ├── signals.js      # RSI, SMA, support/resistance, logika sinyal
│   ├── forecast.js     # forecasting XLM (bisa jalan sendiri)
│   ├── x402-server.js  # server demo x402 (Express + @x402/express, USDC $0.01)
│   └── x402-client.js  # client x402: fund, trustline, tunggu USDC, bayar
├── dashboard/
│   └── index.html      # dashboard realtime (auto-refresh 5s/10s, tanpa reload)
├── tools/
│   └── serve.js        # server dashboard realtime (Node http, tanpa dependensi)
├── logs/
│   ├── trades.json     # riwayat run agent (sinyal, forecast, trade, tx hash)
│   └── state.json      # posisi paper terbuka + P/L harian
├── package.json
└── README.md
```

## Keamanan

- **Secret key tidak pernah ditulis** ke file, log, kode, atau laporan. Keypair
  dibuat dengan `Keypair.random()` di memori proses dan hilang saat proses
  selesai. Yang dicatat hanya public address + tx hash.
- **Tidak ada file `.env`** dan tidak ada secret di repo ini. API key facilitator
  x402 testnet hanya lewat environment variable saat menjalankan server.
- Testnet saja; tidak ada kode yang menyentuh mainnet.
- Gotcha yang ditangani: payment ke akun baru gagal `op_no_destination` → pakai
  `createAccount`; `setTimeout(180)` (bukan 30, sempat `tx_too_late`); memo teks
  maks 28 byte; Horizon rate limit 3.600 req/jam/IP (agent hanya beberapa request
  per run); `api.binance.com` 451 → pakai `data-api.binance.vision`.

## Yang belum selesai / risiko

1. **Sinyal BUY vs forecast "turun" pada run pertama** — keduanya dihitung dari
   indikator yang sama tapi bobot berbeda (sinyal: RSI oversold di support;
   forecast: tren SMA + momentum 24j negatif). Ini diekspos apa adanya di log
   dan dashboard, bukan disembunyikan. Penjelasan desain: sinyal ini
   **mean-reversion** (beli saat RSI oversold di support), sedangkan forecast
   **tren-following** (ikut arah SMA + momentum) — keduanya bisa berbeda dan itu
   by design, bukan bug. Sinyal ini paper trade, bukan rekomendasi.
2. **Testnet di-reset berkala** (sekitar tiap kuartal) — akun dan riwayat testnet
   bisa hilang saat reset; tx hash di README ini merujuk ke state testnet saat ini.
3. Dashboard realtime butuh server (`npm run dashboard`); tidak bisa hanya
   `file://` + reload manual.

## Lisensi

MIT
