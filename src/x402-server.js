// Demo pembayaran x402 di Stellar TESTNET — API premium "sinyal XLM" seharga $0.01 USDC.
// Alur x402 v2 (exact): client request -> server jawab HTTP 402 + PAYMENT-REQUIRED
// -> client sign auth-entry (SEP-43) -> facilitator OpenZeppelin testnet verify+settle.
// Pembayaran pakai USDC testnet (SEP-41, kontrak CBIELTK6...), BUKAN XLM — itu jalur
// default x402 Stellar. Fee disponsori facilitator.
//
// API KEY facilitator testnet: JANGAN di-hardcode / di-commit. Generate sendiri:
//   curl https://channels.openzeppelin.com/testnet/gen
// lalu jalankan:  X402_FACILITATOR_API_KEY=<key> npm run x402
// API key WAJIB: tanpa key, facilitator menjawab 401 saat init (getSupported)
// dan endpoint /premium-signal mengembalikan HTTP 500, BUKAN 402.
// Server ini fail-fast kalau key tidak dipasang (lihat bawah).
//
// STATUS PEMBAYARAN: server SUDAH menyiapkan payTo (fund Friendbot + trustline
// USDC) saat startup — perbaikan 20 Des 2026 ~23:25 WIB. Sebelumnya pembayaran
// penuh GAGAL di settle ("Stellar trustline is missing", Contract #13) karena
// payTo dibuat acak tanpa trustline. Pembayaran penuh tetap butuh testnet USDC
// di wallet payer — Circle faucet butuh captcha (langkah manual, lihat README
// § x402). JANGAN klaim pembayaran berhasil tanpa tx hash.
import express from "express";
import * as StellarSdk from "@stellar/stellar-sdk";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactStellarScheme } from "@x402/stellar/exact/server";

const PORT = process.env.X402_PORT ? Number(process.env.X402_PORT) : 3000;
const FACILITATOR_URL = "https://channels.openzeppelin.com/x402/testnet";
const API_KEY = process.env.X402_FACILITATOR_API_KEY || "";
const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

// Fail-fast: tanpa API key facilitator, inisialisasi gagal dan endpoint
// mengembalikan HTTP 500 — lebih baik berhenti di startup dengan pesan jelas.
if (!API_KEY) {
  console.error(
    "ERROR: X402_FACILITATOR_API_KEY belum dipasang.\n" +
      "Generate gratis (tanpa auth): curl https://channels.openzeppelin.com/testnet/gen\n" +
      "Lalu jalankan: X402_FACILITATOR_API_KEY=<key> npm run x402"
  );
  process.exit(1);
}

// Penerima pembayaran: keypair EPHEMERAL di memori proses (testnet, tanpa nilai).
// Hanya public address yang dicetak — secret tidak pernah ditulis ke mana pun.
// Akun ini WAJIB di-fund + dipasangi trustline USDC sebelum bisa menerima bayaran
// (lihat preparePayTo di bawah) — kalau tidak, facilitator gagal settle dengan
// "Stellar trustline is missing" (Contract #13).
const payToKp = StellarSdk.Keypair.random();
const PAY_TO = payToKp.publicKey();

// Fund payTo via Friendbot + pasang trustline USDC testnet, supaya facilitator
// bisa settle pembayaran ke akun ini. Dijalankan sekali saat startup.
async function preparePayTo() {
  const server = new StellarSdk.Horizon.Server("https://horizon-testnet.stellar.org");
  const fb = await fetch(`https://friendbot.stellar.org/?addr=${PAY_TO}`);
  console.log(`payTo Friendbot: HTTP ${fb.status}`);
  const acc = await server.loadAccount(PAY_TO);
  const hasTrustline = acc.balances.some(
    (b) => b.asset_code === "USDC" && b.asset_issuer === USDC_ISSUER
  );
  if (hasTrustline) {
    console.log("payTo: trustline USDC sudah ada.");
    return;
  }
  const tx = new StellarSdk.TransactionBuilder(acc, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: StellarSdk.Networks.TESTNET,
  })
    .addOperation(
      StellarSdk.Operation.changeTrust({ asset: new StellarSdk.Asset("USDC", USDC_ISSUER) })
    )
    .setTimeout(180)
    .build();
  tx.sign(payToKp);
  await server.submitTransaction(tx);
  console.log("payTo: trustline USDC testnet terpasang.");
}

const facilitatorClient = new HTTPFacilitatorClient({
  url: FACILITATOR_URL,
  ...(API_KEY
    ? {
        createAuthHeaders: async () => {
          const h = { Authorization: `Bearer ${API_KEY}` };
          return { verify: h, settle: h, supported: h };
        },
      }
    : {}),
});

const resourceServer = new x402ResourceServer(facilitatorClient).register(
  "stellar:testnet",
  new ExactStellarScheme()
);

const app = express();

app.use(
  paymentMiddleware(
    {
      "GET /premium-signal": {
        accepts: [
          {
            scheme: "exact",
            price: "$0.01",
            network: "stellar:testnet",
            payTo: PAY_TO,
          },
        ],
        description: "Sinyal trading XLM premium (demo x402 — dibayar 0.01 USDC testnet)",
        mimeType: "application/json",
      },
    },
    resourceServer
  )
);

app.get("/", (req, res) => {
  res.json({
    service: "falace-stellar-agent x402 demo",
    network: "stellar:testnet (TESTNET ONLY)",
    payTo: PAY_TO,
    facilitator: FACILITATOR_URL,
    facilitatorApiKeyConfigured: Boolean(API_KEY),
    paidEndpoint: "GET /premium-signal — $0.01 USDC (testnet)",
    freeEndpoint: "GET /health",
    paymentStatus: "Belum ada pembayaran x402 yang selesai (butuh testnet USDC — lihat README).",
  });
});

app.get("/health", (req, res) => res.json({ ok: true, network: "stellar:testnet" }));

app.get("/premium-signal", (req, res) => {
  // Hanya tercapai SETELAH facilitator memverifikasi pembayaran.
  res.json({
    signal: "BUY",
    symbol: "XLM/USDT",
    note: "Sinyal demo — harga live diambil agent dari Binance Vision, bukan dari endpoint ini.",
    paid: true,
  });
});

// Siapkan payTo dulu (fund + trustline) sebelum menerima request —
// tanpa ini facilitator tidak bisa settle ke payTo.
preparePayTo()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`x402 demo server jalan di http://localhost:${PORT}`);
      console.log(`payTo (testnet, ephemeral): ${PAY_TO}`);
      console.log(`Facilitator: ${FACILITATOR_URL} — API key ${API_KEY ? "terpasang (env)" : "BELUM dipasang — generate via curl https://channels.openzeppelin.com/testnet/gen"}`);
      console.log("Coba: curl -i http://localhost:3000/premium-signal  (harap HTTP 402 + PAYMENT-REQUIRED)");
    });
  })
  .catch((e) => {
    console.error("GAGAL menyiapkan payTo (fund/trustline):", e.message);
    process.exit(1);
  });
