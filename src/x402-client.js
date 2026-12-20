// Client pembayaran x402 (Stellar testnet) — melengkapi alur sampai titik pembayaran.
// Cara kerja:
//   1. Buat payer keypair EPHEMERAL di memori (atau pakai X402_PAYER_SECRET dari env —
//      HANYA untuk akun testnet sekali pakai, JANGAN akun utama, JANGAN kirim secret via chat).
//   2. Fund XLM via Friendbot + pasang trustline USDC testnet.
//   3. Cek saldo USDC: kalau 0, cetak alamat payer + instruksi faucet (Circle, captcha
//      manual ~1 menit di HP), lalu POLLING saldo sampai 10 menit.
//   4. Kalau saldo >= $0.01: request endpoint -> terima 402 -> sign auth-entry (SEP-43)
//      via createEd25519Signer -> kirim ulang dengan header PAYMENT-SIGNATURE ->
//      facilitator settle -> cetak hasil + tx hash (kalau ada).
//   5. Kalau 10 menit tidak ada USDC: berhenti dengan pesan jelas — TIDAK ada klaim
//      pembayaran berhasil tanpa tx hash.
// Jalankan:  node src/x402-client.js [url]   (default http://localhost:3000/premium-signal)
// Server x402 harus jalan dulu:  npm run x402
import * as StellarSdk from "@stellar/stellar-sdk";
import { x402Client } from "@x402/core/client";
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import { createEd25519Signer } from "@x402/stellar";

const URL_TO_BUY = process.argv[2] || "http://localhost:3000/premium-signal";
const HORIZON = "https://horizon-testnet.stellar.org";
const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const USDC_CONTRACT = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
const PRICE_USDC = 0.01;
const POLL_INTERVAL_MS = 15_000;
// Faucet Circle lambat (klaim 20 Des 2026 butuh ~10 menit sampai masuk) —
// beri waktu 20 menit supaya pembayaran tidak keburu timeout.
const POLL_TIMEOUT_MS = 20 * 60_000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function usdcBalance(server, address) {
  try {
    const acc = await server.loadAccount(address);
    const line = acc.balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === USDC_ISSUER);
    return line ? parseFloat(line.balance) : 0;
  } catch {
    return 0;
  }
}

async function main() {
  console.log("=== x402 client — Stellar TESTNET (USDC, bukan XLM) ===");
  const server = new StellarSdk.Horizon.Server(HORIZON);

  // 1. Payer keypair — ephemeral di memori, kecuali secret dilewat env.
  const payerKp = process.env.X402_PAYER_SECRET
    ? StellarSdk.Keypair.fromSecret(process.env.X402_PAYER_SECRET)
    : StellarSdk.Keypair.random();
  console.log(`Alamat payer (testnet): ${payerKp.publicKey()}`);

  // 2. Fund XLM + trustline USDC (butuh keduanya sebelum USDC bisa masuk).
  const fb = await fetch(`https://friendbot.stellar.org/?addr=${payerKp.publicKey()}`);
  console.log(`Friendbot: HTTP ${fb.status}`);
  const acc = await server.loadAccount(payerKp.publicKey());
  const hasTrustline = acc.balances.some((b) => b.asset_code === "USDC");
  if (!hasTrustline) {
    const tx = new StellarSdk.TransactionBuilder(acc, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: StellarSdk.Networks.TESTNET,
    })
      .addOperation(StellarSdk.Operation.changeTrust({ asset: new StellarSdk.Asset("USDC", USDC_ISSUER) }))
      .setTimeout(180)
      .build();
    tx.sign(payerKp);
    await server.submitTransaction(tx);
    console.log("Trustline USDC testnet terpasang.");
  } else console.log("Trustline USDC sudah ada.");

  // 3. Tunggu USDC dari faucet (langkah manual Kakang, captcha).
  let balance = await usdcBalance(server, payerKp.publicKey());
  if (balance < PRICE_USDC) {
    console.log(`
>>> BUTUH USDC TESTNET — langkah manual (~1 menit, dari HP):
  1. Buka https://faucet.circle.com/ di HP/browser
  2. Pilih network: Stellar, Testnet
  3. Paste alamat ini: ${payerKp.publicKey()}
  4. Selesaikan captcha, lalu klaim
  5. Tunggu — script ini memantau saldo tiap 15 detik (maks 20 menit)
  (Catatan: akun ini ephemeral & testnet saja; jangan kirim USDC asli/mainnet ke sini.)
`);
    const deadline = Date.now() + POLL_TIMEOUT_MS;
    while (Date.now() < deadline) {
      await sleep(POLL_INTERVAL_MS);
      balance = await usdcBalance(server, payerKp.publicKey());
      console.log(`  saldo USDC: ${balance} (butuh >= ${PRICE_USDC})`);
      if (balance >= PRICE_USDC) break;
    }
  }
  if (balance < PRICE_USDC) {
    console.log("STOP: USDC testnet tidak masuk dalam 10 menit. Pembayaran x402 TIDAK dilakukan — tidak ada tx hash, tidak ada klaim berhasil.");
    process.exit(2);
  }
  console.log(`Saldo USDC cukup: ${balance}. Lanjut bayar ${PRICE_USDC} USDC...`);

  // 4. Alur x402: request -> 402 -> sign -> kirim ulang dengan PAYMENT-SIGNATURE.
  const first = await fetch(URL_TO_BUY);
  if (first.status !== 402) {
    console.log(`Endpoint tidak meminta bayaran (HTTP ${first.status}):`, (await first.text()).slice(0, 300));
    process.exit(0);
  }
  const paymentRequired = JSON.parse(
    Buffer.from(first.headers.get("PAYMENT-REQUIRED"), "base64").toString("utf8")
  );
  console.log(`402 diterima: ${paymentRequired.accepts[0].scheme} ${paymentRequired.accepts[0].network} amount=${paymentRequired.accepts[0].amount} asset=${paymentRequired.accepts[0].asset.slice(0, 12)}...`);

  const signer = createEd25519Signer(payerKp.secret(), "stellar:testnet");
  const client = new x402Client().register("stellar:testnet", new ExactStellarScheme(signer));
  const payload = await client.createPaymentPayload(paymentRequired);
  const paid = await fetch(URL_TO_BUY, {
    headers: { "PAYMENT-SIGNATURE": Buffer.from(JSON.stringify(payload)).toString("base64") },
  });
  console.log(`Respons setelah bayar: HTTP ${paid.status}`);
  const body = await paid.text();
  console.log(body.slice(0, 1000));
  if (paid.status === 200) {
    console.log("PEMBAYARAN x402 SELESAI (HTTP 200 dari server). Cek tx hash settlement di respons / facilitator di atas.");
    try {
      const j = JSON.parse(body);
      if (j.txHash || j.transactionHash) console.log("Tx hash:", j.txHash || j.transactionHash);
      else console.log("Catatan: respons 200 tidak menyertakan tx hash — verifikasi manual di explorer dengan alamat payer.");
    } catch { /* bukan JSON */ }
  } else {
    console.log("Pembayaran BELUM berhasil — lihat respons di atas. Jangan klaim berhasil.");
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("x402 client GAGAL:", e.message);
  process.exit(1);
});
