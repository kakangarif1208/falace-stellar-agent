// Indikator teknikal murni (tanpa dependensi): RSI, SMA, support/resistance.

export function sma(values, period) {
  if (values.length < period) return null;
  const slice = values.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

export function rsi(closes, period = 14) {
  if (closes.length < period + 1) return null;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff;
    else losses -= diff;
  }
  const avgGain = gains / period;
  const avgLoss = losses / period;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

/** Support = low terendah N candle terakhir, resistance = high tertinggi. */
export function supportResistance(klines, lookback = 24) {
  const slice = klines.slice(-lookback);
  return {
    support: Math.min(...slice.map((k) => k.low)),
    resistance: Math.max(...slice.map((k) => k.high)),
  };
}

/**
 * Sinyal trading XLM dari data nyata.
 * BUY  = RSI(1h) < 45, harga dekat support (<=1.5% di atasnya), RSI(15m) < 45
 *        (setup bounce oversold di support; bukan sinyal "pasti naik").
 * SELL = RSI(1h) > 60, harga dekat resistance (>=98.5% dari resistance).
 * Selain itu HOLD — agent tidak memaksakan trade.
 * @returns {{action:'BUY'|'SELL'|'HOLD', rsi1h:number, rsi15m:number, price:number,
 *   sma20:number, sma50:number, support:number, resistance:number, trend:string, reasons:string[]}}
 */
export function computeSignal(klines1h, klines15m, price) {
  const closes1h = klines1h.map((k) => k.close);
  const closes15m = klines15m.map((k) => k.close);
  const rsi1h = rsi(closes1h);
  const rsi15m = rsi(closes15m);
  const sma20 = sma(closes1h, 20);
  const sma50 = sma(closes1h, 50);
  const { support, resistance } = supportResistance(klines1h, 24);
  const trend = sma20 > sma50 ? "up" : sma20 < sma50 ? "down" : "flat";
  const distSupportPct = ((price - support) / support) * 100;
  const distResistancePct = ((resistance - price) / resistance) * 100;

  const reasons = [
    `RSI(1h)=${rsi1h.toFixed(1)}`,
    `RSI(15m)=${rsi15m.toFixed(1)}`,
    `harga $${price.toFixed(4)} vs support $${support.toFixed(4)} (${distSupportPct.toFixed(2)}% di atas) / resistance $${resistance.toFixed(4)}`,
    `trend SMA20 ${sma20.toFixed(4)} vs SMA50 ${sma50.toFixed(4)} = ${trend}`,
  ];

  let action = "HOLD";
  if (rsi1h < 45 && rsi15m < 45 && distSupportPct <= 1.5) {
    action = "BUY";
    reasons.push("Kondisi BUY: RSI oversold di kedua timeframe + harga menempel support.");
  } else if (rsi1h > 60 && distResistancePct <= 1.5) {
    action = "SELL";
    reasons.push("Kondisi SELL: RSI overbought + harga menempel resistance.");
  } else {
    reasons.push("Tidak ada kondisi BUY/SELL yang terpenuhi — HOLD, tidak ada trade.");
  }

  return {
    action, rsi1h, rsi15m, price, sma20, sma50, support, resistance, trend,
    distSupportPct, distResistancePct, reasons,
  };
}
