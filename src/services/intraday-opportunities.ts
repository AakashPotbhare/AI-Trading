import type { IndiaMarketPulseQuote } from '@/services/india-market-pulse';
import type { TradeIdeaSnapshot } from '@/services/trade-ideas';
import type { ChartStructure } from '@/services/chart-structures';
import type { MarketRegimeSnapshot } from '@/services/market-regime';
import type { IntradayStructure, IntradayState } from '@/services/intraday-structures';
import type { SectorRotationSnapshot } from '@/services/sector-rotation';
import { getPortfolioHoldings } from '@/services/portfolio-advisor';
import { buildSymbolDecision } from '@/services/symbol-decision-engine';

export interface IntradayOpportunity {
  symbol: string;
  sector: string | null;
  name: string;
  price: number | null;
  change: number | null;
  relativeStrength: number | null;
  support: number | null;
  resistance: number | null;
  stopLevel: number | null;
  breakoutState: 'breakout' | 'breakdown' | 'trend-up' | 'trend-down' | 'range';
  sparkline: number[];
  intradayState: IntradayState;
  vwap: number | null;
  openingRangeHigh: number | null;
  openingRangeLow: number | null;
  priorDayHigh: number | null;
  priorDayLow: number | null;
  setup: 'momentum' | 'breakout-watch' | 'dip-buy-watch' | 'risk-off';
  score: number;
  confidence: number;
  entryZone: string;
  targetOne: number | null;
  targetTwo: number | null;
  rationale: string;
  actionPlan: string;
  risk: string;
}

export interface IntradayOpportunitySnapshot {
  generatedAt: string;
  summary: string;
  items: IntradayOpportunity[];
}

function quoteFor(symbol: string, pulse: IndiaMarketPulseQuote[]): IndiaMarketPulseQuote | null {
  return pulse.find((item) => item.symbol === symbol) || null;
}

function getNiftyChange(pulse: IndiaMarketPulseQuote[]): number {
  const nifty = quoteFor('^NSEI', pulse);
  return typeof nifty?.change === 'number' ? nifty.change : 0;
}

function getVixChange(pulse: IndiaMarketPulseQuote[]): number {
  const vix = quoteFor('^INDIAVIX', pulse);
  return typeof vix?.change === 'number' ? vix.change : 0;
}

function relativeStrength(quote: IndiaMarketPulseQuote, pulse: IndiaMarketPulseQuote[]): number | null {
  if (typeof quote.change !== 'number') return null;
  return Number((quote.change - getNiftyChange(pulse)).toFixed(2));
}

function scoreOpportunity(
  quote: IndiaMarketPulseQuote,
  pulse: IndiaMarketPulseQuote[],
  ideas: TradeIdeaSnapshot | null,
  sectors: SectorRotationSnapshot | null,
  structures: Map<string, ChartStructure>,
  regime: MarketRegimeSnapshot | null,
  intradayStructures: Map<string, IntradayStructure>,
): IntradayOpportunity | null {
  if (!quote.symbol.endsWith('.NS') || typeof quote.change !== 'number') return null;
  const rs = relativeStrength(quote, pulse);
  const matchingIdea = ideas?.ideas.find((idea) => idea.symbols.includes(quote.symbol)) || null;
  const structure = structures.get(quote.symbol);
  const intraday = intradayStructures.get(quote.symbol);
  const decision = buildSymbolDecision({
    symbol: quote.symbol,
    quote,
    structure,
    intraday,
    regime,
    ideas,
    sectorRotation: sectors,
  }, pulse);
  const score = decision.score;
  const entryZone = typeof decision.entryLow === 'number' && typeof decision.entryHigh === 'number'
    ? `Rs ${decision.entryLow.toFixed(2)} - Rs ${decision.entryHigh.toFixed(2)}`
    : typeof decision.entryLow === 'number'
      ? `Above Rs ${decision.entryLow.toFixed(2)}`
      : 'Wait for confirmation';
  const vix = getVixChange(pulse);

  if (score >= 3) {
    return {
      symbol: quote.symbol,
      sector: matchingIdea?.sector || null,
      name: quote.name,
      price: quote.price ?? null,
      change: quote.change,
      relativeStrength: rs,
      support: structure?.support ?? null,
      resistance: structure?.resistance ?? null,
      stopLevel: structure?.stopLevel ?? null,
      breakoutState: structure?.breakoutState ?? 'range',
      sparkline: structure?.sparkline ?? [],
      intradayState: intraday?.intradayState ?? 'inside-range',
      vwap: intraday?.vwap ?? null,
      openingRangeHigh: intraday?.openingRangeHigh ?? null,
      openingRangeLow: intraday?.openingRangeLow ?? null,
      priorDayHigh: intraday?.priorDayHigh ?? null,
      priorDayLow: intraday?.priorDayLow ?? null,
      setup: 'momentum',
      score,
      confidence: decision.confidence,
      entryZone,
      targetOne: decision.targetOne,
      targetTwo: decision.targetTwo,
      rationale: `${decision.whyNow}${matchingIdea?.sector ? ` Catalyst sector: ${matchingIdea.sector}.` : ''}`,
      actionPlan: `Use ${entryZone} as the action zone and stay disciplined above the stop.`,
      risk: decision.invalidation,
    };
  }

  if (score >= 1.2) {
    return {
      symbol: quote.symbol,
      sector: matchingIdea?.sector || null,
      name: quote.name,
      price: quote.price ?? null,
      change: quote.change,
      relativeStrength: rs,
      support: structure?.support ?? null,
      resistance: structure?.resistance ?? null,
      stopLevel: structure?.stopLevel ?? null,
      breakoutState: structure?.breakoutState ?? 'range',
      sparkline: structure?.sparkline ?? [],
      intradayState: intraday?.intradayState ?? 'inside-range',
      vwap: intraday?.vwap ?? null,
      openingRangeHigh: intraday?.openingRangeHigh ?? null,
      openingRangeLow: intraday?.openingRangeLow ?? null,
      priorDayHigh: intraday?.priorDayHigh ?? null,
      priorDayLow: intraday?.priorDayLow ?? null,
      setup: 'breakout-watch',
      score,
      confidence: decision.confidence,
      entryZone,
      targetOne: decision.targetOne,
      targetTwo: decision.targetTwo,
      rationale: decision.whyNow,
      actionPlan: `Keep it on the breakout list and act only if price confirms through ${entryZone}.`,
      risk: `Do not buy a false breakout while India VIX is ${vix >= 0 ? 'rising' : 'mixed'} and the setup is still unconfirmed.`,
    };
  }

  if (score > -1 && (matchingIdea?.action === 'buy-bias' || (rs || 0) > 0.5)) {
    return {
      symbol: quote.symbol,
      sector: matchingIdea?.sector || null,
      name: quote.name,
      price: quote.price ?? null,
      change: quote.change,
      relativeStrength: rs,
      support: structure?.support ?? null,
      resistance: structure?.resistance ?? null,
      stopLevel: structure?.stopLevel ?? null,
      breakoutState: structure?.breakoutState ?? 'range',
      sparkline: structure?.sparkline ?? [],
      intradayState: intraday?.intradayState ?? 'inside-range',
      vwap: intraday?.vwap ?? null,
      openingRangeHigh: intraday?.openingRangeHigh ?? null,
      openingRangeLow: intraday?.openingRangeLow ?? null,
      priorDayHigh: intraday?.priorDayHigh ?? null,
      priorDayLow: intraday?.priorDayLow ?? null,
      setup: 'dip-buy-watch',
      score,
      confidence: decision.confidence,
      entryZone,
      targetOne: decision.targetOne,
      targetTwo: decision.targetTwo,
      rationale: decision.whyNow,
      actionPlan: `Wait for a clean bounce through ${entryZone} before treating it as active.`,
      risk: decision.whyNot,
    };
  }

  return {
      symbol: quote.symbol,
      sector: matchingIdea?.sector || null,
      name: quote.name,
    price: quote.price ?? null,
    change: quote.change,
    relativeStrength: rs,
    support: structure?.support ?? null,
    resistance: structure?.resistance ?? null,
    stopLevel: structure?.stopLevel ?? null,
    breakoutState: structure?.breakoutState ?? 'range',
    sparkline: structure?.sparkline ?? [],
    intradayState: intraday?.intradayState ?? 'inside-range',
    vwap: intraday?.vwap ?? null,
    openingRangeHigh: intraday?.openingRangeHigh ?? null,
    openingRangeLow: intraday?.openingRangeLow ?? null,
    priorDayHigh: intraday?.priorDayHigh ?? null,
    priorDayLow: intraday?.priorDayLow ?? null,
    setup: 'risk-off',
    score,
    confidence: decision.confidence,
    entryZone,
    targetOne: decision.targetOne,
    targetTwo: decision.targetTwo,
    rationale: decision.whyNow,
    actionPlan: 'Keep it off the active list unless the structure improves materially.',
    risk: decision.whyNot,
  };
}

export function buildIntradayOpportunitySnapshot(
  pulse: IndiaMarketPulseQuote[],
  ideas: TradeIdeaSnapshot | null,
  sectors: SectorRotationSnapshot | null = null,
  structures: Map<string, ChartStructure> = new Map(),
  regime: MarketRegimeSnapshot | null = null,
  intradayStructures: Map<string, IntradayStructure> = new Map(),
): IntradayOpportunitySnapshot {
  const portfolioSymbols = new Set(getPortfolioHoldings().map((item) => item.symbol));
  const candidates = pulse
    .map((quote) => scoreOpportunity(quote, pulse, ideas, sectors, structures, regime, intradayStructures))
    .filter(Boolean) as IntradayOpportunity[];

  const ranked = candidates
    .sort((a, b) => {
      const portfolioBoost = Number(portfolioSymbols.has(b.symbol)) - Number(portfolioSymbols.has(a.symbol));
      if (portfolioBoost !== 0) return portfolioBoost;
      return b.score - a.score;
    })
    .slice(0, 6);

  const hotCount = ranked.filter((item) => item.setup === 'momentum' || item.setup === 'breakout-watch').length;
  return {
    generatedAt: new Date().toISOString(),
    summary: hotCount > 0
      ? `${hotCount} live intraday setup${hotCount === 1 ? '' : 's'} are showing usable structure right now.`
      : 'No clean intraday edge yet. Stay selective and avoid forcing trades.',
    items: ranked,
  };
}
