import type { StockAnalysisResult } from '@/services/stock-analysis';
import type { IndiaMarketPulseQuote } from '@/services/india-market-pulse';
import type { ChartStructure } from '@/services/chart-structures';
import type { IntradayStructure } from '@/services/intraday-structures';
import type { MarketRegimeSnapshot } from '@/services/market-regime';
import type { TradeIdeaSnapshot } from '@/services/trade-ideas';
import type { SectorRotationSnapshot } from '@/services/sector-rotation';
import { getSectorRotationItem, sectorStanceWeight } from '@/services/sector-rotation';

export type SymbolDecisionSetup =
  | 'orb-breakout'
  | 'vwap-reclaim'
  | 'trend-continuation'
  | 'pullback-buy'
  | 'range-watch'
  | 'breakdown-risk';

export type SymbolDecisionBias = 'buy-bias' | 'watch' | 'hold' | 'reduce-risk';

export interface SymbolDecision {
  symbol: string;
  setup: SymbolDecisionSetup;
  setupLabel: string;
  timeframe: 'intraday' | 'swing' | 'position';
  bias: SymbolDecisionBias;
  score: number;
  confidence: number;
  entryLow: number | null;
  entryHigh: number | null;
  stopLevel: number | null;
  targetOne: number | null;
  targetTwo: number | null;
  invalidation: string;
  whyNow: string;
  whyNot: string;
}

export interface BuildSymbolDecisionInput {
  symbol: string;
  quote?: IndiaMarketPulseQuote | null;
  analysis?: StockAnalysisResult | null;
  structure?: ChartStructure | null;
  intraday?: IntradayStructure | null;
  regime?: MarketRegimeSnapshot | null;
  ideas?: TradeIdeaSnapshot | null;
  sectorRotation?: SectorRotationSnapshot | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundPrice(value: number | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Number(value.toFixed(2)) : null;
}

function quoteFor(symbol: string, pulse: IndiaMarketPulseQuote[]): IndiaMarketPulseQuote | null {
  return pulse.find((item) => item.symbol === symbol) || null;
}

function relativeStrength(quote: IndiaMarketPulseQuote | null | undefined, pulse: IndiaMarketPulseQuote[]): number {
  if (typeof quote?.change !== 'number') return 0;
  const nifty = quoteFor('^NSEI', pulse);
  return typeof nifty?.change === 'number' ? Number((quote.change - nifty.change).toFixed(2)) : 0;
}

function structureScore(state: ChartStructure['breakoutState'] | undefined): number {
  switch (state) {
    case 'breakout': return 2.1;
    case 'trend-up': return 1.3;
    case 'range': return 0.2;
    case 'trend-down': return -1.4;
    case 'breakdown': return -2.2;
    default: return 0;
  }
}

function intradayScore(intraday: IntradayStructure | null | undefined): number {
  if (!intraday) return 0;
  if (intraday.openingRangeBreakout) return 2.1;
  if (intraday.reclaimedPriorHigh) return 1.6;
  if (intraday.aboveVwap) return 0.8;
  if (intraday.openingRangeBreakdown || intraday.lostPriorLow) return -2;
  if (!intraday.aboveVwap) return -0.5;
  return 0;
}

function regimeScore(regime: MarketRegimeSnapshot | null | undefined): number {
  switch (regime?.state) {
    case 'trend-up': return 1;
    case 'rotation': return 0.5;
    case 'range': return 0;
    case 'high-volatility': return -1.1;
    case 'trend-down': return -1.6;
    default: return 0;
  }
}

function ideaScore(symbol: string, ideas: TradeIdeaSnapshot | null | undefined): number {
  const idea = ideas?.ideas.find((item) => item.symbols.includes(symbol));
  if (!idea) return 0;
  if (idea.action === 'buy-bias') return 1.2 + idea.confidence;
  if (idea.action === 'reduce-risk') return -(1 + idea.confidence);
  if (idea.action === 'watch') return 0.3;
  return 0;
}

function sectorContext(
  input: BuildSymbolDecisionInput,
  rs: number,
): { note: string | null; adjustment: number } {
  const idea = input.ideas?.ideas.find((item) => item.symbols.includes(input.symbol)) || null;
  const sectorItem = getSectorRotationItem(input.sectorRotation, idea?.sector || null);
  if (!sectorItem) {
    return { note: null, adjustment: 0 };
  }

  const base = sectorStanceWeight(sectorItem.stance);
  const strengthBonus = sectorItem.leadershipScore / 5;
  let adjustment = Number(clamp(base + strengthBonus, -1.15, 1.25).toFixed(2));
  if (sectorItem.stance === 'leading' && rs > 0) adjustment += 0.2;
  if (sectorItem.stance === 'leading' && rs < 0) adjustment -= 0.15;
  if (sectorItem.stance === 'improving' && rs > 0) adjustment += 0.1;
  if (sectorItem.stance === 'lagging' && rs > 0) adjustment -= 0.3;
  if (sectorItem.stance === 'lagging' && rs < 0) adjustment -= 0.45;
  adjustment = Number(clamp(adjustment, -1.35, 1.4).toFixed(2));

  const signedStrength = typeof sectorItem.relativeStrength === 'number'
    ? `${sectorItem.relativeStrength >= 0 ? '+' : ''}${sectorItem.relativeStrength.toFixed(2)}%`
    : 'mixed';
  const note = sectorItem.stance === 'leading'
    ? `${sectorItem.sector} is leading with ${signedStrength} relative strength, giving this setup a sector tailwind.`
    : sectorItem.stance === 'lagging'
      ? `${sectorItem.sector} is lagging, so the stock needs extra proof before it deserves conviction.`
      : `${sectorItem.sector} is improving, but rotation is still mixed.`;

  return { note, adjustment };
}

function analysisScore(analysis: StockAnalysisResult | null | undefined): number {
  if (!analysis) return 0;
  const score = Number.isFinite(analysis.signalScore) ? analysis.signalScore : 0;
  const normalized = clamp(score / 20, -2.5, 2.5);
  const buyBoost = analysis.signal.toLowerCase().includes('buy') ? 0.8 : analysis.signal.toLowerCase().includes('sell') ? -0.8 : 0;
  return normalized + buyBoost;
}

function resolveSetup(input: BuildSymbolDecisionInput, rs: number): SymbolDecisionSetup {
  const { intraday, structure } = input;
  const sectorItem = getSectorRotationItem(input.sectorRotation, input.ideas?.ideas.find((idea) => idea.symbols.includes(input.symbol))?.sector);
  const sectorLeadThreshold = sectorItem?.stance === 'leading' ? 0.35 : sectorItem?.stance === 'improving' ? 0.15 : 0;
  if (intraday?.openingRangeBreakout) return 'orb-breakout';
  if (intraday?.reclaimedPriorHigh && intraday.aboveVwap) return 'vwap-reclaim';
  if ((structure?.breakoutState === 'breakout' || structure?.breakoutState === 'trend-up') && rs >= (0.75 - sectorLeadThreshold)) return 'trend-continuation';
  if ((structure?.breakoutState === 'trend-up' || structure?.breakoutState === 'range') && rs >= (0 - sectorLeadThreshold) && (input.ideas?.ideas.some((idea) => idea.symbols.includes(input.symbol) && idea.action === 'buy-bias') || !!input.analysis)) return 'pullback-buy';
  if (structure?.breakoutState === 'breakdown' || structure?.breakoutState === 'trend-down' || intraday?.lostPriorLow || intraday?.openingRangeBreakdown) return 'breakdown-risk';
  return 'range-watch';
}

function setupLabel(setup: SymbolDecisionSetup): string {
  switch (setup) {
    case 'orb-breakout': return 'ORB Breakout';
    case 'vwap-reclaim': return 'VWAP Reclaim';
    case 'trend-continuation': return 'Trend Continuation';
    case 'pullback-buy': return 'Pullback Buy';
    case 'breakdown-risk': return 'Breakdown Risk';
    default: return 'Range Watch';
  }
}

function timeframeFor(setup: SymbolDecisionSetup): SymbolDecision['timeframe'] {
  if (setup === 'orb-breakout' || setup === 'vwap-reclaim') return 'intraday';
  if (setup === 'trend-continuation' || setup === 'pullback-buy') return 'swing';
  if (setup === 'breakdown-risk') return 'intraday';
  return 'position';
}

function baseRisk(price: number | null, stop: number | null): number {
  if (typeof price !== 'number' || typeof stop !== 'number') return 0;
  return Math.max(0, price - stop);
}

function deriveLevels(setup: SymbolDecisionSetup, price: number | null, structure: ChartStructure | null | undefined, intraday: IntradayStructure | null | undefined): Pick<SymbolDecision, 'entryLow' | 'entryHigh' | 'stopLevel' | 'targetOne' | 'targetTwo'> {
  const support = structure?.support ?? null;
  const resistance = structure?.resistance ?? null;
  const fallbackStop = typeof price === 'number' ? price * 0.985 : null;

  if (setup === 'orb-breakout') {
    const entry = intraday?.openingRangeHigh ?? price;
    const stop = intraday?.openingRangeLow ?? intraday?.vwap ?? support ?? fallbackStop;
    const risk = baseRisk(entry ?? price, stop);
    return {
      entryLow: roundPrice(entry),
      entryHigh: roundPrice(typeof entry === 'number' ? entry * 1.003 : entry),
      stopLevel: roundPrice(stop),
      targetOne: roundPrice(typeof entry === 'number' ? entry + risk * 1.5 : resistance ?? null),
      targetTwo: roundPrice(typeof entry === 'number' ? entry + risk * 2.4 : resistance != null ? resistance * 1.02 : null),
    };
  }

  if (setup === 'vwap-reclaim') {
    const entry = intraday?.vwap ?? price;
    const stop = support ?? intraday?.openingRangeLow ?? fallbackStop;
    const risk = baseRisk(price, stop);
    return {
      entryLow: roundPrice(entry),
      entryHigh: roundPrice(typeof price === 'number' ? price : entry),
      stopLevel: roundPrice(stop),
      targetOne: roundPrice(resistance ?? (typeof price === 'number' ? price + risk * 1.4 : null)),
      targetTwo: roundPrice(typeof resistance === 'number' ? resistance * 1.02 : typeof price === 'number' ? price + risk * 2.1 : null),
    };
  }

  if (setup === 'trend-continuation' || setup === 'pullback-buy') {
    const entryLow = support ?? (typeof price === 'number' ? price * 0.992 : null);
    const entryHigh = price ?? resistance ?? null;
    const stop = support != null ? support * 0.992 : fallbackStop;
    const risk = typeof entryHigh === 'number' && typeof stop === 'number' ? Math.max(0, entryHigh - stop) : 0;
    return {
      entryLow: roundPrice(entryLow),
      entryHigh: roundPrice(entryHigh),
      stopLevel: roundPrice(stop),
      targetOne: roundPrice(resistance ?? (typeof entryHigh === 'number' ? entryHigh + risk * 1.3 : null)),
      targetTwo: roundPrice(typeof resistance === 'number' ? resistance * 1.03 : typeof entryHigh === 'number' ? entryHigh + risk * 2 : null),
    };
  }

  if (setup === 'breakdown-risk') {
    return {
      entryLow: null,
      entryHigh: null,
      stopLevel: roundPrice(support ?? fallbackStop),
      targetOne: null,
      targetTwo: null,
    };
  }

  return {
    entryLow: roundPrice(support ?? null),
    entryHigh: roundPrice(resistance ?? price ?? null),
    stopLevel: roundPrice(support ?? fallbackStop),
    targetOne: roundPrice(resistance ?? null),
    targetTwo: roundPrice(typeof resistance === 'number' ? resistance * 1.02 : null),
  };
}

function buildWhyNow(setup: SymbolDecisionSetup, input: BuildSymbolDecisionInput, rs: number, sectorNote: string | null): string {
  const quoteLine = typeof input.quote?.change === 'number'
    ? `${input.quote.display} is ${input.quote.change >= 0 ? 'up' : 'down'} ${Math.abs(input.quote.change).toFixed(2)}%`
    : `${input.symbol} is active on the tape`;
  const rsLine = rs ? `with relative strength ${rs >= 0 ? '+' : ''}${rs.toFixed(2)}% vs Nifty` : 'with limited relative-strength confirmation';
  const structureLine = input.structure ? `Daily structure is ${input.structure.breakoutState}.` : 'Daily structure is still forming.';
  const intradayLine = input.intraday ? `Intraday state is ${input.intraday.intradayState}.` : 'Intraday confirmation is limited.';

  switch (setup) {
    case 'orb-breakout':
      return `${quoteLine} ${rsLine}. ${sectorNote || 'Opening-range structure is expanding in favor of continuation.'}`;
    case 'vwap-reclaim':
      return `${quoteLine} ${rsLine}. ${sectorNote || 'Price has reclaimed session control near VWAP and is trying to convert it into support.'}`;
    case 'trend-continuation':
      return `${quoteLine} ${rsLine}. ${sectorNote || structureLine}`;
    case 'pullback-buy':
      return `${quoteLine} ${rsLine}. ${sectorNote || 'The setup is constructive if support holds and momentum rebuilds.'}`;
    case 'breakdown-risk':
      return `${quoteLine}. ${structureLine} ${intradayLine}`;
    default:
      return `${quoteLine}. ${sectorNote || structureLine} ${intradayLine}`;
  }
}

function buildWhyNot(setup: SymbolDecisionSetup, input: BuildSymbolDecisionInput, score: number, sectorNote: string | null): string {
  const regime = input.regime?.state;
  if (setup === 'breakdown-risk') return 'The chart is weak enough that protecting capital matters more than forcing a new trade.';
  if (regime === 'trend-down' || regime === 'high-volatility') return 'The broader regime is hostile, so even good-looking setups need tighter risk and smaller size.';
  if (score < 3) return 'The structure is promising but still incomplete. It needs confirmation before it earns full conviction.';
  if (sectorNote && score < 4.5) return sectorNote;
  if (!input.intraday?.aboveVwap && setup !== 'trend-continuation') return 'Intraday control is not fully established yet, so chasing the first move can still fail.';
  return 'The setup is usable, but only if price respects the planned entry and stop zones.';
}

function buildBias(setup: SymbolDecisionSetup, score: number): SymbolDecisionBias {
  if (setup === 'breakdown-risk' || score <= -1) return 'reduce-risk';
  if (score >= 4.5) return 'buy-bias';
  if (score >= 2.2) return 'hold';
  return 'watch';
}

export function buildSymbolDecision(input: BuildSymbolDecisionInput, pulse: IndiaMarketPulseQuote[] = []): SymbolDecision {
  const rs = relativeStrength(input.quote, pulse);
  const sector = sectorContext(input, rs);
  const score = Number((
    analysisScore(input.analysis)
    + structureScore(input.structure?.breakoutState)
    + intradayScore(input.intraday)
    + regimeScore(input.regime)
    + ideaScore(input.symbol, input.ideas)
    + clamp(rs / 1.5, -2.5, 2.5)
    + sector.adjustment
  ).toFixed(2));

  const setup = resolveSetup(input, rs);
  const levels = deriveLevels(setup, input.quote?.price ?? input.analysis?.currentPrice ?? input.structure?.lastClose ?? null, input.structure, input.intraday);
  const confidence = Math.round(clamp(50 + score * 8, 18, 96));
  const bias = buildBias(setup, score);
  const invalidation = setup === 'breakdown-risk'
    ? `Do not add risk while price stays below ${levels.stopLevel != null ? `Rs ${levels.stopLevel.toFixed(2)}` : 'the recent support zone'}.`
    : `The setup weakens if price loses ${levels.stopLevel != null ? `Rs ${levels.stopLevel.toFixed(2)}` : 'the planned stop zone'} or relative strength fades.`;

  return {
    symbol: input.symbol,
    setup,
    setupLabel: setupLabel(setup),
    timeframe: timeframeFor(setup),
    bias,
    score,
    confidence,
    entryLow: levels.entryLow,
    entryHigh: levels.entryHigh,
    stopLevel: levels.stopLevel,
    targetOne: levels.targetOne,
    targetTwo: levels.targetTwo,
    invalidation,
    whyNow: buildWhyNow(setup, input, rs, sector.note),
    whyNot: buildWhyNot(setup, input, score, sector.note),
  };
}

export function buildSymbolDecisionMap(
  symbols: string[],
  pulse: IndiaMarketPulseQuote[] = [],
  analyses: StockAnalysisResult[] = [],
  structures: Map<string, ChartStructure> = new Map(),
  intradayStructures: Map<string, IntradayStructure> = new Map(),
  regime: MarketRegimeSnapshot | null = null,
  ideas: TradeIdeaSnapshot | null = null,
  sectorRotation: SectorRotationSnapshot | null = null,
): Map<string, SymbolDecision> {
  const unique = [...new Set(symbols.filter(Boolean))];
  const decisions = new Map<string, SymbolDecision>();
  for (const symbol of unique) {
    decisions.set(symbol, buildSymbolDecision({
      symbol,
      quote: quoteFor(symbol, pulse),
      analysis: analyses.find((item) => item.symbol === symbol) || null,
      structure: structures.get(symbol) || null,
      intraday: intradayStructures.get(symbol) || null,
      regime,
      ideas,
      sectorRotation,
    }, pulse));
  }
  return decisions;
}
