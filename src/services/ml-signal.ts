import type { Candle } from './candle-patterns';
import type { CandlePattern } from './candle-patterns';
import type { ChartStructure } from './chart-structures';
import type { MarketRegimeSnapshot } from './market-regime';

export interface MLSignal {
  symbol: string;
  direction: 'up' | 'down' | 'neutral';
  probability: number; // 0.0 - 1.0, e.g. 0.72 = 72%
  confidence: 'high' | 'medium' | 'low';
  factors: MLFactor[];
  predictedMove: string; // e.g. "+1.5% to +3%" or "-2% to -3.5%"
  horizon: string; // "Next session" or "2-3 sessions"
  modelVersion: string; // "rule-v1"
}

export interface MLFactor {
  name: string;
  contribution: number; // -1 to +1, positive = bullish contribution
  weight: number; // importance weight
  description: string;
}

// ---------------------------------------------------------------------------
// Factor helpers
// ---------------------------------------------------------------------------

function computeTrendFactor(candles: Candle[]): MLFactor {
  const recent = candles.slice(-5);
  let higherLows = 0;
  let lowerHighs = 0;
  for (let i = 1; i < recent.length; i++) {
    if (recent[i]!.low > recent[i - 1]!.low) higherLows++;
    if (recent[i]!.high < recent[i - 1]!.high) lowerHighs++;
  }
  const steps = recent.length - 1;
  let contribution = 0;
  let description = 'Price range structure is neutral — no clear sequence of higher lows or lower highs.';
  if (steps > 0 && higherLows === steps) {
    contribution = 1;
    description = `All ${steps} of the last ${recent.length} candles formed higher lows — trend is rising.`;
  } else if (steps > 0 && lowerHighs === steps) {
    contribution = -1;
    description = `All ${steps} of the last ${recent.length} candles formed lower highs — trend is falling.`;
  } else if (higherLows > lowerHighs) {
    contribution = higherLows / Math.max(steps, 1);
    description = `${higherLows} of ${steps} swings made higher lows — moderate upward bias.`;
  } else if (lowerHighs > higherLows) {
    contribution = -(lowerHighs / Math.max(steps, 1));
    description = `${lowerHighs} of ${steps} swings made lower highs — moderate downward bias.`;
  }
  return { name: 'Trend', contribution, weight: 0.25, description };
}

function computeVolumeFactor(candles: Candle[]): MLFactor {
  if (candles.length < 2) {
    return { name: 'Volume', contribution: 0, weight: 0.15, description: 'Not enough candles to assess volume.' };
  }
  const last = candles[candles.length - 1]!;
  const lookback = candles.slice(-11, -1);
  if (lookback.length === 0) {
    return { name: 'Volume', contribution: 0, weight: 0.15, description: 'Insufficient volume history.' };
  }
  const avgVol = lookback.reduce((sum, c) => sum + c.volume, 0) / lookback.length;
  const volRatio = avgVol > 0 ? last.volume / avgVol : 1;
  let contribution = 0;
  let description = `Volume is near average (${volRatio.toFixed(1)}× avg).`;
  if (volRatio >= 1.5) {
    // High volume — direction matters
    if (last.close >= last.open) {
      contribution = 1;
      description = `Volume is ${volRatio.toFixed(1)}× the 10-period average on a bullish candle — conviction buying.`;
    } else {
      contribution = -1;
      description = `Volume is ${volRatio.toFixed(1)}× the 10-period average on a bearish candle — conviction selling.`;
    }
  } else if (volRatio < 0.6) {
    contribution = 0;
    description = `Volume is low (${volRatio.toFixed(1)}× avg) — move lacks conviction either way.`;
  }
  return { name: 'Volume', contribution, weight: 0.15, description };
}

function computePatternFactor(patterns: CandlePattern[]): MLFactor {
  if (patterns.length === 0) {
    return { name: 'Patterns', contribution: 0, weight: 0.25, description: 'No candle patterns detected on the current bar.' };
  }
  // Take the highest-reliability pattern
  const top = patterns[0]!;
  const contribution = top.bias === 'bullish' ? 0.8 : top.bias === 'bearish' ? -0.8 : 0;
  const description = `${top.label} detected (${top.reliability}% historically reliable) — ${top.bias} signal.`;
  return { name: 'Patterns', contribution, weight: 0.25, description };
}

function computeRegimeFactor(regime: MarketRegimeSnapshot | null): MLFactor {
  if (!regime) {
    return { name: 'Regime', contribution: 0, weight: 0.20, description: 'Market regime data unavailable — treating as neutral.' };
  }
  let contribution = 0;
  let description = '';
  switch (regime.state) {
    case 'trend-up':
      contribution = 1;
      description = `Regime is trending up (${Math.round(regime.confidence * 100)}% confidence) — macro tailwind.`;
      break;
    case 'trend-down':
      contribution = -1;
      description = `Regime is trending down (${Math.round(regime.confidence * 100)}% confidence) — macro headwind.`;
      break;
    case 'high-volatility':
      contribution = -0.3;
      description = `High-volatility regime (${Math.round(regime.confidence * 100)}% confidence) — elevated false-breakout risk.`;
      break;
    case 'rotation':
      contribution = 0;
      description = 'Market is in rotation mode — index-level signals are less reliable than stock-specific reads.';
      break;
    default:
      contribution = 0;
      description = 'Market is range-bound — avoid chasing moves until a clear directional trigger emerges.';
  }
  return { name: 'Regime', contribution, weight: 0.20, description };
}

function computeStructureFactor(candles: Candle[], structure: ChartStructure | null): MLFactor {
  if (!structure || candles.length === 0) {
    return { name: 'Structure', contribution: 0, weight: 0.15, description: 'Chart structure data unavailable — no levels to reference.' };
  }
  const last = candles[candles.length - 1]!;
  const price = last.close;
  const { support, resistance } = structure;

  if (support !== null && resistance !== null) {
    const range = resistance - support;
    if (range > 0) {
      const position = (price - support) / range;
      if (position <= 0.2) {
        return {
          name: 'Structure',
          contribution: 0.7,
          weight: 0.15,
          description: `Price is near support at ${support.toFixed(1)} — risk/reward favours longs from this level.`,
        };
      }
      if (position >= 0.8) {
        return {
          name: 'Structure',
          contribution: -0.7,
          weight: 0.15,
          description: `Price is near resistance at ${resistance.toFixed(1)} — upside is limited; risk/reward is unfavourable for new longs.`,
        };
      }
    }
  } else if (support !== null && price <= support * 1.02) {
    return {
      name: 'Structure',
      contribution: 0.7,
      weight: 0.15,
      description: `Price is hugging support at ${support.toFixed(1)} — a hold here is bullish.`,
    };
  } else if (resistance !== null && price >= resistance * 0.98) {
    return {
      name: 'Structure',
      contribution: -0.7,
      weight: 0.15,
      description: `Price is approaching resistance at ${resistance.toFixed(1)} — sellers may step in.`,
    };
  }

  return {
    name: 'Structure',
    contribution: 0,
    weight: 0.15,
    description: 'Price is in the open range between support and resistance — no structural edge at current levels.',
  };
}

function computeATR(candles: Candle[]): number {
  const lookback = candles.slice(-5);
  if (lookback.length === 0) return 1;
  const avgRange = lookback.reduce((sum, c) => sum + (c.high - c.low), 0) / lookback.length;
  const midPrice = lookback[lookback.length - 1]!.close;
  // Express as percentage of price
  return midPrice > 0 ? (avgRange / midPrice) * 100 : 1;
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

export function computeMLSignal(
  symbol: string,
  candles: Candle[],
  patterns: CandlePattern[],
  structure: ChartStructure | null,
  regime: MarketRegimeSnapshot | null,
): MLSignal {
  const factors: MLFactor[] = [
    computeTrendFactor(candles),
    computeVolumeFactor(candles),
    computePatternFactor(patterns),
    computeRegimeFactor(regime),
    computeStructureFactor(candles, structure),
  ];

  // Weighted sum of contributions
  const rawScore = factors.reduce((sum, f) => sum + f.contribution * f.weight, 0);

  // Map [-1, +1] → [0, 1], then clamp to [0.35, 0.85]
  const mapped = (rawScore + 1) / 2;
  const probability = Math.min(0.85, Math.max(0.35, mapped));

  const direction: MLSignal['direction'] =
    probability > 0.55 ? 'up' : probability < 0.45 ? 'down' : 'neutral';

  const absDev = Math.abs(probability - 0.5);
  const confidence: MLSignal['confidence'] =
    absDev > 0.2 ? 'high' : absDev > 0.1 ? 'medium' : 'low';

  const atrPct = computeATR(candles);
  let predictedMove: string;
  if (direction === 'up') {
    predictedMove = `+${(atrPct * 0.8).toFixed(1)}% to +${(atrPct * 1.5).toFixed(1)}%`;
  } else if (direction === 'down') {
    predictedMove = `-${(atrPct * 0.8).toFixed(1)}% to -${(atrPct * 1.5).toFixed(1)}%`;
  } else {
    predictedMove = `±${(atrPct * 0.5).toFixed(1)}%`;
  }

  const horizon = confidence === 'high' ? 'Next session' : '2-3 sessions';

  return {
    symbol,
    direction,
    probability,
    confidence,
    factors,
    predictedMove,
    horizon,
    modelVersion: 'rule-v1',
  };
}
