/**
 * Quant Signal Scoring Engine
 * Computes a composite QuantScore (0-100) from OHLCV candles.
 * Three sub-signals: Momentum (40%), Breakout (35%), Pattern bonus (25%).
 */

import type { OHLCCandle, PatternResult } from '@/services/candlestick-patterns';

export interface QuantScore {
  symbol: string;
  score: number;          // 0–100
  momentum: number;       // 0–100
  breakout: number;       // 0–100
  patternBonus: number;   // 0–100
  label: 'Strong' | 'Moderate' | 'Weak' | 'Negative';
  computedAt: number;
}

export type QuantScoreMap = Map<string, QuantScore>;

/** Rate-of-change momentum score.
 *  Returns 0–100 (50 = neutral, >50 = positive momentum). */
function momentumScore(candles: OHLCCandle[]): number {
  if (candles.length < 10) return 50;
  const closes = candles.map(c => c.close);
  const last = closes[closes.length - 1]!;

  const period1 = Math.min(20, closes.length - 1);
  const period2 = Math.min(60, closes.length - 1);

  const roc1 = (last - closes[closes.length - 1 - period1]!) / closes[closes.length - 1 - period1]!;
  const roc2 = (last - closes[closes.length - 1 - period2]!) / closes[closes.length - 1 - period2]!;

  const norm = (roc: number) => Math.min(100, Math.max(0, 50 + roc * 250));
  return norm(roc1) * 0.6 + norm(roc2) * 0.4;
}

/** Channel breakout score.
 *  Returns 0–100 (100 = at/above 20-day high). */
function breakoutScore(candles: OHLCCandle[]): number {
  if (candles.length < 5) return 50;
  const recent = candles.slice(-20);
  const dayHigh = Math.max(...recent.map(c => c.high));
  const dayLow  = Math.min(...recent.map(c => c.low));
  const last    = candles[candles.length - 1]!.close;

  const range = dayHigh - dayLow;
  if (range === 0) return 50;

  const pos = (last - dayLow) / range;
  return Math.min(100, Math.max(0, pos * 100));
}

/** Converts PatternResult signal to 0–100 numeric bonus. */
function patternBonusScore(pattern: PatternResult | null): number {
  if (!pattern) return 50;
  const conf = pattern.confidence === 'High' ? 1 : pattern.confidence === 'Medium' ? 0.65 : 0.35;
  if (pattern.signal === 'bullish') return 50 + 50 * conf;
  if (pattern.signal === 'bearish') return 50 - 50 * conf;
  return 50;
}

function scoreLabel(score: number): QuantScore['label'] {
  if (score >= 68) return 'Strong';
  if (score >= 52) return 'Moderate';
  if (score >= 38) return 'Weak';
  return 'Negative';
}

const QUANT_CACHE = new Map<string, { score: QuantScore; expires: number }>();
const CACHE_TTL = 15 * 60 * 1000; // 15 minutes

/** Compute a QuantScore from candles + optional pattern result. */
export function computeQuantScore(
  symbol: string,
  candles: OHLCCandle[],
  pattern: PatternResult | null = null,
): QuantScore {
  const cached = QUANT_CACHE.get(symbol);
  if (cached && cached.expires > Date.now()) return cached.score;

  const momentum     = momentumScore(candles);
  const breakout     = breakoutScore(candles);
  const patternBonus = patternBonusScore(pattern);
  const score = Math.round(momentum * 0.40 + breakout * 0.35 + patternBonus * 0.25);

  const result: QuantScore = {
    symbol, score, momentum, breakout, patternBonus,
    label: scoreLabel(score),
    computedAt: Date.now(),
  };
  QUANT_CACHE.set(symbol, { score: result, expires: Date.now() + CACHE_TTL });
  return result;
}

/** Convenience: compute scores for a list of symbols given pre-fetched candles. */
export function buildQuantScoreMap(
  entries: Array<{ symbol: string; candles: OHLCCandle[]; pattern?: PatternResult | null }>,
): QuantScoreMap {
  const map: QuantScoreMap = new Map();
  for (const e of entries) {
    map.set(e.symbol, computeQuantScore(e.symbol, e.candles, e.pattern ?? null));
  }
  return map;
}
