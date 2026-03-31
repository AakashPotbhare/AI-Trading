/**
 * Candlestick Pattern Detection Service
 * Fetches OHLC data from Yahoo Finance and detects 10 core patterns.
 * Returns Hinglish explanations with SL, Target, and duration guidance.
 */

import { toApiUrl } from '@/services/runtime';

export interface OHLCCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type PatternSignal = 'bullish' | 'bearish' | 'neutral';
export type PatternConfidence = 'High' | 'Medium' | 'Low';
export type TradingAction = 'BUY' | 'SELL' | 'WAIT';

export interface PatternResult {
  symbol: string;
  currentPrice: number;
  pattern: string;
  signal: PatternSignal;
  confidence: PatternConfidence;
  explanation: string;     // Plain Hinglish explanation
  whyItMatters: string;    // Why this pattern matters now
  suggestedAction: TradingAction;
  suggestedEntry: number | null;
  suggestedSL: number | null;
  suggestedTarget: number | null;
  durationDays: string;    // e.g. "1-3 din (swing)"
  atSupport: boolean;
  atResistance: boolean;
  candles: OHLCCandle[];
  fetchedAt: number;
}

const PATTERN_CACHE = new Map<string, { result: PatternResult; expires: number }>();
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

// ─── Yahoo Finance OHLC fetch ──────────────────────────────────────────────

export type ChartRange = '1mo' | '3mo' | '6mo' | '1y' | '2y';

const RANGE_PARAMS: Record<ChartRange, { interval: string; range: string }> = {
  '1mo': { interval: '1d', range: '30d' },
  '3mo': { interval: '1d', range: '90d' },
  '6mo': { interval: '1d', range: '180d' },
  '1y':  { interval: '1wk', range: '1y' },
  '2y':  { interval: '1wk', range: '2y' },
};

export async function fetchCandlesForRange(symbol: string, chartRange: ChartRange): Promise<OHLCCandle[]> {
  // Try server-side proxy first (avoids CORS issues)
  try {
    const res = await fetch(toApiUrl(`/api/india-ohlcv?symbol=${encodeURIComponent(symbol)}&range=${chartRange}`), {
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const json = await res.json() as { candles?: OHLCCandle[] };
      if (Array.isArray(json.candles) && json.candles.length >= 3) return json.candles;
    }
  } catch { /* fall through to direct */ }

  // Fallback: direct Yahoo Finance browser fetch
  const { interval, range } = RANGE_PARAMS[chartRange];
  const urls = [
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`,
    `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`,
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        chart?: {
          result?: Array<{
            timestamp?: number[];
            indicators?: { quote?: Array<{ open: number[]; high: number[]; low: number[]; close: number[]; volume: number[] }> };
          }>;
        };
      };
      const result = json?.chart?.result?.[0];
      const quote = result?.indicators?.quote?.[0];
      const timestamps = result?.timestamp;
      if (!quote || !timestamps) continue;
      const candles: OHLCCandle[] = [];
      for (let i = 0; i < timestamps.length; i++) {
        const o = quote.open?.[i]; const h = quote.high?.[i];
        const l = quote.low?.[i]; const c = quote.close?.[i]; const v = quote.volume?.[i];
        if (o != null && h != null && l != null && c != null) {
          candles.push({ timestamp: (timestamps[i] ?? 0) * 1000, open: o, high: h, low: l, close: c, volume: v ?? 0 });
        }
      }
      if (candles.length >= 3) return candles;
    } catch { /* try next */ }
  }
  return [];
}

async function fetchOHLC(symbol: string): Promise<OHLCCandle[]> {
  // Try server-side proxy first (avoids CORS)
  try {
    const res = await fetch(toApiUrl(`/api/india-ohlcv?symbol=${encodeURIComponent(symbol)}&range=1mo`), {
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const json = await res.json() as { candles?: OHLCCandle[] };
      if (Array.isArray(json.candles) && json.candles.length >= 3) return json.candles;
    }
  } catch { /* fall through */ }

  // Fallback: direct Yahoo Finance browser fetch
  const urls = [
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=30d`,
    `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=30d`,
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        chart?: {
          result?: Array<{
            timestamp?: number[];
            indicators?: { quote?: Array<{ open: number[]; high: number[]; low: number[]; close: number[]; volume: number[] }> };
          }>;
        };
      };
      const result = json?.chart?.result?.[0];
      const quote = result?.indicators?.quote?.[0];
      const timestamps = result?.timestamp;
      if (!quote || !timestamps) continue;

      const candles: OHLCCandle[] = [];
      for (let i = 0; i < timestamps.length; i++) {
        const o = quote.open?.[i];
        const h = quote.high?.[i];
        const l = quote.low?.[i];
        const c = quote.close?.[i];
        const v = quote.volume?.[i];
        if (o != null && h != null && l != null && c != null) {
          candles.push({ timestamp: (timestamps[i] ?? 0) * 1000, open: o, high: h, low: l, close: c, volume: v ?? 0 });
        }
      }
      if (candles.length >= 3) return candles;
    } catch {
      // try next URL
    }
  }
  return [];
}

// ─── Pattern detection algorithms ────────────────────────────────────────────

function detectCandlePatterns(candles: OHLCCandle[]): {
  pattern: string;
  signal: PatternSignal;
  confidence: PatternConfidence;
  explanation: string;
  whyItMatters: string;
  durationDays: string;
} {
  if (candles.length < 3) {
    return { pattern: 'Insufficient Data', signal: 'neutral', confidence: 'Low', explanation: 'Data nahi mila. Kal phir try karo.', whyItMatters: '-', durationDays: '-' };
  }

  const c1 = candles[candles.length - 3]!;
  const c2 = candles[candles.length - 2]!;
  const c = candles[candles.length - 1]!; // latest candle

  const body = Math.abs(c.close - c.open);
  const range = c.high - c.low;
  const upperWick = c.high - Math.max(c.open, c.close);
  const lowerWick = Math.min(c.open, c.close) - c.low;
  const isBullishCandle = c.close > c.open;
  const isBearishCandle = c.close < c.open;

  const c2Body = Math.abs(c2.close - c2.open);
  const c2Range = c2.high - c2.low;
  void Math.abs(c1.close - c1.open); // c1Body not needed but keeps reference

  // ── HAMMER (Bullish reversal at bottom) ──
  if (
    range > 0 &&
    body < range * 0.35 &&
    lowerWick > body * 2.0 &&
    upperWick < body * 1.0 &&
    c2.close < c1.close // downtrend before
  ) {
    const conf: PatternConfidence = lowerWick > body * 3 ? 'High' : 'Medium';
    return {
      pattern: 'Bullish Hammer',
      signal: 'bullish',
      confidence: conf,
      explanation: 'Hammer pattern bana hai. Matlab buyers ne price ko neeche jaane se rok liya. Upside move ki sambhavna zyada hai.',
      whyItMatters: 'Downtrend ke baad Hammer milna ek strong reversal signal hai. Buyers aa rahe hain.',
      durationDays: '1-3 din (swing trade)',
    };
  }

  // ── SHOOTING STAR (Bearish reversal at top) ──
  if (
    range > 0 &&
    body < range * 0.35 &&
    upperWick > body * 2.0 &&
    lowerWick < body * 1.0 &&
    c2.close > c1.close // uptrend before
  ) {
    const conf: PatternConfidence = upperWick > body * 3 ? 'High' : 'Medium';
    return {
      pattern: 'Shooting Star',
      signal: 'bearish',
      confidence: conf,
      explanation: 'Shooting Star bana hai. Upar jaane ki koshish hui lekin sellers ne push kiya neeche. Correction aa sakta hai.',
      whyItMatters: 'Uptrend ke baad Shooting Star milna bearish reversal ka signal hai. Sellers control mein aa gaye.',
      durationDays: '1-3 din',
    };
  }

  // ── DOJI (Indecision) ──
  if (range > 0 && body < range * 0.08) {
    // Dragonfly Doji (bullish)
    if (upperWick < range * 0.1 && lowerWick > range * 0.7) {
      return {
        pattern: 'Dragonfly Doji',
        signal: 'bullish',
        confidence: 'Medium',
        explanation: 'Dragonfly Doji: price neeche gayi phir wapas aa gayi. Buyers strong hain. Upside move possible.',
        whyItMatters: 'Support ke paas Dragonfly Doji milna bullish reversal signal hai.',
        durationDays: '1-2 din',
      };
    }
    // Gravestone Doji (bearish)
    if (lowerWick < range * 0.1 && upperWick > range * 0.7) {
      return {
        pattern: 'Gravestone Doji',
        signal: 'bearish',
        confidence: 'Medium',
        explanation: 'Gravestone Doji: price upar gayi phir wapas aa gayi. Sellers strong hain. Downside risk hai.',
        whyItMatters: 'Resistance ke paas Gravestone Doji milna bearish reversal signal hai.',
        durationDays: '1-2 din',
      };
    }
    return {
      pattern: 'Doji',
      signal: 'neutral',
      confidence: 'Medium',
      explanation: 'Doji bana hai — buyers aur sellers dono equal force mein hain. Market ek direction choose karne wali hai.',
      whyItMatters: 'Doji ke baad agle din ki candle direction decide karegi. Abhi wait karo.',
      durationDays: 'Wait karo 1 din',
    };
  }

  // ── BULLISH ENGULFING ──
  if (
    c2.close < c2.open && // prev bearish
    c.close > c.open &&   // curr bullish
    c.open <= c2.close &&
    c.close >= c2.open &&
    body > c2Body * 1.0
  ) {
    return {
      pattern: 'Bullish Engulfing',
      signal: 'bullish',
      confidence: 'High',
      explanation: 'Bullish Engulfing pattern: Aaj ki green candle ne kal ki red candle ko puri tarah cover kar liya. Strong buying pressure.',
      whyItMatters: 'Yeh ek high confidence bullish signal hai. Buyers ne complete control le liya.',
      durationDays: '2-5 din (swing trade)',
    };
  }

  // ── BEARISH ENGULFING ──
  if (
    c2.close > c2.open && // prev bullish
    c.close < c.open &&   // curr bearish
    c.open >= c2.close &&
    c.close <= c2.open &&
    body > c2Body * 1.0
  ) {
    return {
      pattern: 'Bearish Engulfing',
      signal: 'bearish',
      confidence: 'High',
      explanation: 'Bearish Engulfing pattern: Aaj ki red candle ne kal ki green candle ko puri tarah cover kar liya. Strong selling pressure.',
      whyItMatters: 'Sellers ne complete control le liya. Exit ya reduce position consider karo.',
      durationDays: '2-5 din',
    };
  }

  // ── MORNING STAR (3-candle bullish reversal) ──
  if (
    c1.close < c1.open &&          // c1 = bearish (red)
    c2Body < c2Range * 0.3 &&      // c2 = small candle (star)
    c.close > c.open &&             // c3 = bullish (green)
    c.close > (c1.open + c1.close) / 2 // c3 closes above midpoint of c1
  ) {
    return {
      pattern: 'Morning Star',
      signal: 'bullish',
      confidence: 'High',
      explanation: 'Morning Star bana hai! 3 candles ka powerful reversal pattern. Downtrend khatam ho raha hai, uptrend shuru hone wala hai.',
      whyItMatters: 'Morning Star ek bahut reliable bullish reversal signal hai. Swing trade ke liye strong entry.',
      durationDays: '3-7 din (swing trade)',
    };
  }

  // ── EVENING STAR (3-candle bearish reversal) ──
  if (
    c1.close > c1.open &&          // c1 = bullish (green)
    c2Body < c2Range * 0.3 &&      // c2 = small candle (star)
    c.close < c.open &&             // c3 = bearish (red)
    c.close < (c1.open + c1.close) / 2 // c3 closes below midpoint of c1
  ) {
    return {
      pattern: 'Evening Star',
      signal: 'bearish',
      confidence: 'High',
      explanation: 'Evening Star bana hai! Uptrend khatam ho raha hai, downtrend aa raha hai. 3 candles ka warning signal.',
      whyItMatters: 'Evening Star ek reliable bearish reversal signal hai. Profits protect karne ka time.',
      durationDays: '3-5 din',
    };
  }

  // ── HANGING MAN (Bearish reversal at top) ──
  if (
    range > 0 &&
    body < range * 0.35 &&
    lowerWick > body * 2.0 &&
    upperWick < body * 0.5 &&
    c2.close > c1.close // uptrend before
  ) {
    return {
      pattern: 'Hanging Man',
      signal: 'bearish',
      confidence: 'Medium',
      explanation: 'Hanging Man pattern: Uptrend ke baad yeh pattern milna warning sign hai. Selling pressure barhne wali hai.',
      whyItMatters: 'Uptrend mein Hanging Man reversal ka signal deta hai. Agle candle ki confirmation lo.',
      durationDays: '1-3 din',
    };
  }

  // ── STRONG BULLISH CANDLE ──
  if (isBullishCandle && body > range * 0.7) {
    return {
      pattern: 'Marubozu (Strong Bull)',
      signal: 'bullish',
      confidence: c.close > c2.close ? 'High' : 'Medium',
      explanation: 'Badi green candle bani — buyers ne poore din control rakha. Positive momentum hai.',
      whyItMatters: 'Strong bullish candle momentum ka signal deti hai. Trend continue ho sakta hai.',
      durationDays: '1-3 din',
    };
  }

  // ── STRONG BEARISH CANDLE ──
  if (isBearishCandle && body > range * 0.7) {
    return {
      pattern: 'Marubozu (Strong Bear)',
      signal: 'bearish',
      confidence: c.close < c2.close ? 'High' : 'Medium',
      explanation: 'Badi red candle bani — sellers ne poore din control rakha. Downside risk hai.',
      whyItMatters: 'Strong bearish candle selling pressure ka signal deta hai.',
      durationDays: '1-3 din',
    };
  }

  // ── DEFAULT: NO CLEAR PATTERN ──
  const recentTrend = c.close > c2.close && c2.close > c1.close ? 'bullish' :
                      c.close < c2.close && c2.close < c1.close ? 'bearish' : 'neutral';
  return {
    pattern: recentTrend === 'bullish' ? 'Uptrend Jari' : recentTrend === 'bearish' ? 'Downtrend Jari' : 'Sideways / No Pattern',
    signal: recentTrend,
    confidence: 'Low',
    explanation: recentTrend === 'bullish'
      ? 'Stock upar ja raha hai lekin koi specific pattern nahi dikh raha. Momentum positive hai.'
      : recentTrend === 'bearish'
      ? 'Stock neeche ja raha hai. Abhi wait karo ya SL tight rakho.'
      : 'Market sideways hai. Koi clear direction nahi. Wait karo.',
    whyItMatters: 'Abhi koi high-confidence setup nahi hai. Patience rakho.',
    durationDays: 'Wait karo',
  };
}

// ─── Support / Resistance detection ─────────────────────────────────────────

function findSupportResistance(candles: OHLCCandle[], currentPrice: number): {
  atSupport: boolean;
  atResistance: boolean;
} {
  if (candles.length < 5) return { atSupport: false, atResistance: false };

  const lows = candles.map(c => c.low).sort((a, b) => a - b);
  const highs = candles.map(c => c.high).sort((a, b) => b - a);

  const n = Math.max(1, Math.floor(lows.length * 0.3));
  const support = lows.slice(0, n).reduce((a, b) => a + b, 0) / n;
  const resistance = highs.slice(0, n).reduce((a, b) => a + b, 0) / n;

  const pct = 0.02; // 2% zone
  const atSupport = support > 0 && Math.abs(currentPrice - support) / support < pct;
  const atResistance = resistance > 0 && Math.abs(currentPrice - resistance) / resistance < pct;

  return { atSupport, atResistance };
}

// ─── Main entry point ────────────────────────────────────────────────────────

export async function analyzeStockPattern(symbol: string): Promise<PatternResult> {
  const cached = PATTERN_CACHE.get(symbol);
  if (cached && cached.expires > Date.now()) return cached.result;

  const candles = await fetchOHLC(symbol);
  const currentPrice = candles.length > 0 ? (candles[candles.length - 1]?.close ?? 0) : 0;

  const { pattern, signal, confidence, explanation, whyItMatters, durationDays } = detectCandlePatterns(candles);
  const { atSupport, atResistance } = findSupportResistance(candles, currentPrice);

  // Calculate SL and Target based on pattern + recent price action
  let suggestedSL: number | null = null;
  let suggestedTarget: number | null = null;
  let suggestedEntry: number | null = null;

  if (currentPrice > 0 && candles.length >= 2) {
    const latestCandle = candles[candles.length - 1];
    if (signal === 'bullish' && latestCandle) {
      suggestedSL = Math.round(latestCandle.low * 0.998 * 100) / 100;
      const slPoints = currentPrice - suggestedSL;
      suggestedTarget = Math.round((currentPrice + slPoints * 3) * 100) / 100;
      suggestedEntry = Math.round(currentPrice * 100) / 100;
    } else if (signal === 'bearish' && latestCandle) {
      suggestedSL = Math.round(latestCandle.high * 1.002 * 100) / 100;
      const slPoints = suggestedSL - currentPrice;
      suggestedTarget = Math.round((currentPrice - slPoints * 3) * 100) / 100;
      suggestedEntry = Math.round(currentPrice * 100) / 100;
    }
  }

  // Suggested action
  const suggestedAction: TradingAction = signal === 'bullish' ? 'BUY' : signal === 'bearish' ? 'SELL' : 'WAIT';

  const result: PatternResult = {
    symbol,
    currentPrice,
    pattern,
    signal,
    confidence,
    explanation,
    whyItMatters,
    suggestedAction,
    suggestedEntry,
    suggestedSL,
    suggestedTarget,
    durationDays,
    atSupport,
    atResistance,
    candles,
    fetchedAt: Date.now(),
  };

  PATTERN_CACHE.set(symbol, { result, expires: Date.now() + CACHE_TTL_MS });
  return result;
}

export function clearPatternCache(symbol?: string): void {
  if (symbol) {
    PATTERN_CACHE.delete(symbol);
  } else {
    PATTERN_CACHE.clear();
  }
}

/** Analyze multiple symbols in parallel (max 5 at once to avoid rate limiting) */
export async function analyzeMultipleStocks(symbols: string[]): Promise<PatternResult[]> {
  const results: PatternResult[] = [];
  const batchSize = 5;
  for (let i = 0; i < symbols.length; i += batchSize) {
    const batch = symbols.slice(i, i + batchSize);
    const batchResults = await Promise.allSettled(batch.map(s => analyzeStockPattern(s)));
    for (const r of batchResults) {
      if (r.status === 'fulfilled') results.push(r.value);
    }
    if (i + batchSize < symbols.length) await new Promise(res => setTimeout(res, 500));
  }
  return results;
}
