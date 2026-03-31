import type { SessionRecapSnapshot } from '@/services/session-recap';
import type { MarketRegimeSnapshot } from '@/services/market-regime';
import type { TradeAlertSnapshot } from '@/services/trade-alerts';
import type { SectorRotationSnapshot } from '@/services/sector-rotation';
import type { TradeJournalSnapshot } from '@/services/trade-journal';
import type { IntradayOpportunitySnapshot } from '@/services/intraday-opportunities';
import type { IndiaMarketCalendarSnapshot } from '@/services/india-market-calendar';
import type { TradeIdeaSnapshot } from '@/services/trade-ideas';
import type { IndiaMarketPulseQuote } from '@/services/india-market-pulse';

export interface FinanceMorningCockpitFocusName {
  symbol: string;
  name: string;
  setup: string;
  reason: string;
  action: string;
}

export interface FinanceMorningCockpitNewsItem {
  headline: string;
  link: string;
  sector: string;
  symbols: string[];
  action: string;
  whyItMatters: string;
  setup: string;
  trigger: string;
  risk: string;
  evidence: string;
}

export interface FinanceMorningCockpitSnapshot {
  generatedAt: string;
  title: string;
  summary: string;
  macroContext: string;
  stance: 'offensive' | 'balanced' | 'defensive';
  openingBias: string;
  waitFor: string;
  invalidation: string;
  quickStats: Array<{
    label: string;
    value: string;
  }>;
  focusSectors: string[];
  focusNames: FinanceMorningCockpitFocusName[];
  newsImpact: FinanceMorningCockpitNewsItem[];
  riskChecks: string[];
}

function formatPulseChange(q: IndiaMarketPulseQuote): string {
  if (q.change == null) return q.display;
  const sign = q.change >= 0 ? '+' : '';
  return `${q.display} ${sign}${q.change.toFixed(2)}%`;
}

export function buildFinanceMorningCockpitSnapshot(
  recap: SessionRecapSnapshot | null,
  regime: MarketRegimeSnapshot | null,
  alerts: TradeAlertSnapshot | null,
  sectors: SectorRotationSnapshot | null,
  journal: TradeJournalSnapshot | null,
  scanner: IntradayOpportunitySnapshot | null,
  calendar: IndiaMarketCalendarSnapshot | null = null,
  tradeIdeas: TradeIdeaSnapshot | null = null,
  pulse: IndiaMarketPulseQuote[] = [],
): FinanceMorningCockpitSnapshot {
  // --- Macro context from pulse ---
  const findQ = (sym: string) => pulse.find((q) => q.symbol === sym);
  const brent = findQ('BZ=F');
  const nq = findQ('NQ=F');
  const gold = findQ('GC=F');
  const usdinr = findQ('USDINR=X');
  const nifty = findQ('^NSEI');
  const macroParts: string[] = [];
  if (brent) macroParts.push(`Brent ${formatPulseChange(brent)}`);
  if (nq) macroParts.push(`NQ ${formatPulseChange(nq)}`);
  if (gold) macroParts.push(`Gold ${formatPulseChange(gold)}`);
  if (usdinr) macroParts.push(`USD/INR ${formatPulseChange(usdinr)}`);
  if (nifty) macroParts.push(`Nifty ${formatPulseChange(nifty)}`);
  const macroContext = macroParts.length > 0 ? macroParts.join(' · ') : 'Global macro data loading…';

  // --- News-driven trade ideas ---
  const topIdeas = (tradeIdeas?.ideas ?? []).slice(0, 4);
  const newsImpact: FinanceMorningCockpitNewsItem[] = topIdeas.map((idea) => ({
    headline: idea.headline,
    link: idea.link,
    sector: idea.sector,
    symbols: idea.symbols,
    action: idea.action,
    whyItMatters: idea.whyItMatters,
    setup: idea.setup,
    trigger: idea.trigger,
    risk: idea.risk,
    evidence: idea.evidence,
  }));

  const topSector = sectors?.items[0];
  const secondarySector = sectors?.items[1];
  const highPriorityAlerts = alerts?.alerts.filter((item) => item.severity === 'high').length ?? 0;
  const offensiveAlerts = alerts?.alerts.filter((item) => item.category === 'breakout' || item.category === 'reclaim').length ?? 0;
  const defensiveAlerts = alerts?.alerts.filter((item) => item.category === 'risk-off' || item.category === 'regime').length ?? 0;
  const topScannerItems = (scanner?.items ?? [])
    .filter((item) => item.setup === 'momentum' || item.setup === 'breakout-watch')
    .slice(0, 3);
  const topTimeBucket = journal?.timeBucketBreakdown
    ?.slice()
    .sort((a, b) => (b.winRate ?? -1) - (a.winRate ?? -1))[0];
  const weakestRegime = journal?.regimeBreakdown
    ?.filter((item) => item.regime !== 'unknown' && item.trades > 0)
    .slice()
    .sort((a, b) => (a.winRate ?? 101) - (b.winRate ?? 101))[0];

  const stance: FinanceMorningCockpitSnapshot['stance'] = regime?.state === 'trend-up'
    ? 'offensive'
    : regime?.state === 'trend-down' || regime?.state === 'high-volatility'
      ? 'defensive'
      : 'balanced';

  const topIdea = topIdeas[0];
  const summary = [
    regime?.summary || 'Morning context is still forming.',
    macroContext !== 'Global macro data loading…' ? macroContext + '.' : '',
    topIdea ? `Key catalyst: ${topIdea.headline} — ${topIdea.whyItMatters}` : '',
    topSector ? `${topSector.sector} is the first sector to test for leadership.` : 'Sector leadership is still unsettled.',
    topScannerItems[0]
      ? `${topScannerItems[0].name} is the lead focus name into the open.`
      : '',
  ].filter(Boolean).join(' ');

  const ideaBiasLine = topIdea && topIdea.action !== 'wait'
    ? `News edge: ${topIdea.sector} (${topIdea.symbols.slice(0, 2).join(', ')}) — ${topIdea.action === 'buy-bias' ? 'favor longs' : topIdea.action === 'reduce-risk' ? 'reduce exposure' : 'monitor closely'}. ${topIdea.whyItMatters}`
    : '';
  const openingBias = recap?.morningGamePlan.openingBias
    || [ideaBiasLine, regime?.state === 'trend-up'
      ? `Bias stays constructive only if ${topSector ? `${topSector.sector} leads` : 'leaders hold up'} and the opening move survives the first rotation.`
      : regime?.state === 'trend-down' || regime?.state === 'high-volatility'
        ? 'Bias stays defensive. Avoid forcing longs unless breadth and alerts materially improve after the open.'
        : 'Bias stays neutral until the first 15-30 minutes reveal real leadership.'].filter(Boolean).join(' ');

  const waitFor = recap?.morningGamePlan.waitFor[0]
    || topScannerItems[0]?.actionPlan
    || (topSector
      ? `Wait for ${topSector.sector} leaders to hold VWAP or reclaim the opening range with structure.`
      : 'Wait for breadth and sector leadership to confirm before taking the first trade.');

  const invalidation = recap?.morningGamePlan.invalidation[0]
    || (stance === 'offensive'
      ? 'Abandon the long-biased plan if breadth fades, defensive alerts expand, or leaders lose VWAP/opening support.'
      : stance === 'defensive'
        ? 'Abandon the defensive plan only if breadth broadens, offensive alerts reappear, and leaders reclaim levels cleanly.'
        : 'Abandon the initial neutral plan if the tape turns noisy and leadership rotates too fast to trust.');

  const quickStats = [
    {
      label: 'India Clock',
      value: calendar?.marketStatusLabel || 'IST',
    },
    {
      label: 'Regime',
      value: regime ? `${regime.state} · ${Math.round(regime.confidence * 100)}%` : 'Unavailable',
    },
    {
      label: 'Alert Mix',
      value: alerts?.alerts.length ? `${offensiveAlerts} opp / ${defensiveAlerts} risk` : 'Quiet',
    },
    {
      label: 'Best Window',
      value: topTimeBucket ? topTimeBucket.bucket : 'Build data',
    },
    {
      label: 'Journal',
      value: journal?.winRate != null ? `${journal.winRate}% win` : journal?.total ? `${journal.total} trades` : 'No logs',
    },
  ];

  const focusSectors = [topSector?.sector, secondarySector?.sector].filter((item): item is string => Boolean(item));
  if (focusSectors.length === 0 && recap?.snapshotFields[2]?.value && recap.snapshotFields[2].value !== 'Unclear') {
    focusSectors.push(recap.snapshotFields[2].value);
  }

  const focusNames: FinanceMorningCockpitFocusName[] = topScannerItems.map((item) => ({
    symbol: item.symbol,
    name: item.name,
    setup: item.setup,
    reason: item.rationale,
    action: item.actionPlan,
  }));
  // Supplement with news-driven names if scanner is empty
  if (focusNames.length === 0 && topIdeas.length > 0) {
    for (const idea of topIdeas.slice(0, 3)) {
      if (idea.leadingSymbol) {
        focusNames.push({
          symbol: idea.leadingSymbol,
          name: idea.leadingSymbol,
          setup: idea.action,
          reason: idea.whyItMatters,
          action: idea.trigger,
        });
      }
    }
  }

  const riskChecks = [
    highPriorityAlerts > 0
      ? `${highPriorityAlerts} high-priority alert${highPriorityAlerts === 1 ? '' : 's'} can override a weak opening bias.`
      : 'No high-priority alert is forcing action at the bell.',
    weakestRegime && weakestRegime.trades >= 2
      ? `Your weakest journal context is ${weakestRegime.regime}; reduce size if the tape starts to resemble it.`
      : 'Keep first-trade size honest until the tape proves itself.',
    journal?.openCount
      ? `${journal.openCount} open trade${journal.openCount === 1 ? '' : 's'} still consume risk budget before fresh entries.`
      : 'No leftover open-risk warning from the journal.',
    calendar?.events[0]
      ? `${calendar.events[0].title} is the domestic context to keep on the first screen.`
      : 'No major India-specific calendar event is overriding the session yet.',
  ];

  return {
    generatedAt: new Date().toISOString(),
    title: 'Morning Cockpit',
    summary,
    macroContext,
    stance,
    openingBias,
    waitFor,
    invalidation,
    quickStats,
    focusSectors,
    focusNames,
    newsImpact,
    riskChecks,
  };
}
