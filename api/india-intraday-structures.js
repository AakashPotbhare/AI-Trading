import { jsonResponse } from './_json-response.js';

export const config = { runtime: 'edge' };

const YAHOO_CHART_URL = 'https://query1.finance.yahoo.com/v8/finance/chart';
const INDIA_TZ = 'Asia/Kolkata';

function readSymbols(req) {
  const { searchParams } = new URL(req.url);
  const raw = (searchParams.get('symbols') || '').trim();
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 12);
}

function round(value) {
  return Number.isFinite(value) ? Number(value.toFixed(2)) : null;
}

function dayKey(timestamp) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(timestamp * 1000));
}

function deriveStructure(symbol, data) {
  const result = data?.chart?.result?.[0];
  const quote = result?.indicators?.quote?.[0];
  const timestamps = result?.timestamp || [];
  const highs = quote?.high || [];
  const lows = quote?.low || [];
  const closes = quote?.close || [];
  const volumes = quote?.volume || [];

  const candles = [];
  for (let i = 0; i < timestamps.length; i++) {
    const high = highs[i];
    const low = lows[i];
    const close = closes[i];
    const volume = volumes[i];
    if (![high, low, close].every((value) => typeof value === 'number' && Number.isFinite(value))) continue;
    candles.push({
      timestamp: timestamps[i],
      high,
      low,
      close,
      volume: typeof volume === 'number' && Number.isFinite(volume) ? volume : 0,
    });
  }

  if (candles.length < 12) return null;

  const groups = new Map();
  for (const candle of candles) {
    const key = dayKey(candle.timestamp);
    const current = groups.get(key) || [];
    current.push(candle);
    groups.set(key, current);
  }

  const days = [...groups.keys()].sort();
  const sessionKey = days[days.length - 1];
  const priorKey = days[days.length - 2];
  const session = groups.get(sessionKey) || [];
  const prior = priorKey ? groups.get(priorKey) || [] : [];
  if (session.length < 4) return null;

  const openingRange = session.slice(0, Math.min(2, session.length));
  const openingRangeHigh = Math.max(...openingRange.map((item) => item.high));
  const openingRangeLow = Math.min(...openingRange.map((item) => item.low));
  const latest = session[session.length - 1];

  let totalPV = 0;
  let totalVolume = 0;
  for (const candle of session) {
    const typical = (candle.high + candle.low + candle.close) / 3;
    totalPV += typical * Math.max(candle.volume, 1);
    totalVolume += Math.max(candle.volume, 1);
  }
  const vwap = totalVolume > 0 ? totalPV / totalVolume : latest.close;

  const priorDayHigh = prior.length > 0 ? Math.max(...prior.map((item) => item.high)) : null;
  const priorDayLow = prior.length > 0 ? Math.min(...prior.map((item) => item.low)) : null;

  const aboveVwap = latest.close > vwap * 1.001;
  const openingRangeBreakout = latest.close > openingRangeHigh * 1.001;
  const openingRangeBreakdown = latest.close < openingRangeLow * 0.999;
  const reclaimedPriorHigh = typeof priorDayHigh === 'number' && latest.close > priorDayHigh * 1.001;
  const lostPriorLow = typeof priorDayLow === 'number' && latest.close < priorDayLow * 0.999;

  let intradayState = 'inside-range';
  if (openingRangeBreakout) intradayState = 'orb-up';
  else if (openingRangeBreakdown) intradayState = 'orb-down';
  else if (reclaimedPriorHigh) intradayState = 'prior-high-reclaim';
  else if (lostPriorLow) intradayState = 'prior-low-loss';
  else if (aboveVwap) intradayState = 'above-vwap';
  else intradayState = 'below-vwap';

  return {
    symbol,
    lastPrice: round(latest.close),
    vwap: round(vwap),
    openingRangeHigh: round(openingRangeHigh),
    openingRangeLow: round(openingRangeLow),
    priorDayHigh: round(priorDayHigh),
    priorDayLow: round(priorDayLow),
    aboveVwap,
    openingRangeBreakout,
    openingRangeBreakdown,
    reclaimedPriorHigh,
    lostPriorLow,
    intradayState,
  };
}

async function fetchStructure(symbol) {
  const response = await fetch(`${YAHOO_CHART_URL}/${encodeURIComponent(symbol)}?range=5d&interval=15m&includePrePost=false&events=div,splits`, {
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
