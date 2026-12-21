// Harga XLM/USDT nyata — sumber utama Binance Vision (api.binance.com
// mengembalikan 451 dari server ini), fallback CoinGecko.
// Tidak ada API key. Rate limit Horizon tidak relevan di sini (ini REST publik).
const BINANCE_VISION = "https://data-api.binance.vision/api/v3";
const COINGECKO = "https://api.coingecko.com/api/v3";

async function fetchJson(url, timeoutMs = 8000, attempts = 3) {
  // Egress proxy drops the reused keep-alive connection after ~2 requests
  // ("other side closed" on the 3rd sequential fetch), so every request
  // opens a fresh connection (Connection: close) and retries on failure.
  // Network layer only — no signal or trade logic is touched here.
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: { Connection: "close" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
      return await res.json();
    } catch (e) {
      lastErr = e;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    } finally {
      clearTimeout(t);
    }
  }
  throw lastErr;
}

/** Harga spot XLM/USDT saat ini. @returns {{price:number, source:string}} */
export async function getSpotPrice() {
  try {
    const d = await fetchJson(`${BINANCE_VISION}/ticker/price?symbol=XLMUSDT`);
    return { price: parseFloat(d.price), source: "binance-vision" };
  } catch (e) {
    console.warn(`[price] Binance Vision gagal (${e.message}), fallback CoinGecko`);
    const d = await fetchJson(`${COINGECKO}/simple/price?ids=stellar&vs_currencies=usd`);
    return { price: d.stellar.usd, source: "coingecko" };
  }
}

/**
 * Klines Binance Vision.
 * @param {string} interval '1h' | '15m' | '1d'
 * @param {number} limit jumlah candle (maks 1000)
 * @returns {{openTime:number, open:number, high:number, low:number, close:number, volume:number}[]}
 */
export async function getKlines(interval = "1h", limit = 100) {
  const d = await fetchJson(
    `${BINANCE_VISION}/klines?symbol=XLMUSDT&interval=${interval}&limit=${limit}`
  );
  return d.map((k) => ({
    openTime: k[0],
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
    volume: parseFloat(k[5]),
  }));
}

/** CoinGecko sebagai cross-check harga (dipakai dashboard + forecast). */
export async function getCoingeckoPrice() {
  const d = await fetchJson(`${COINGECKO}/simple/price?ids=stellar&vs_currencies=usd`);
  return { price: d.stellar.usd, source: "coingecko" };
}
