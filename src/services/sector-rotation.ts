import { INDIA_SECTOR_SYMBOLS } from '@/config/india-trading';
import type { IndiaMarketPulseQuote } from '@/services/india-market-pulse';
import type { ChartStructure } from '@/services/chart-structures';
import type { IntradayStructure } from '@/services/intraday-structures';
import type { MarketRegimeSnapshot } from '@/services/market-regime';

export interface SectorRotationItem {
  sector: string;
  symbol: string;
  change: number | null;
  relativeStrength: number | null;
  breakoutState: ChartStructure['breakoutState'];
  intradayState: IntradayStructure['intradayState'];
  leadershipScore: number;
  stance: 'leading' | 'improving' | 'lagging';
  note: string;
}

export interface SectorRotationSnapshot {
  generatedAt: string;
  summary: string;
  items: SectorRotationItem[];
}

function quoteFor(symbol: string, pulse: IndiaMarketPulseQuote[]): IndiaMarketPulseQuote | null {
  return pulse.find((item) => item.symbol === symbol) || null;
}

export function sectorStanceWeight(stance: SectorRotationItem['stance']): number {
  switch (stance) {
    case 'leading': return 0.9;
    case 'improving': return 0.25;
    case 'lagging': return -0.85;
    default: return 0;
  }
}

export function getSectorRotationItem(
  snapshot: SectorRotationSnapshot | null | undefined,
  sector: string | null | undefined,
): SectorRotationItem | null {
  if (!snapshot || !sector) return null;
  return snapshot.items.find((item) => item.sector === sector) || null;
}

function structureBonus(state: ChartStructure['breakoutState'] | undefined): number {
  switch (state) {
    case 'breakout': return 1.2;
    case 'trend-up': return 0.65;
    case 'range': return 0.15;
    case 'trend-down': return -0.75;
    case 'breakdown': return -1.35;
    default: return 0;
  }
}

function intradayBonus(state: IntradayStructure['intradayState'] | undefined): number {
  switch (state) {
    case 'above-vwap': return 0.75;
    case 'orb-up': return 1.05;
    case 'prior-high-reclaim': return 0.55;
    case 'inside-range': return 0.1;
    case 'below-vwap': return -0.35;
    case 'orb-down': return -0.8;
    case 'prior-low-loss': return -0.9;
    default: return 0;
  }
}

function resolveLeadershipScore(
  relativeStrength: number | null,
  breakoutState: ChartStructure['breakoutState'],
  intradayState: IntradayStructure['intradayState'],
  regime: MarketRegimeSnapshot | null,
): number {
  const regimeBonus = regime?.state === 'trend-up'
    ? 0.25
    : regime?.state === 'rotation'
      ? 0.15
      : regime?.state === 'high-volatility'
        ? -0.25
        : regime?.state === 'trend-down'
          ? -0.4
          : 0;
  const score = (relativeStrength ?? 0) * 0.95
    + structureBonus(breakoutState)
    + intradayBonus(intradayState)
    + regimeBonus;
  return Number(score.toFixed(2));
}

export function buildSectorRotationSnapshot(
  pulse: IndiaMarketPulseQuote[],
  structures: Map<string, ChartStructure> = new Map(),
  intradayStructures: Map<string, IntradayStructure> = new Map(),
  regime: MarketRegimeSnapshot | null = null,
): SectorRotationSnapshot {
  const nifty = quoteFor('^NSEI', pulse);
  const items = INDIA_SECTOR_SYMBOLS.map((sector) => {
    const quote = quoteFor(sector.symbol, pulse);
    const structure = structures.get(sector.symbol);
    const intraday = intradayStructures.get(sector.symbol);
    const relativeStrength = typeof quote?.change === 'number' && typeof nifty?.change === 'number'
      ? Number((quote.change - nifty.change).toFixed(2))
      : null;
    const leadershipScore = resolveLeadershipScore(relativeStrength, structure?.breakoutState ?? 'range', intraday?.intradayState ?? 'inside-range', regime);
    const stance: SectorRotationItem['stance'] = leadershipScore >= 1.25 && (structure?.breakoutState === 'breakout' || intraday?.aboveVwap)
      ? 'leading'
      : leadershipScore <= -1.05 || structure?.breakoutState === 'breakdown'
        ? 'lagging'
        : 'improving';
    const signedStrength = typeof relativeStrength === 'number' ? `${relativeStrength >= 0 ? '+' : ''}${relativeStrength.toFixed(2)}%` : 'mixed';
    const note = stance === 'leading'
      ? `${sector.name} is leading with ${signedStrength} relative strength and supportive structure.`
      : stance === 'lagging'
        ? `${sector.name} is trailing the market and needs caution until the tape repairs.`
        : `${sector.name} is mixed but improving enough to monitor closely.`;
    return {
      sector: sector.name,
      symbol: sector.symbol,
      change: quote?.change ?? null,
      relativeStrength,
      breakoutState: structure?.breakoutState ?? 'range',
      intradayState: intraday?.intradayState ?? 'inside-range',
      leadershipScore,
      stance: regime?.state === 'trend-down' && stance === 'leading' ? 'improving' : stance,
      note,
    };
  }).sort((a, b) => b.leadershipScore - a.leadershipScore);

  const leaders = items.filter((item) => item.stance === 'leading').length;
  const topSector = items[0];
  return {
    generatedAt: new Date().toISOString(),
    summary: leaders > 0
      ? `${topSector?.sector ?? 'A sector'} is leading the tape; ${leaders} sector pocket${leaders === 1 ? '' : 's'} are currently in control.`
      : 'Sector leadership is not clean yet. Rotation is still unsettled.',
    items,
  };
}
