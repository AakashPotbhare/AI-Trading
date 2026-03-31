import { jsonResponse } from './_json-response.js';

export const config = { runtime: 'edge' };

const YAHOO_CHART_URL = 'https://query1.finance.yahoo.com/v8/finance/chart';

function readSymbols(req) {
  const { searchParams } = new URL(req.url);
  const raw = (searchParams.get('symbols') || '').trim();
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 20);
}

function mean(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function round(value) {
  return Number.isFinite(value) ? Number(value.toFixed(2)) : null;
}

function deriveStructure(symbol, data) {
  const result = data?.chart?.result?.[0];
  const quote = result?.indicators?.quote?.[0];
  const timestamps = result?.timestamp || [];
  const highs = quote?.high || [];
  const lows = quote?.low || [];
  const closes = quote?.close || [];

  const candles = [];
  for (let i = 0; i < timestamps.length; i++) {
    const high = highs[i];
    const low = lows[i];
    const close = closes[i];
    if (![high, low, close].every((value) => typeof value === 'number' && Number.isFinite(value))) continue;
    candles.push({ high, low, close });
  }

  if (candles.length < 25) return null;

  const latest = candles[candles.length - 1];
  const prior20 = candles.slice(-21, -1);
  const recent10 = candles.slice(-10);
  const close10 = recent10.map((item) => item.close);
  const close20 = candles.slice(-20).map((item) => item.close);
  const high20 = Math.max(...prior20.map((item) => item.high));
  const low20 = Math.min(...prior20.map((item) => item.low));
  const supportCandidates = recent10.map((item) => item.low).filter((value) => value < latest.close);
  const resistanceCandidates = recent10.map((item) => item.high).filter((value) => value > latest.close);
  const sma10 = mean(close10);
  const sma20 = mean(close20);
  const support = supportCandidates.length > 0 ? Math.max(...supportCandidates) : low20;
  const resistance = resistanceCandidates.length > 0 ? Math.min(...resistanceCandidates) : high20;

  let breakoutState = 'range';
  if (latest.close > high20 * 1.002) breakoutState = 'breakout';
  else if (latest.close < low20 * 0.998) breakoutState = 'breakdown';
  else if (latest.close > sma10 && sma10 > sma20) breakoutState = 'trend-up';
  else if (latest.close < sma10 && sma10 < sma20) breakoutState = 'trend-down';

  const stopLevel = breakoutState === 'breakout' || breakoutState === 'trend-up'
    ? support
    : breakoutState === 'breakdown' || breakoutState === 'trend-down'
      ? resistance
      : latest.close * 0.97;

  return {
    symbol,
    support: round(support),
    resistance: round(resistance),
    stopLevel: round(stopLevel),
    sma10: round(sma10),
    sma20: round(sma20),
    breakoutState,
    lastClose: round(latest.close),
    sparkline: close20.map((value) => round(value)).filter((value) => typeof value === 'number'),
  };
}

async function fetchStructure(symbol) {
  const response = await fetch(`${YAHOO_CHART_URL}/${encodeURIComponent(symbol)}?range=3mo&interval=1d&includePrePost=false&events=div,splits`, {
    headers: {
      'User-Agent': 'Mozilla/5.0',
      'Accept': 'application/json',
    },
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) return null;
  const data = await response.json().catch(() => null);
  if (!data) return null;
  return deriveStructure(symbol, data);
}

export default async function handler(req) {
  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const symbols = readSymbols(req);
  const items = await Promise.all(symbols.map((symbol) => fetchStructure(symbol)));
  return jsonResponse({
    generatedAt: new Date().toISOString(),
    items: items.filter(Boolean),
  }, 200);
}
