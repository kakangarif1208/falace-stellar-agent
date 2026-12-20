// Server dashboard REALTIME — tanpa dependensi (Node http bawaan).
// - Menyajikan dashboard/ sebagai halaman statis.
// - GET /api/status  -> membaca logs/trades.json + logs/state.json LANGSUNG dari disk
//   setiap request, jadi dashboard ikut berubah begitu agent selesai jalan (tanpa reload).
// - GET /api/price   -> proxy harga XLM dari Binance Vision (ticker 24h + klines 1h
//   untuk sparkline), fallback CoinGecko. Proxy ini menghindari CORS di browser.
//   Harga di-cache max 2 detik agar tidak menghantam API tiap request.
// - GET /api/health  -> cek server hidup.
// Jalankan: npm run dashboard   (lalu buka http://localhost:8080)
import http from "node:http";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const DASHBOARD_DIR = path.join(ROOT, "dashboard");
const PORT = process.env.DASHBOARD_PORT ? Number(process.env.DASHBOARD_PORT) : 8080;

const BINANCE_VISION = "https://data-api.binance.vision/api/v3";
const COINGECKO = "https://api.coingecko.com/api/v3";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

let priceCache = { at: 0, data: null };
async function fetchJson(url, timeoutMs = 5000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

/** Harga live: ticker 24h + 60 klines 1h terakhir (untuk sparkline). */
async function getLivePrice() {
  const now = Date.now();
  if (priceCache.data && now - priceCache.at < 2000) return priceCache.data;
  let data;
  try {
    const [ticker, klines] = await Promise.all([
      fetchJson(`${BINANCE_VISION}/ticker/24hr?symbol=XLMUSDT`),
      fetchJson(`${BINANCE_VISION}/klines?symbol=XLMUSDT&interval=1h&limit=60`),
    ]);
    data = {
      price: parseFloat(ticker.lastPrice),
      change24hPct: parseFloat(ticker.priceChangePercent),
      change24hUsd: parseFloat(ticker.priceChange),
      high24h: parseFloat(ticker.highPrice),
      low24h: parseFloat(ticker.lowPrice),
      volume24h: parseFloat(ticker.volume),
      quoteVolume24h: parseFloat(ticker.quoteVolume),
      source: "binance-vision",
      klines: klines.map((k) => parseFloat(k[4])),
      fetchedAt: new Date().toISOString(),
    };
  } catch (e) {
    console.warn(`[price] Binance Vision gagal (${e.message}), fallback CoinGecko`);
    const d = await fetchJson(`${COINGECKO}/simple/price?ids=stellar&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true`);
    data = {
      price: d.stellar.usd,
      change24hPct: d.stellar.usd_24h_change ?? null,
      change24hUsd: null,
      high24h: null,
      low24h: null,
      volume24h: d.stellar.usd_24h_vol ?? null,
      quoteVolume24h: null,
      source: "coingecko",
      klines: [],
      fetchedAt: new Date().toISOString(),
    };
  }
  priceCache = { at: now, data };
  return data;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  res.setHeader("Access-Control-Allow-Origin", "*");

  try {
    if (url.pathname === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, time: new Date().toISOString() }));
      return;
    }

    if (url.pathname === "/api/price") {
      const data = await getLivePrice();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
      return;
    }

    if (url.pathname === "/api/status") {
      const trades = await readJson(path.join(ROOT, "logs", "trades.json"), []);
      const state = await readJson(path.join(ROOT, "logs", "state.json"), { openPositions: [], dailyPnl: {} });
      const lastRun = trades.length ? trades[trades.length - 1] : null;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        serverTime: new Date().toISOString(),
        runs: trades.length,
        lastRun,
        openPositions: state.openPositions || [],
        dailyPnl: state.dailyPnl || {},
        history: trades.slice(-20).reverse(),
      }));
      return;
    }

    // File statis dashboard/
    let filePath = path.join(DASHBOARD_DIR, url.pathname === "/" ? "index.html" : url.pathname);
    if (!filePath.startsWith(DASHBOARD_DIR)) throw new Error("forbidden");
    const ext = path.extname(filePath);
    const content = await fs.readFile(filePath);
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(content);
  } catch (e) {
    if (e.code === "ENOENT") {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("404 not found");
    } else {
      console.error(e);
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end("500 " + e.message);
    }
  }
});

server.listen(PORT, () => {
  console.log(`Dashboard realtime: http://localhost:${PORT}`);
  console.log(`  GET /api/price  — harga XLM live (Binance Vision, fallback CoinGecko)`);
  console.log(`  GET /api/status — status agent + log trade (dibaca live dari logs/)`);
});
