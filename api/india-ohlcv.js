import { jsonResponse } from './_json-response.js';

export const config = { runtime: 'edge' };

const VALID_INTERVALS = { '1mo': '1d', '3mo': '1d', '6mo': '1d', '1y': '1wk', '2y': '1wk' };
const VALID_RANGES    = { '1mo': '30d', '3mo': '90d', '6mo': '180d', '1y': '1y', '2y': '2y' };

export default async function handler(req) {
  if (req.method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405);

  const { searchParams } = new URL(req.url);
  const symbol = (searchParams.get('symbol') || '').trim().toUpperCase();
  const range  = searchParams.get('range') || '1mo';

  if (!symbol) return jsonResponse({ error: 'symbol required' }, 400);
  if (!VALID_INTERVALS[range]) return jsonResponse({ error: `invalid range — use: ${Object.keys(VALID_INTERVALS).join(', ')}` }, 400);

  const interval = VALID_INTERVALS[range];
  const rangeParam = VALID_RANGES[range];

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${rangeParam}&includePrePost=false`;

  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) return jsonResponse({ error: `Yahoo Finance HTTP ${res.status}` }, 502);

  const data = await res.json().catch(() => null);
  const result = data?.chart?.result?.[0];
  const quote  = result?.indicators?.quote?.[0];
  const timestamps = result?.timestamp;

  if (!quote || !timestamps) return jsonResponse({ candles: [] }, 200);

  const candles = [];
  for (let i = 0; i < timestamps.length; i++) {
    const o = quote.open?.[i], h = quote.high?.[i], l = quote.low?.[i], c = quote.close?.[i], v = quote.volume?.[i];
    if (o != null && h != null && l != null && c != null && Number.isFinite(c)) {
      candles.push({ timestamp: timestamps[i] * 1000, open: o, high: h, low: l, close: c, volume: v ?? 0 });
    }
  }

  return jsonResponse({ symbol, range, candles }, 200);
}
