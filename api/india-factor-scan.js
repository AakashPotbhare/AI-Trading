// api/india-factor-scan.js
import { jsonResponse } from './_json-response.js';

export const config = { runtime: 'edge' };

// Representative Nifty 100 sample — 30 liquid names
const NIFTY_SAMPLE = [
  'RELIANCE.NS','TCS.NS','HDFCBANK.NS','INFY.NS','ICICIBANK.NS',
  'HINDUNILVR.NS','ITC.NS','SBIN.NS','BHARTIARTL.NS','KOTAKBANK.NS',
  'LT.NS','AXISBANK.NS','ASIANPAINT.NS','MARUTI.NS','SUNPHARMA.NS',
  'TITAN.NS','BAJFINANCE.NS','WIPRO.NS','HCLTECH.NS','ULTRACEMCO.NS',
  'NESTLEIND.NS','POWERGRID.NS','NTPC.NS','ONGC.NS','TATAMOTORS.NS',
  'TATASTEEL.NS','JSWSTEEL.NS','CIPLA.NS','DRREDDY.NS','DIVISLAB.NS',
];

async function fetchReturns(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=90d&includePrePost=false`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const result = data?.chart?.result?.[0];
    const q = result?.indicators?.quote?.[0];
    const ts = result?.timestamp;
    if (!q || !ts) return null;

    const closes = [], volumes = [];
    for (let i = 0; i < ts.length; i++) {
      if (q.close?.[i] != null && Number.isFinite(q.close[i])) {
        closes.push(q.close[i]);
        volumes.push(q.volume?.[i] ?? 0);
      }
    }
    return closes.length >= 15 ? { closes, volumes } : null;
  } catch { return null; }
}

function factorScore(closes, volumes) {
  const n = closes.length;
  const last = closes[n - 1];

  // Momentum factor: 3mo ROC normalised to -100..+100
  const roc = (last - closes[0]) / closes[0];
  const momentum = Math.max(-100, Math.min(100, roc * 300));

  // Mean-reversion: oversold stocks get a positive factor
  const window = closes.slice(-20);
  const mean20 = window.reduce((s, x) => s + x, 0) / window.length;
  const meanDev = (last - mean20) / mean20;
  const meanRev = Math.max(-100, Math.min(100, -meanDev * 400));

  // Volume factor: recent 5d avg vs 20d avg (accumulation signal)
  const vol5  = volumes.slice(-5).reduce((s, x) => s + x, 0) / 5;
  const vol20 = volumes.slice(-20).reduce((s, x) => s + x, 0) / 20;
  const volFactor = vol20 > 0 ? Math.max(-50, Math.min(50, ((vol5 / vol20) - 1) * 100)) : 0;

  return momentum * 0.50 + meanRev * 0.30 + volFactor * 0.20;
}

export default async function handler(req) {
  if (req.method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405);

  const BATCH_SIZE = 10;
  const results = [];

  for (let i = 0; i < NIFTY_SAMPLE.length; i += BATCH_SIZE) {
    const batch = NIFTY_SAMPLE.slice(i, i + BATCH_SIZE);
    const batchData = await Promise.all(batch.map(s => fetchReturns(s)));
    batchData.forEach((d, j) => {
      if (d) results.push({ symbol: batch[j], ...d });
    });
    if (i + BATCH_SIZE < NIFTY_SAMPLE.length) await new Promise(r => setTimeout(r, 300));
  }

  const scored = results
    .map(({ symbol, closes, volumes }) => ({
      symbol,
      factorScore: Math.round(factorScore(closes, volumes) * 10) / 10,
      currentPrice: closes[closes.length - 1],
      roc3m: Math.round(((closes[closes.length - 1] - closes[0]) / closes[0]) * 10000) / 100,
    }))
    .sort((a, b) => b.factorScore - a.factorScore);

  return jsonResponse({
    generatedAt: new Date().toISOString(),
    topIdeas: scored.slice(0, 8),
    bottomAvoid: scored.slice(-3),
    totalScanned: scored.length,
  }, 200);
}
