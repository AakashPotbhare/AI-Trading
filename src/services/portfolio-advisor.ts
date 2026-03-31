import type { TradeIdeaSnapshot } from '@/services/trade-ideas';
import type { IndiaMarketPulseQuote } from '@/services/india-market-pulse';
import type { ChartStructure } from '@/services/chart-structures';
import type { MarketRegimeSnapshot } from '@/services/market-regime';
import type { SectorRotationSnapshot } from '@/services/sector-rotation';
import { buildSymbolDecision } from '@/services/symbol-decision-engine';

export interface PortfolioHolding {
  symbol: string;
  name: string;
  quantity: number;
  averagePrice: number;
  horizon: 'intraday' | 'swing' | 'long-term';
  conviction: 'low' | 'medium' | 'high';
}

export interface PortfolioGuidanceItem {
  symbol: string;
  name: string;
  quantity: number;
  averagePrice: number;
  currentPrice: number | null;
  pnlPercent: number | null;
  relativeStrength: number | null;
  supportZone: number | null;
  resistanceZone: number | null;
  stopLevel: number | null;
  breakoutState: 'breakout' | 'breakdown' | 'trend-up' | 'trend-down' | 'range';
  sparkline: number[];
  setup: string;
  confidence: number;
  targetOne: number | null;
  targetTwo: number | null;
  action: 'hold' | 'add-on-strength' | 'trim' | 'reduce-risk' | 'wait';
  rationale: string;
  marketStructure: string;
  nextTrigger: string;
}

const STORAGE_KEY = 'wm-india-portfolio-v1';
export const PORTFOLIO_EVENT = 'wm-india-portfolio-changed';

function safeParse(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function toNumber(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function coerceHolding(value: unknown): PortfolioHolding | null {
  if (!value || typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;
  const symbol = String(obj.symbol || '').trim();
  const name = String(obj.name || '').trim() || symbol;
  const quantity = toNumber(obj.quantity);
  const averagePrice = toNumber(obj.averagePrice);
  const horizon = obj.horizon === 'intraday' || obj.horizon === 'swing' || obj.horizon === 'long-term'
    ? obj.horizon
    : 'swing';
  const conviction = obj.conviction === 'low' || obj.conviction === 'medium' || obj.conviction === 'high'
    ? obj.conviction
    : 'medium';
  if (!symbol || quantity === null || averagePrice === null) return null;
  return { symbol, name, quantity, averagePrice, horizon, conviction };
}

export function getPortfolioHoldings(): PortfolioHolding[] {
  const parsed = safeParse(localStorage.getItem(STORAGE_KEY));
  if (!Array.isArray(parsed)) return [];
  return parsed.map(coerceHolding).filter(Boolean) as PortfolioHolding[];
}

export function setPortfolioHoldings(holdings: PortfolioHolding[]): void {
  const cleaned = holdings
    .map(coerceHolding)
    .filter(Boolean)
    .slice(0, 50) as PortfolioHolding[];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
  window.dispatchEvent(new CustomEvent(PORTFOLIO_EVENT, { detail: { holdings: cleaned } }));
}

export function addPortfolioHolding(holding: PortfolioHolding): void {
  const current = getPortfolioHoldings();
  const coerced = coerceHolding(holding);
  if (!coerced) return;
  const withoutDuplicate = current.filter((h) => h.symbol !== coerced.symbol);
  setPortfolioHoldings([...withoutDuplicate, coerced]);
}

export function removePortfolioHolding(symbol: string): void {
  const current = getPortfolioHoldings();
  setPortfolioHoldings(current.filter((h) => h.symbol !== symbol));
}

export function updatePortfolioHolding(symbol: string, updates: Partial<PortfolioHolding>): void {
  const current = getPortfolioHoldings();
  setPortfolioHoldings(current.map((h) => (h.symbol === symbol ? { ...h, ...updates } : h)));
}

export function getPortfolioSummary(items: PortfolioGuidanceItem[]): {
  totalInvested: number;
  currentValue: number;
  totalPnlRs: number;
  totalPnlPct: number;
  dayPnlRs: number;
  holdCount: number;
  winCount: number;
  lossCount: number;
} {
  let totalInvested = 0;
  let currentValue = 0;
  let holdCount = 0;
  let winCount = 0;
  let lossCount = 0;

  for (const item of items) {
    totalInvested += item.quantity * item.averagePrice;
    if (item.currentPrice !== null) {
      currentValue += item.quantity * item.currentPrice;
    }
    if (item.action === 'hold') holdCount++;
    if (typeof item.pnlPercent === 'number' && item.pnlPercent > 0) winCount++;
    if (typeof item.pnlPercent === 'number' && item.pnlPercent < 0) lossCount++;
  }

  const totalPnlRs = currentValue - totalInvested;
  const totalPnlPct = totalInvested > 0 ? (totalPnlRs / totalInvested) * 100 : 0;

  return { totalInvested, currentValue, totalPnlRs, totalPnlPct, dayPnlRs: 0, holdCount, winCount, lossCount };
}

export function parsePortfolioInput(text: string): PortfolioHolding[] {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [symbol, qty, avg, name, horizon, conviction] = line.split('|').map((part) => part.trim());
      return coerceHolding({
        symbol,
        quantity: qty,
        averagePrice: avg,
        name,
        horizon,
        conviction,
      });
    })
    .filter(Boolean) as PortfolioHolding[];
}

function mapTradeBias(symbol: string, ideas: TradeIdeaSnapshot | null): 'positive' | 'negative' | 'neutral' {
  if (!ideas) return 'neutral';
  const hit = ideas.ideas.find((idea) => idea.symbols.includes(symbol));
  if (!hit) return 'neutral';
  if (hit.action === 'buy-bias') return 'positive';
  if (hit.action === 'reduce-risk') return 'negative';
  return 'neutral';
}

function quoteFor(symbol: string, pulse: IndiaMarketPulseQuote[]): IndiaMarketPulseQuote | null {
  return pulse.find((item) => item.symbol === symbol) || null;
}

function computeRelativeStrength(change: number | null, pulse: IndiaMarketPulseQuote[]): number | null {
  if (typeof change !== 'number') return null;
  const nifty = quoteFor('^NSEI', pulse);
  if (!nifty || typeof nifty.change !== 'number') return null;
  return Number((change - nifty.change).toFixed(2));
}

function levelOffsetPct(change: number | null): number {
  const absChange = Math.abs(change ?? 0);
  return Math.max(0.015, Math.min(0.045, 0.015 + absChange / 100));
}

function computeSupport(currentPrice: number | null, change: number | null): number | null {
  if (typeof currentPrice !== 'number') return null;
  return Number((currentPrice * (1 - levelOffsetPct(change))).toFixed(2));
}

function computeResistance(currentPrice: number | null, change: number | null): number | null {
  if (typeof currentPrice !== 'number') return null;
  return Number((currentPrice * (1 + levelOffsetPct(change))).toFixed(2));
}

function marketStructureText(change: number | null, relativeStrength: number | null, pulse: IndiaMarketPulseQuote[]): string {
  const vix = quoteFor('^INDIAVIX', pulse);
  const vixText = vix && typeof vix.change === 'number'
    ? `India VIX ${vix.change >= 0 ? '+' : ''}${vix.change.toFixed(2)}%`
    : 'India VIX mixed';
  const strengthText = typeof relativeStrength === 'number'
    ? `relative strength vs Nifty ${relativeStrength >= 0 ? '+' : ''}${relativeStrength.toFixed(2)}%`
    : 'relative strength unclear';
  const moveText = typeof change === 'number'
    ? `price is ${change >= 0 ? 'up' : 'down'} ${Math.abs(change).toFixed(2)}%`
    : 'price confirmation is limited';
  return `${moveText}; ${strengthText}; ${vixText}.`;
}

export function buildPortfolioGuidance(
  holdings: PortfolioHolding[],
  pulse: IndiaMarketPulseQuote[],
  ideas: TradeIdeaSnapshot | null,
  structures: Map<string, ChartStructure> = new Map(),
  regime: MarketRegimeSnapshot | null = null,
  sectors: SectorRotationSnapshot | null = null,
): PortfolioGuidanceItem[] {
  return holdings.map((holding) => {
    const quote = quoteFor(holding.symbol, pulse);
    const structure = structures.get(holding.symbol);
    const currentPrice = quote?.price ?? null;
    const change = quote?.change ?? null;
    const pnlPercent = currentPrice && holding.averagePrice > 0
      ? ((currentPrice - holding.averagePrice) / holding.averagePrice) * 100
      : null;
    const relativeStrength = computeRelativeStrength(change, pulse);
    const supportZone = structure?.support ?? computeSupport(currentPrice, change);
    const resistanceZone = structure?.resistance ?? computeResistance(currentPrice, change);
    const stopLevel = structure?.stopLevel ?? supportZone;
    const breakoutState = structure?.breakoutState ?? 'range';
    const bias = mapTradeBias(holding.symbol, ideas);
    const defensiveRegime = regime?.state === 'trend-down' || regime?.state === 'high-volatility';
    const decision = buildSymbolDecision({
      symbol: holding.symbol,
      quote,
      structure,
      regime,
      ideas,
      sectorRotation: sectors,
    }, pulse);

    let action: PortfolioGuidanceItem['action'] = 'hold';
    let rationale = 'No high-conviction adverse signal yet. Stay patient and track market structure.';
    let marketStructure = `${marketStructureText(change, relativeStrength, pulse)} Chart structure: ${breakoutState}. Preferred setup: ${decision.setupLabel}.${regime ? ` Session regime: ${regime.state}.` : ''}`;
    let nextTrigger = 'Review again on fresh sector momentum or a decisive price break.';

    if (bias === 'negative' || breakoutState === 'breakdown' || defensiveRegime || (typeof pnlPercent === 'number' && pnlPercent <= -3) || (typeof relativeStrength === 'number' && relativeStrength <= -1.5)) {
      action = 'reduce-risk';
      rationale = decision.whyNot;
      nextTrigger = decision.invalidation;
    } else if ((bias === 'positive' || breakoutState === 'breakout' || breakoutState === 'trend-up') && !defensiveRegime && ((typeof pnlPercent === 'number' && pnlPercent > 1) || (typeof relativeStrength === 'number' && relativeStrength >= 1.5))) {
      action = 'add-on-strength';
      rationale = decision.whyNow;
      nextTrigger = decision.entryLow != null
        ? `Add only if the stock keeps defending the entry zone near Rs ${decision.entryLow.toFixed(2)}.`
        : 'Add only if price structure confirms the continuation plan.';
    } else if (typeof pnlPercent === 'number' && pnlPercent >= 8) {
      action = 'trim';
      rationale = 'The position already has meaningful profit cushion. Partial booking can reduce regret and volatility.';
      nextTrigger = decision.targetOne != null ? `Trim into strength as price approaches Rs ${decision.targetOne.toFixed(2)}.` : 'Trim into extension instead of waiting for a full reversal.';
    } else if (typeof pnlPercent === 'number' && Math.abs(pnlPercent) < 1) {
      action = 'wait';
      rationale = decision.whyNot;
      nextTrigger = decision.entryLow != null ? `Wait for a cleaner move through Rs ${decision.entryLow.toFixed(2)}.` : 'Wait for either a clean breakout, breakdown, or sector catalyst.';
    }

    return {
      symbol: holding.symbol,
      name: holding.name,
      quantity: holding.quantity,
      averagePrice: holding.averagePrice,
      currentPrice,
      pnlPercent,
      relativeStrength,
      supportZone,
      resistanceZone,
      stopLevel,
      breakoutState,
      sparkline: structure?.sparkline ?? [],
      setup: decision.setupLabel,
      confidence: decision.confidence,
      targetOne: decision.targetOne,
      targetTwo: decision.targetTwo,
      action,
      rationale,
      marketStructure,
      nextTrigger,
    };
  });
}
