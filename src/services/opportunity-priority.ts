import type { TradeAlertSnapshot } from '@/services/trade-alerts';
import type { IntradayOpportunitySnapshot } from '@/services/intraday-opportunities';
import type { WatchlistFocusSnapshot } from '@/services/watchlist-focus';
import type { SectorRotationSnapshot } from '@/services/sector-rotation';
import { getSectorRotationItem, sectorStanceWeight } from '@/services/sector-rotation';
import type { MarketRegimeSnapshot } from '@/services/market-regime';
import type { TradingPreferences } from '@/services/trading-preferences';
import type { QuantScoreMap } from '@/services/quant-signals';

export interface OpportunityPriorityItem {
  symbol: string;
  sector: string | null;
  title: string;
  priority: number;
  confidence: number;
  conviction: 'high' | 'medium' | 'watch';
  reason: string;
  action: string;
  source: 'alert' | 'scanner' | 'watchlist';
}

export interface OpportunityPrioritySnapshot {
  generatedAt: string;
  summary: string;
  items: OpportunityPriorityItem[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function confidenceBucket(value: number): 'high' | 'medium' | 'watch' {
  if (value >= 72) return 'high';
  if (value >= 52) return 'medium';
  return 'watch';
}

function sectorBoost(sectors: SectorRotationSnapshot | null, sector: string | null): number {
  const item = getSectorRotationItem(sectors, sector);
  if (!item) return 0;
  return Number(clamp(sectorStanceWeight(item.stance) + (item.leadershipScore / 5), -1.25, 1.45).toFixed(2));
}

function marketPenalty(regime: MarketRegimeSnapshot | null, preferences: TradingPreferences | null): number {
  const baseDefensivePenalty = regime?.state === 'trend-down' || regime?.state === 'high-volatility' ? 1 : 0;
  if (preferences?.riskMode === 'conservative') return baseDefensivePenalty + 0.7;
  if (preferences?.riskMode === 'aggressive') return Math.max(0, baseDefensivePenalty - 0.4);
  return baseDefensivePenalty;
}

function sectorContextBoost(sectors: SectorRotationSnapshot | null): number {
  const topSector = sectors?.items[0];
  if (!topSector) return 0;
  if (topSector.stance === 'leading') return 0.65;
  if (topSector.stance === 'improving') return 0.2;
  return -0.3;
}

function quantBoost(quantScores: QuantScoreMap | null, symbol: string): number {
  if (!quantScores) return 0;
  const qs = quantScores.get(symbol);
  if (!qs) return 0;
  if (qs.score >= 65) return 0.8;
  if (qs.score <= 35) return -0.5;
  return 0;
}

function mergeIfStronger(
  items: Map<string, OpportunityPriorityItem>,
  next: OpportunityPriorityItem,
): void {
  const existing = items.get(next.symbol);
  if (!existing || next.priority > existing.priority || (next.priority === existing.priority && next.confidence > existing.confidence)) {
    items.set(next.symbol, next);
  }
}

export function buildOpportunityPrioritySnapshot(
  alerts: TradeAlertSnapshot | null,
  scanner: IntradayOpportunitySnapshot | null,
  watchlist: WatchlistFocusSnapshot | null,
  sectors: SectorRotationSnapshot | null,
  regime: MarketRegimeSnapshot | null,
  preferences: TradingPreferences | null = null,
  quantScores: QuantScoreMap | null = null,
): OpportunityPrioritySnapshot {
  const items = new Map<string, OpportunityPriorityItem>();
  const broadSectorBoost = sectorContextBoost(sectors);
  const defensivePenalty = marketPenalty(regime, preferences);
  const watchlistBoost = preferences?.preferWatchlistNames === false ? 0 : 0.9;

  for (const alert of alerts?.alerts || []) {
    const priority = Number(clamp(alert.priority + broadSectorBoost - defensivePenalty, 0, 10).toFixed(2));
    mergeIfStronger(items, {
      symbol: alert.symbol,
      sector: alert.sector,
      title: alert.title,
      priority,
      confidence: alert.confidence,
      conviction: confidenceBucket(Math.max(alert.confidence, priority * 10)),
      reason: alert.message,
      action: alert.category === 'risk-off' || alert.category === 'regime'
        ? 'Protect capital first and wait for better structure.'
        : 'Move this to the top of the active list and watch confirmation closely.',
      source: 'alert',
    });
  }

  for (const item of scanner?.items || []) {
    const sector = item.sector || null;
    const sectorBoostValue = sectorBoost(sectors, sector);
    const riskModeBoost = preferences?.riskMode === 'aggressive' && item.setup === 'momentum'
      ? 0.8
      : preferences?.riskMode === 'conservative' && item.setup === 'risk-off'
        ? -0.8
        : 0;
    const qBoost = quantBoost(quantScores, item.symbol);
    const priority = Number(clamp(item.score + broadSectorBoost + sectorBoostValue + riskModeBoost + qBoost - defensivePenalty, 0, 10).toFixed(2));
    mergeIfStronger(items, {
      symbol: item.symbol,
      sector,
      title: `${item.name} ${item.setup.replace(/-/g, ' ')}`,
      priority,
      confidence: item.confidence,
      conviction: item.setup === 'momentum' && priority >= 3 ? 'high' : priority >= 1.8 ? 'medium' : 'watch',
      reason: item.rationale,
      action: item.actionPlan,
      source: 'scanner',
    });
  }

  for (const item of watchlist?.items || []) {
    const sector = item.sector || null;
    const sectorBoostValue = sectorBoost(sectors, sector);
    const qBoost = quantBoost(quantScores, item.symbol);
    const priority = Number(clamp(((item.relativeStrength ?? 0) + (item.stance === 'focus-long' ? 2.6 : item.stance === 'watch' ? 1.2 : -0.8) + watchlistBoost) + broadSectorBoost + sectorBoostValue + qBoost - defensivePenalty, 0, 10).toFixed(2));
    mergeIfStronger(items, {
      symbol: item.symbol,
      sector,
      title: `${item.name} watchlist focus`,
      priority,
      confidence: item.confidence,
      conviction: item.stance === 'focus-long' ? 'high' : item.stance === 'watch' ? 'medium' : 'watch',
      reason: item.note,
      action: item.stance === 'focus-long'
        ? 'Keep this visible and act only if intraday structure stays supportive.'
        : item.stance === 'watch'
          ? 'Monitor for a cleaner trigger before promoting it.'
          : 'Do not prioritize this until it repairs.',
      source: 'watchlist',
    });
  }

  const ranked = [...items.values()]
    .sort((a, b) => b.priority - a.priority || b.confidence - a.confidence)
    .slice(0, 6);

  const hot = ranked.filter((item) => item.conviction === 'high').length;
  const sectorLeaders = ranked.filter((item) => item.sector != null && sectorBoost(sectors, item.sector) > 0).length;
  return {
    generatedAt: new Date().toISOString(),
    summary: hot > 0
      ? `${hot} high-conviction opportunity${hot === 1 ? '' : 's'} deserve immediate attention${sectorLeaders > 0 ? `, including ${sectorLeaders} sector-aligned name${sectorLeaders === 1 ? '' : 's'}` : ''}.`
      : sectorLeaders > 0
        ? `${sectorLeaders} sector-aligned opportunity${sectorLeaders === 1 ? '' : 's'} are worth keeping near the top of the queue.`
        : 'No standout opportunity is forcing action yet. Stay selective.',
    items: ranked,
  };
}
