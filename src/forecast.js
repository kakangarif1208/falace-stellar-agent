// Forecasting arah XLM — skor gabungan dari indikator nyata (bukan ramalan pasti).
// Output: naik / turun / netral + confidence 0-100 + alasan + sumber harga.
// Dipakai agent (masuk log JSON) dan bisa jalan sendiri: `npm run forecast`.
import { getSpotPrice, getKlines, getCoingeckoPrice } from "./price.js";
import { rsi, sma } from "./signals.js";

export async function forecastXlm() {
  const { price, source } = await getSpotPrice();
  const klines1h = await getKlines("1h", 100);
  const closes = klines1h.map((k) => k.close);
  const rsi14 = rsi(closes);
  const sma20 = sma(closes, 20);
  const sma50 = sma(closes, 50);
  const change24h = ((price - closes[closes.length - 25]) / closes[closes.length - 25]) * 100;
  const change7d = ((price - closes[0]) / closes[0]) * 100;
  let crossCheck = null;
  try {
    crossCheck = await getCoingeckoPrice();
  } catch { /* cross-check opsional */ }

  // Skor -100..+100. Bobot: RSI 40, trend SMA 30, momentum 24h 30.
  let score = 0;
  const reasons = [];
  if (rsi14 < 30) { score += 40; reasons.push(`RSI ${rsi14.toFixed(1)} sangat oversold (<30) -> pantulan naik mungkin`); }
  else if (rsi14 < 45) { score += 20; reasons.push(`RSI ${rsi14.toFixed(1)} oversold ringan (<45)`); }
  else if (rsi14 > 70) { score -= 40; reasons.push(`RSI ${rsi14.toFixed(1)} sangat overbought (>70) -> koreksi mungkin`); }
  else if (rsi14 > 60) { score -= 20; reasons.push(`RSI ${rsi14.toFixed(1)} overbought ringan (>60)`); }
  else reasons.push(`RSI ${rsi14.toFixed(1)} netral (45-60)`);

  if (sma20 > sma50) { score += 30; reasons.push(`SMA20 ($${sma20.toFixed(4)}) di atas SMA50 ($${sma50.toFixed(4)}) -> tren naik`); }
  else { score -= 30; reasons.push(`SMA20 ($${sma20.toFixed(4)}) di bawah SMA50 ($${sma50.toFixed(4)}) -> tren turun`); }

  if (change24h > 2) { score += 30; reasons.push(`Momentum 24j +${change24h.toFixed(2)}%`); }
  else if (change24h > 0) { score += 10; reasons.push(`Momentum 24j +${change24h.toFixed(2)}% (lemah)`); }
  else if (change24h < -2) { score -= 30; reasons.push(`Momentum 24j ${change24h.toFixed(2)}%`); }
  else { score -= 10; reasons.push(`Momentum 24j ${change24h.toFixed(2)}% (lemah)`); }

  const direction = score >= 20 ? "naik" : score <= -20 ? "turun" : "netral";
  const confidence = Math.min(90, Math.round(Math.abs(score) * 0.9) + 10);

  return {
    symbol: "XLM/USDT",
    price,
    priceSource: source,
    crossCheck: crossCheck ? { price: crossCheck.price, source: crossCheck.source } : null,
    direction,
    confidence,
    score,
    indicators: {
      rsi14: +rsi14.toFixed(2),
      sma20: +sma20.toFixed(4),
      sma50: +sma50.toFixed(4),
      change24hPct: +change24h.toFixed(2),
      change7dPct: +change7d.toFixed(2),
    },
    reasons,
    disclaimer: "Forecast statistik dari indikator teknikal, BUKAN jaminan. Jangan dipakai sebagai nasihat keuangan.",
    timestamp: new Date().toISOString(),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(JSON.stringify(await forecastXlm(), null, 2));
}
