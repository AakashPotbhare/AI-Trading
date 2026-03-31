import type { IndiaMarketPulseQuote } from '@/services/india-market-pulse';
import type { MarketRegimeSnapshot, MarketRegimeState } from '@/services/market-regime';
import type { TradingPreferences, TradingRiskMode } from '@/services/trading-preferences';
import type { IntradayOpportunitySnapshot } from '@/services/intraday-opportunities';
import type { TradeIdeaSnapshot } from '@/services/trade-ideas';
import type { WatchlistFocusSnapshot } from '@/services/watchlist-focus';
import type { ChartStructure } from '@/services/chart-structures';
import { formatIndiaMoney } from '@/config/india-trading';
import { getPortfolioHoldings, type PortfolioHolding } from '@/services/portfolio-advisor';

export interface RiskControlsPreferences {
  accountCapital: number;
  riskPerTradePct: number;
  maxDailyLossPct: number;
  maxConcurrentPositions: number;
  maxPortfolioExposurePct: number;
  maxSinglePositionExposurePct: number;
}

export interface RiskSizingPlan {
  symbol: string;
  name: string;
  source: 'scanner' | 'watchlist' | 'idea';
  setup: string;
  confidence: number;
  entryPrice: number;
  stopPrice: number;
  stopDistanceRs: number;
  stopDistancePct: number;
  quantity: number;
  notionalRs: number;
  riskRs: number;
  bindingConstraint: 'risk' | 'daily-loss' | 'exposure' | 'slots';
  rationale: string;
}

export interface RiskControlsSnapshot {
  generatedAt: string;
  summary: string;
  riskMode: TradingRiskMode;
  regimeState: MarketRegimeState | 'unknown';
  regimeSummary: string;
  posture: 'offensive' | 'balanced' | 'defensive';
  tradeState: 'ready' | 'wait';
  accountCapitalRs: number;
  maxRiskPerTradeRs: number;
  maxDailyLossRs: number;
  maxGrossExposureRs: number;
  maxSinglePositionRs: number;
  openRiskRs: number;
  openExposureRs: number;
  remainingDailyLossRs: number;
  remainingTradeSlots: number;
  suggestedSize: RiskSizingPlan | null;
  guardrails: string[];
  noTradeConditions: string[];
}

export const RISK_CONTROLS_EVENT = 'wm-india-risk-controls-changed';

const STORAGE_KEY = 'wm-india-risk-controls-v1';

const DEFAULTS: RiskControlsPreferences = {
  accountCapital: 1_000_000,
  riskPerTradePct: 0.0075,
  maxDailyLossPct: 0.02,
  maxConcurrentPositions: 4,
  maxPortfolioExposurePct: 0.35,
  maxSinglePositionExposurePct: 0.20,
};

function safeParse(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function toNumber(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function coercePreferences(value: unknown): RiskControlsPreferences {
  if (!value || typeof value !== 'object') return DEFAULTS;
  const obj = value as Record<string, unknown>;
  const accountCapital = toNumber(obj.accountCapital);
  const riskPerTradePct = toNumber(obj.riskPerTradePct);
  const maxDailyLossPct = toNumber(obj.maxDailyLossPct);
  const maxConcurrentPositions = toNumber(obj.maxConcurrentPositions);
  const maxPortfolioExposurePct = toNumber(obj.maxPortfolioExposurePct);
  const maxSinglePositionExposurePct = toNumber(obj.maxSinglePositionExposurePct);

  return {
    accountCapital: accountCapital !== null && accountCapital >= 0 ? accountCapital : DEFAULTS.accountCapital,
    riskPerTradePct: riskPerTradePct !== null ? clamp(riskPerTradePct, 0.001, 0.05) : DEFAULTS.riskPerTradePct,
    maxDailyLossPct: maxDailyLossPct !== null ? clamp(maxDailyLossPct, 0.0025, 0.1) : DEFAULTS.maxDailyLossPct,
    maxConcurrentPositions: maxConcurrentPositions !== null ? clamp(Math.round(maxConcurrentPositions), 1, 12) : DEFAULTS.maxConcurrentPositions,
    maxPortfolioExposurePct: maxPortfolioExposurePct !== null ? clamp(maxPortfolioExposurePct, 0.05, 1) : DEFAULTS.maxPortfolioExposurePct,
    maxSinglePositionExposurePct: maxSinglePositionExposurePct !== null ? clamp(maxSinglePositionExposurePct, 0.01, 1) : DEFAULTS.maxSinglePositionExposurePct,
  };
}

function formatMoney(value: number): string {
  return formatIndiaMoney(value, 0, 0);
}

function getModeMultiplier(mode: TradingRiskMode): number {
  if (mode === 'conservative') return 0.8;
  if (mode === 'aggressive') return 1.15;
  return 1;
}

function getRegimeRiskMultiplier(regime: MarketRegimeSnapshot | null): number {
  if (!regime) return 0.95;
  if (regime.state === 'high-volatility' || regime.state === 'trend-down') return 0.7;
  if (regime.state === 'trend-up') return 1.05;
  if (regime.state === 'rotation') return 0.95;
  return 0.9;
}

function getRegimeExposureMultiplier(regime: MarketRegimeSnapshot | null): number {
  if (!regime) return 0.9;
  if (regime.state === 'high-volatility' || regime.state === 'trend-down') return 0.7;
  if (regime.state === 'trend-up') return 1.1;
  if (regime.state === 'rotation') return 0.95;
  return 0.85;
}

function getPosture(regime: MarketRegimeSnapshot | null, mode: TradingRiskMode): 'offensive' | 'balanced' | 'defensive' {
  if (!regime) {
    return mode === 'aggressive' ? 'balanced' : 'defensive';
  }
  if (regime.state === 'high-volatility' || regime.state === 'trend-down') return 'defensive';
  if (regime.state === 'trend-up' && mode !== 'conservative') return 'offensive';
  if (regime.state === 'rotation') return 'balanced';
  return regime.posture;
}

function quoteFor(symbol: string, pulse: IndiaMarketPulseQuote[]): IndiaMarketPulseQuote | null {
  return pulse.find((item) => item.symbol === symbol) || null;
}

function fallbackStopPct(mode: TradingRiskMode, regime: MarketRegimeSnapshot | null): number {
  const base = mode === 'conservative' ? 0.016 : mode === 'aggressive' ? 0.025 : 0.02;
  const regimeFactor = !regime
    ? 1
    : regime.state === 'high-volatility'
      ? 1.25
      : regime.state === 'trend-down'
        ? 1.15
        : regime.state === 'trend-up'
          ? 0.9
          : regime.state === 'rotation'
            ? 1
            : 1.05;
  return clamp(base * regimeFactor, 0.01, 0.06);
}

function computeHoldingRisk(
  holding: PortfolioHolding,
  pulse: IndiaMarketPulseQuote[],
  chartStructures: Map<string, ChartStructure>,
  fallbackPct: number,
): { exposureRs: number; riskRs: number } {
  const quote = quoteFor(holding.symbol, pulse);
  const structure = chartStructures.get(holding.symbol);
  const price = quote?.price ?? holding.averagePrice;
  const stop = structure?.stopLevel ?? (price > 0 ? price * (1 - fallbackPct) : null);
  const priceIsValid = Number.isFinite(price);
  const exposureRs = priceIsValid ? price * holding.quantity : 0;
  const riskPerShare = priceIsValid && typeof stop === 'number' && stop > 0 ? Math.max(0, price - stop) : priceIsValid ? price * fallbackPct : 0;
  return {
    exposureRs,
    riskRs: Math.max(0, riskPerShare * holding.quantity),
  };
}

function chooseScannerCandidate(snapshot: IntradayOpportunitySnapshot | null): RiskSizingPlan | null {
  if (!snapshot) return null;
  const item = snapshot.items.find((entry) => entry.setup !== 'risk-off' && typeof entry.price === 'number' && typeof entry.stopLevel === 'number' && entry.stopLevel < entry.price);
  if (!item || typeof item.price !== 'number' || typeof item.stopLevel !== 'number') return null;
  const stopDistanceRs = item.price - item.stopLevel;
  return {
    symbol: item.symbol,
    name: item.name,
    source: 'scanner',
    setup: item.setup,
    confidence: item.confidence,
    entryPrice: item.price,
    stopPrice: item.stopLevel,
    stopDistanceRs,
    stopDistancePct: item.price > 0 ? stopDistanceRs / item.price : 0,
    quantity: 0,
    notionalRs: 0,
    riskRs: 0,
    bindingConstraint: 'risk',
    rationale: item.rationale,
  };
}

function chooseWatchlistCandidate(snapshot: WatchlistFocusSnapshot | null): RiskSizingPlan | null {
  if (!snapshot) return null;
  const item = snapshot.items.find((entry) => entry.stance === 'focus-long' && typeof entry.price === 'number' && typeof entry.stopLevel === 'number' && entry.stopLevel < entry.price);
  if (!item || typeof item.price !== 'number' || typeof item.stopLevel !== 'number') return null;
  const stopDistanceRs = item.price - item.stopLevel;
  return {
    symbol: item.symbol,
    name: item.name,
    source: 'watchlist',
    setup: item.setup,
    confidence: item.confidence,
    entryPrice: item.price,
    stopPrice: item.stopLevel,
    stopDistanceRs,
    stopDistancePct: item.price > 0 ? stopDistanceRs / item.price : 0,
    quantity: 0,
    notionalRs: 0,
    riskRs: 0,
    bindingConstraint: 'risk',
    rationale: item.note,
  };
}

function chooseIdeaCandidate(
  snapshot: TradeIdeaSnapshot | null,
  pulse: IndiaMarketPulseQuote[],
  chartStructures: Map<string, ChartStructure>,
  fallbackPct: number,
): RiskSizingPlan | null {
  if (!snapshot) return null;
  const idea = snapshot.ideas.find((entry) => entry.action === 'buy-bias');
  if (!idea) return null;
  const symbol = idea.leadingSymbol || idea.symbols[0];
  if (!symbol) return null;
  const quote = quoteFor(symbol, pulse) || idea.symbols.map((item) => quoteFor(item, pulse)).find((item): item is IndiaMarketPulseQuote => !!item) || null;
  const price = quote?.price ?? null;
  if (typeof price !== 'number' || price <= 0) return null;
  const structure = chartStructures.get(symbol) || idea.symbols.map((item) => chartStructures.get(item)).find((item): item is ChartStructure => !!item) || null;
  const stopPrice = structure?.stopLevel ?? Number((price * (1 - fallbackPct)).toFixed(2));
  if (typeof stopPrice !== 'number' || stopPrice <= 0 || stopPrice >= price) return null;
  const stopDistanceRs = price - stopPrice;
  return {
    symbol,
    name: quote?.name || quote?.display || symbol,
    source: 'idea',
    setup: idea.setup,
    confidence: idea.confidence,
    entryPrice: price,
    stopPrice,
    stopDistanceRs,
    stopDistancePct: stopDistanceRs / price,
    quantity: 0,
    notionalRs: 0,
    riskRs: 0,
    bindingConstraint: 'risk',
    rationale: `${idea.whyItMatters} ${idea.risk}`,
  };
}

function chooseCandidate(
  input: BuildRiskControlsSnapshotInput,
  fallbackPct: number,
): RiskSizingPlan | null {
  return chooseScannerCandidate(input.intradayOpportunities)
    ?? chooseWatchlistCandidate(input.watchlistFocus)
    ?? chooseIdeaCandidate(input.tradeIdeas, input.pulse, input.chartStructures, fallbackPct);
}

function buildGuardrails(
  prefs: RiskControlsPreferences,
  riskMode: TradingRiskMode,
  posture: 'offensive' | 'balanced' | 'defensive',
  maxRiskPerTradeRs: number,
  maxDailyLossRs: number,
  maxGrossExposureRs: number,
  maxSinglePositionRs: number,
): string[] {
  const regimeGuard = posture === 'defensive'
    ? 'Stay smaller in defensive or high-volatility tapes and prefer setups with obvious support.'
    : posture === 'offensive'
      ? 'You can be a little more flexible, but only with clean structure and strict stops.'
      : 'Trade selectively and require confirmation before adding size.';
  return [
    `Risk no more than ${formatMoney(maxRiskPerTradeRs)} on one trade and ${formatMoney(maxDailyLossRs)} across the day.`,
    `Keep gross open exposure below ${formatMoney(maxGrossExposureRs)} and any single position below ${formatMoney(maxSinglePositionRs)}.`,
    'If a setup does not have a visible stop, it does not qualify for size.',
    `Hold at most ${prefs.maxConcurrentPositions} open positions and pause new entries when the cap is reached.`,
    `${regimeGuard} Current mode: ${riskMode}.`,
  ];
}

function buildNoTradeConditions(
  posture: 'offensive' | 'balanced' | 'defensive',
  remainingDailyLossRs: number,
  remainingTradeSlots: number,
  candidate: RiskSizingPlan | null,
): string[] {
  const blocks: string[] = [];
  if (posture === 'defensive') {
    blocks.push('No new size if the tape stays defensive or high-volatility and support is not holding.');
  } else {
    blocks.push('No new size if the market loses structure and the opening range turns sloppy.');
  }
  if (remainingDailyLossRs <= 0) {
    blocks.push('No trade when the daily loss budget is exhausted.');
  } else {
    blocks.push(`No trade when the remaining daily loss buffer falls below ${formatMoney(remainingDailyLossRs)}.`);
  }
  if (remainingTradeSlots <= 0) {
    blocks.push('No trade when the maximum number of concurrent positions is already in use.');
  }
  if (!candidate) {
    blocks.push('No trade when there is no setup with a valid stop and a clear entry zone.');
  } else if (candidate.stopDistancePct > 0.05) {
    blocks.push('No trade when the stop is too wide for the current risk budget.');
  }
  return blocks;
}

export interface BuildRiskControlsSnapshotInput {
  pulse: IndiaMarketPulseQuote[];
  regime: MarketRegimeSnapshot | null;
  tradingPreferences: TradingPreferences | null;
  chartStructures: Map<string, ChartStructure>;
  intradayOpportunities: IntradayOpportunitySnapshot | null;
  tradeIdeas: TradeIdeaSnapshot | null;
  watchlistFocus: WatchlistFocusSnapshot | null;
}

export function getRiskControlPreferences(): RiskControlsPreferences {
  return coercePreferences(safeParse(localStorage.getItem(STORAGE_KEY)));
}

export function setRiskControlPreferences(next: RiskControlsPreferences): void {
  const cleaned = coercePreferences(next);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
  window.dispatchEvent(new CustomEvent(RISK_CONTROLS_EVENT, { detail: { preferences: cleaned } }));
}

export function buildRiskControlsSnapshot(input: BuildRiskControlsSnapshotInput): RiskControlsSnapshot {
  const prefs = getRiskControlPreferences();
  const riskMode = input.tradingPreferences?.riskMode ?? 'balanced';
  const modeMultiplier = getModeMultiplier(riskMode);
  const regimeRiskMultiplier = getRegimeRiskMultiplier(input.regime);
  const regimeExposureMultiplier = getRegimeExposureMultiplier(input.regime);
  const posture = getPosture(input.regime, riskMode);
  const fallbackPct = fallbackStopPct(riskMode, input.regime);

  const accountCapitalRs = prefs.accountCapital;
  const maxRiskPerTradeRs = accountCapitalRs * prefs.riskPerTradePct * modeMultiplier * regimeRiskMultiplier;
  const maxDailyLossRs = accountCapitalRs * prefs.maxDailyLossPct * modeMultiplier * regimeRiskMultiplier;
  const maxGrossExposureRs = accountCapitalRs * prefs.maxPortfolioExposurePct * regimeExposureMultiplier;
  const maxSinglePositionRs = accountCapitalRs * prefs.maxSinglePositionExposurePct * regimeExposureMultiplier;

  const holdings = getPortfolioHoldings();
  let openRiskRs = 0;
  let openExposureRs = 0;
  for (const holding of holdings) {
    const risk = computeHoldingRisk(holding, input.pulse, input.chartStructures, fallbackPct);
    openRiskRs += risk.riskRs;
    openExposureRs += risk.exposureRs;
  }

  const remainingDailyLossRs = Math.max(0, maxDailyLossRs - openRiskRs);
  const remainingTradeSlots = Math.max(0, prefs.maxConcurrentPositions - holdings.length);
  const riskBudgetRs = Math.min(maxRiskPerTradeRs, remainingDailyLossRs);
  const candidate = chooseCandidate(input, fallbackPct);

  let suggestedSize: RiskSizingPlan | null = null;
  if (candidate && candidate.entryPrice > 0 && candidate.stopPrice > 0 && candidate.stopPrice < candidate.entryPrice && remainingTradeSlots > 0 && riskBudgetRs > 0) {
    const perShareRisk = Math.max(candidate.stopDistanceRs, candidate.entryPrice * fallbackPct);
    const riskBasedQty = Math.floor(riskBudgetRs / perShareRisk);
    const exposureBasedQty = Math.floor(maxSinglePositionRs / candidate.entryPrice);
    const slotBasedQty = remainingTradeSlots > 0 ? Number.MAX_SAFE_INTEGER : 0;
    const quantity = Math.max(0, Math.min(riskBasedQty, exposureBasedQty, slotBasedQty));
    if (quantity > 0) {
      const riskRs = quantity * perShareRisk;
      const notionalRs = quantity * candidate.entryPrice;
      const bindingConstraint: RiskSizingPlan['bindingConstraint'] = quantity === riskBasedQty
        ? (remainingDailyLossRs < maxRiskPerTradeRs ? 'daily-loss' : 'risk')
        : quantity === exposureBasedQty
          ? 'exposure'
          : 'slots';
      suggestedSize = {
        ...candidate,
        quantity,
        notionalRs,
        riskRs,
        bindingConstraint,
      };
    }
  }

  const tradeState: RiskControlsSnapshot['tradeState'] = suggestedSize ? 'ready' : 'wait';
  const regimeState = input.regime?.state ?? 'unknown';
  const regimeSummary = input.regime?.summary ?? 'Regime data is not ready yet.';

  const guardrails = buildGuardrails(
    prefs,
    riskMode,
    posture,
    maxRiskPerTradeRs,
    maxDailyLossRs,
    maxGrossExposureRs,
    maxSinglePositionRs,
  );
  const noTradeConditions = buildNoTradeConditions(posture, remainingDailyLossRs, remainingTradeSlots, candidate);

  const summary = suggestedSize
    ? `${posture.charAt(0).toUpperCase()}${posture.slice(1)} posture: ${formatMoney(maxRiskPerTradeRs)} max risk per trade, ${formatMoney(maxDailyLossRs)} daily loss cap, and ${suggestedSize.quantity} share${suggestedSize.quantity === 1 ? '' : 's'} of ${suggestedSize.symbol} fit the current stop.`
    : `${posture.charAt(0).toUpperCase()}${posture.slice(1)} posture: guardrails are live, but no fresh setup clears the size rules yet.`;

  return {
    generatedAt: new Date().toISOString(),
    summary,
    riskMode,
    regimeState,
    regimeSummary,
    posture,
    tradeState,
    accountCapitalRs,
    maxRiskPerTradeRs,
    maxDailyLossRs,
    maxGrossExposureRs,
    maxSinglePositionRs,
    openRiskRs,
    openExposureRs,
    remainingDailyLossRs,
    remainingTradeSlots,
    suggestedSize,
    guardrails,
    noTradeConditions,
  };
}
