export interface Candle {
  open: number;
  high: number;
  close: number;
  low: number;
  volume: number;
  timestamp: number;
}

export type CandlePatternType =
  | 'bullish-engulfing' | 'bearish-engulfing'
  | 'doji' | 'long-legged-doji' | 'dragonfly-doji' | 'gravestone-doji'
  | 'hammer' | 'inverted-hammer' | 'shooting-star' | 'hanging-man'
  | 'morning-star' | 'evening-star'
  | 'three-white-soldiers' | 'three-black-crows'
  | 'inside-bar' | 'outside-bar'
  | 'bullish-harami' | 'bearish-harami'
  | 'piercing-line' | 'dark-cloud-cover'
  | 'marubozu-bull' | 'marubozu-bear'
  | 'spinning-top';

export interface CandlePattern {
  type: CandlePatternType;
  label: string;
  bias: 'bullish' | 'bearish' | 'neutral';
  reliability: number; // 0-100, historical accuracy
  description: string;
  atIndex: number; // which candle index (from end of array)
}

// ---------------------------------------------------------------------------
// Helper calculations
// ---------------------------------------------------------------------------

function bodySize(c: Candle): number { return Math.abs(c.close - c.open); }
function upperShadow(c: Candle): number { return c.high - Math.max(c.open, c.close); }
function lowerShadow(c: Candle): number { return Math.min(c.open, c.close) - c.low; }
function totalRange(c: Candle): number { return c.high - c.low; }
function isBullish(c: Candle): boolean { return c.close > c.open; }
function isBearish(c: Candle): boolean { return c.close < c.open; }
function isDoji(c: Candle): boolean { return bodySize(c) <= totalRange(c) * 0.1; }

// ---------------------------------------------------------------------------
// Single-candle patterns
// ---------------------------------------------------------------------------

function detectDoji(candles: Candle[]): CandlePattern | null {
  const c = candles[candles.length - 1];
  if (!c) return null;
  const range = totalRange(c);
  if (range === 0) return null;
  if (!isDoji(c)) return null;

  return {
    type: 'doji',
    label: 'Doji',
    bias: 'neutral',
    reliability: 45,
    description: 'Body is less than 10% of the candle range — indecision between buyers and sellers.',
    atIndex: 0,
  };
}

function detectHammer(candles: Candle[]): CandlePattern | null {
  const c = candles[candles.length - 1];
  if (!c) return null;
  const range = totalRange(c);
  if (range === 0) return null;
  const body = bodySize(c);
  if (body === 0) return null;
  const lower = lowerShadow(c);
  const upper = upperShadow(c);
  // Lower shadow > 2× body, upper shadow < 0.5× body, body in upper 1/3 of range
  const bodyBottom = Math.min(c.open, c.close);
  const bodyTopFraction = (bodyBottom - c.low) / range;
  if (lower > 2 * body && upper < 0.5 * body && bodyTopFraction >= 0.67) {
    return {
      type: 'hammer',
      label: 'Hammer',
      bias: 'bullish',
      reliability: 62,
      description: 'Long lower shadow with small body near top of range — buyers pushed back after early selling.',
      atIndex: 0,
    };
  }
  return null;
}

function detectShootingStar(candles: Candle[]): CandlePattern | null {
  const c = candles[candles.length - 1];
  if (!c) return null;
  const range = totalRange(c);
  if (range === 0) return null;
  const body = bodySize(c);
  if (body === 0) return null;
  const upper = upperShadow(c);
  const lower = lowerShadow(c);
  // Upper shadow > 2× body, lower shadow < 0.5× body, body in lower 1/3 of range
  const bodyTop = Math.max(c.open, c.close);
  const bodyTopFraction = (bodyTop - c.low) / range;
  if (upper > 2 * body && lower < 0.5 * body && bodyTopFraction <= 0.33) {
    return {
      type: 'shooting-star',
      label: 'Shooting Star',
      bias: 'bearish',
      reliability: 59,
      description: 'Long upper shadow with small body near bottom of range — sellers overpowered buyers after rally attempt.',
      atIndex: 0,
    };
  }
  return null;
}

function detectMarubozu(candles: Candle[]): CandlePattern | null {
  const c = candles[candles.length - 1];
  if (!c) return null;
  const range = totalRange(c);
  if (range === 0) return null;
  const body = bodySize(c);
  if (body / range < 0.9) return null;

  if (isBullish(c)) {
    return {
      type: 'marubozu-bull',
      label: 'Bullish Marubozu',
      bias: 'bullish',
      reliability: 65,
      description: 'Full-range bullish candle with no significant shadows — strong directional conviction from buyers.',
      atIndex: 0,
    };
  }
  if (isBearish(c)) {
    return {
      type: 'marubozu-bear',
      label: 'Bearish Marubozu',
      bias: 'bearish',
      reliability: 63,
      description: 'Full-range bearish candle with no significant shadows — strong directional conviction from sellers.',
      atIndex: 0,
    };
  }
  return null;
}

function detectSpinningTop(candles: Candle[]): CandlePattern | null {
  const c = candles[candles.length - 1];
  if (!c) return null;
  const range = totalRange(c);
  if (range === 0) return null;
  const body = bodySize(c);
  const bodyRatio = body / range;
  if (bodyRatio < 0.1 || bodyRatio > 0.3) return null;
  const upper = upperShadow(c);
  const lower = lowerShadow(c);
  if (upper <= body || lower <= body) return null;

  return {
    type: 'spinning-top',
    label: 'Spinning Top',
    bias: 'neutral',
    reliability: 40,
    description: 'Small body with shadows on both sides — neither bulls nor bears are in full control.',
    atIndex: 0,
  };
}

// ---------------------------------------------------------------------------
// Two-candle patterns
// ---------------------------------------------------------------------------

function detectEngulfing(candles: Candle[]): CandlePattern | null {
  if (candles.length < 2) return null;
  const prev = candles[candles.length - 2]!;
  const curr = candles[candles.length - 1]!;

  const prevBodyHigh = Math.max(prev.open, prev.close);
  const prevBodyLow = Math.min(prev.open, prev.close);
  const currBodyHigh = Math.max(curr.open, curr.close);
  const currBodyLow = Math.min(curr.open, curr.close);

  // Current body must completely engulf previous body
  if (currBodyHigh > prevBodyHigh && currBodyLow < prevBodyLow) {
    if (isBullish(curr) && isBearish(prev)) {
      return {
        type: 'bullish-engulfing',
        label: 'Bullish Engulfing',
        bias: 'bullish',
        reliability: 68,
        description: 'Large bullish candle completely engulfs previous bearish candle — buyers took control.',
        atIndex: 0,
      };
    }
    if (isBearish(curr) && isBullish(prev)) {
      return {
        type: 'bearish-engulfing',
        label: 'Bearish Engulfing',
        bias: 'bearish',
        reliability: 72,
        description: 'Large bearish candle completely engulfs previous bullish candle — sellers took control.',
        atIndex: 0,
      };
    }
  }
  return null;
}

function detectHarami(candles: Candle[]): CandlePattern | null {
  if (candles.length < 2) return null;
  const prev = candles[candles.length - 2]!;
  const curr = candles[candles.length - 1]!;

  const prevBodyHigh = Math.max(prev.open, prev.close);
  const prevBodyLow = Math.min(prev.open, prev.close);
  const currBodyHigh = Math.max(curr.open, curr.close);
  const currBodyLow = Math.min(curr.open, curr.close);

  // Current body must be inside previous body
  if (currBodyHigh < prevBodyHigh && currBodyLow > prevBodyLow) {
    if (isBullish(curr) && isBearish(prev)) {
      return {
        type: 'bullish-harami',
        label: 'Bullish Harami',
        bias: 'bullish',
        reliability: 55,
        description: 'Small bullish candle inside a larger bearish candle — potential trend reversal forming.',
        atIndex: 0,
      };
    }
    if (isBearish(curr) && isBullish(prev)) {
      return {
        type: 'bearish-harami',
        label: 'Bearish Harami',
        bias: 'bearish',
        reliability: 55,
        description: 'Small bearish candle inside a larger bullish candle — potential trend reversal forming.',
        atIndex: 0,
      };
    }
  }
  return null;
}

function detectInsideBar(candles: Candle[]): CandlePattern | null {
  if (candles.length < 2) return null;
  const prev = candles[candles.length - 2]!;
  const curr = candles[candles.length - 1]!;

  // Full candle (high/low) inside previous candle range
  if (curr.high < prev.high && curr.low > prev.low) {
    return {
      type: 'inside-bar',
      label: 'Inside Bar',
      bias: 'neutral',
      reliability: 58,
      description: "Entire candle range contained within previous candle — market is coiling before next directional move.",
      atIndex: 0,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Three-candle patterns
// ---------------------------------------------------------------------------

function detectMorningStar(candles: Candle[]): CandlePattern | null {
  if (candles.length < 3) return null;
  const first = candles[candles.length - 3]!;
  const middle = candles[candles.length - 2]!;
  const last = candles[candles.length - 1]!;

  const firstBody = bodySize(first);
  const lastBody = bodySize(last);
  const firstRange = totalRange(first);

  // First: large bearish, middle: small/doji, last: large bullish
  if (
    isBearish(first) &&
    firstBody > firstRange * 0.4 &&
    bodySize(middle) <= totalRange(middle) * 0.3 &&
    isBullish(last) &&
    lastBody > bodySize(first) * 0.5 &&
    last.close > (first.open + first.close) / 2
  ) {
    return {
      type: 'morning-star',
      label: 'Morning Star',
      bias: 'bullish',
      reliability: 74,
      description: 'Three-candle bullish reversal: large bearish, small indecision candle, then large bullish recovery.',
      atIndex: 0,
    };
  }
  return null;
}

function detectEveningStar(candles: Candle[]): CandlePattern | null {
  if (candles.length < 3) return null;
  const first = candles[candles.length - 3]!;
  const middle = candles[candles.length - 2]!;
  const last = candles[candles.length - 1]!;

  const firstBody = bodySize(first);
  const lastBody = bodySize(last);
  const firstRange = totalRange(first);

  // First: large bullish, middle: small/doji, last: large bearish
  if (
    isBullish(first) &&
    firstBody > firstRange * 0.4 &&
    bodySize(middle) <= totalRange(middle) * 0.3 &&
    isBearish(last) &&
    lastBody > bodySize(first) * 0.5 &&
    last.close < (first.open + first.close) / 2
  ) {
    return {
      type: 'evening-star',
      label: 'Evening Star',
      bias: 'bearish',
      reliability: 73,
      description: 'Three-candle bearish reversal: large bullish, small indecision candle, then large bearish selloff.',
      atIndex: 0,
    };
  }
  return null;
}

function detectThreeWhiteSoldiers(candles: Candle[]): CandlePattern | null {
  if (candles.length < 3) return null;
  const c1 = candles[candles.length - 3]!;
  const c2 = candles[candles.length - 2]!;
  const c3 = candles[candles.length - 1]!;

  // Three consecutive bullish candles, each closing higher than the last
  if (
    isBullish(c1) &&
    isBullish(c2) &&
    isBullish(c3) &&
    c2.close > c1.close &&
    c3.close > c2.close &&
    c2.open > c1.open &&
    c3.open > c2.open
  ) {
    return {
      type: 'three-white-soldiers',
      label: 'Three White Soldiers',
      bias: 'bullish',
      reliability: 78,
      description: 'Three consecutive bullish candles each closing higher — sustained buying pressure across sessions.',
      atIndex: 0,
    };
  }
  return null;
}

function detectThreeBlackCrows(candles: Candle[]): CandlePattern | null {
  if (candles.length < 3) return null;
  const c1 = candles[candles.length - 3]!;
  const c2 = candles[candles.length - 2]!;
  const c3 = candles[candles.length - 1]!;

  // Three consecutive bearish candles, each closing lower than the last
  if (
    isBearish(c1) &&
    isBearish(c2) &&
    isBearish(c3) &&
    c2.close < c1.close &&
    c3.close < c2.close &&
    c2.open < c1.open &&
    c3.open < c2.open
  ) {
    return {
      type: 'three-black-crows',
      label: 'Three Black Crows',
      bias: 'bearish',
      reliability: 77,
      description: 'Three consecutive bearish candles each closing lower — sustained selling pressure across sessions.',
      atIndex: 0,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

const DETECTORS: Array<(candles: Candle[]) => CandlePattern | null> = [
  detectDoji,
  detectHammer,
  detectShootingStar,
  detectMarubozu,
  detectSpinningTop,
  detectEngulfing,
  detectHarami,
  detectInsideBar,
  detectMorningStar,
  detectEveningStar,
  detectThreeWhiteSoldiers,
  detectThreeBlackCrows,
];

export function detectCandlePatterns(candles: Candle[]): CandlePattern[] {
  if (candles.length < 3) return [];
  const patterns: CandlePattern[] = [];
  for (const detector of DETECTORS) {
    const result = detector(candles);
    if (result) patterns.push(result);
  }
  return patterns.sort((a, b) => b.reliability - a.reliability);
}
