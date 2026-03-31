import type { MarketRegimeSnapshot } from '@/services/market-regime';
import type { TradeAlertSnapshot } from '@/services/trade-alerts';
import type { SectorRotationSnapshot } from '@/services/sector-rotation';
import type { TradeJournalSnapshot } from '@/services/trade-journal';
import type { IntradayOpportunitySnapshot } from '@/services/intraday-opportunities';
import type { IndiaMarketCalendarSnapshot } from '@/services/india-market-calendar';

export interface SessionRecapSnapshot {
  generatedAt: string;
  title: string;
  summary: string;
  whatWorked: string;
  caution: string;
  tomorrowFocus: string;
  coachingView: {
    headline: string;
    trust: string[];
    avoid: string[];
    evidence: string[];
  };
  morningGamePlan: {
    openingBias: string;
    waitFor: string[];
    firstFocus: string[];
    invalidation: string[];
  };
  bullets: string[];
  snapshotFields: Array<{
    label: string;
    value: string;
  }>;
  nextSessionChecklist: string[];
  watchlistPlan: string[];
}

export function buildSessionRecapSnapshot(
  regime: MarketRegimeSnapshot | null,
  alerts: TradeAlertSnapshot | null,
  sectors: SectorRotationSnapshot | null,
  journal: TradeJournalSnapshot | null,
  scanner: IntradayOpportunitySnapshot | null,
  calendar: IndiaMarketCalendarSnapshot | null = null,
): SessionRecapSnapshot {
  const topSector = sectors?.items?.[0];
  const topSetup = journal?.setupBreakdown?.[0];
  const topTimeBucket = journal?.timeBucketBreakdown?.slice().sort((a, b) => (b.hitRate ?? -1) - (a.hitRate ?? -1))[0];
  const weakestRegime = journal?.regimeBreakdown
    ?.filter((item) => item.regime !== 'unknown' && item.trades > 0)
    .slice()
    .sort((a, b) => (a.hitRate ?? 101) - (b.hitRate ?? 101))[0];
  const openTrades = journal?.openCount ?? 0;
  const hotScannerItems = scanner?.items.filter((item) => item.setup === 'momentum' || item.setup === 'breakout-watch') ?? [];
  const hotSetups = hotScannerItems.length;
  const highSeverityAlerts = alerts?.alerts.filter((item) => item.severity === 'high').length ?? 0;
  const breakoutAlerts = alerts?.alerts.filter((item) => item.category === 'breakout' || item.category === 'reclaim').length ?? 0;
  const riskOffAlerts = alerts?.alerts.filter((item) => item.category === 'risk-off' || item.category === 'regime').length ?? 0;
  const laggingSectors = sectors?.items.filter((item) => item.stance === 'lagging') ?? [];
  const longSide = journal?.sideBreakdown.find((item) => item.side === 'long') ?? null;
  const shortSide = journal?.sideBreakdown.find((item) => item.side === 'short') ?? null;
  const longWins = longSide?.wins ?? 0;
  const shortWins = shortSide?.wins ?? 0;
  const topScannerItem = hotScannerItems[0];
  const secondaryScannerItem = hotScannerItems[1];
  const firstFocusItems = [topScannerItem?.name, secondaryScannerItem?.name].filter((item): item is string => Boolean(item));
  const journalCoaching = journal?.coachingView || {
    headline: journal?.total
      ? 'The journal still needs more clean samples before it can tell you what to trust.'
      : 'Start logging trades before the journal can identify a real edge.',
    trust: journal?.total
      ? ['Keep your size modest until one setup and one context prove themselves.']
      : ['Log more trades to unlock the coaching view.'],
    avoid: journal?.total
      ? ['Avoid treating every setup the same until the journal separates winners from noise.']
      : ['No avoid-list yet; there is not enough data.'],
    evidence: journal?.total
      ? ['The recap will promote setups and conditions once expectancy turns positive.']
      : ['No journal evidence yet.'],
  };

  const summary = regime
    ? [
      `${regime.summary} Posture stayed ${regime.posture}.`,
      topSector ? `${topSector.sector} led the tape${topSector.relativeStrength != null ? ` at ${topSector.relativeStrength >= 0 ? '+' : ''}${topSector.relativeStrength.toFixed(2)}% RS vs Nifty` : ''}.` : 'Sector leadership was mixed.',
      calendar ? `${calendar.marketStatusLabel} context stayed relevant. ${calendar.eventHeadline}` : '',
      alerts?.alerts.length
        ? `${highSeverityAlerts > 0 ? `${highSeverityAlerts} high-priority` : `${alerts.alerts.length}`} alert${(highSeverityAlerts > 0 ? highSeverityAlerts : alerts.alerts.length) === 1 ? '' : 's'} demanded attention${breakoutAlerts > riskOffAlerts ? ', with opportunity flow still alive.' : riskOffAlerts > 0 ? ', with more defense than offense.' : '.'}`
        : 'Alert flow stayed quiet enough to wait for confirmation instead of chasing.'
    ].filter(Boolean).join(' ')
    : 'Session recap is waiting for regime and alert context.';

  const whatWorked = topSetup
    ? topSetup.expectancy != null && topSetup.expectancy >= 0
      ? `${topSetup.setup} remains your clearest repeatable pattern${topSetup.expectancy != null ? ` with ${topSetup.expectancy >= 0 ? '+' : ''}${topSetup.expectancy}% expectancy` : ''}${topSetup.hitRate != null ? ` and ${topSetup.hitRate}% hit rate` : ''}${topTimeBucket ? `, and your journal is strongest during ${topTimeBucket.bucket}` : ''}${topSector ? `. Leadership in ${topSector.sector} matched that playbook better than the rest of the market` : '.'}.`
      : `${topSetup.setup} is still the best-scoring setup, but it has not earned full trust yet${topSetup.expectancy != null ? ` (${topSetup.expectancy >= 0 ? '+' : ''}${topSetup.expectancy}% expectancy)` : ''}${topTimeBucket ? `, and ${topTimeBucket.bucket} is the strongest timing pocket` : ''}.`
    : topSector
      ? `${topSector.sector} showed the cleanest relative strength today, so the best trades likely came from following leadership instead of trading every index move.`
      : 'Not enough logged data yet to confirm a repeatable edge. Use the scanner and journal together until a setup starts separating itself.';

  const caution = calendar?.marketStatus === 'holiday'
    ? `India market is shut for ${calendar.holidayLabel || 'an exchange holiday'}. Shift from execution mode to prep mode and tighten the next-session watchlist.`
    : weakestRegime && weakestRegime.trades >= 2
    ? `Your weakest journal context is ${weakestRegime.regime}${weakestRegime.hitRate != null ? ` at ${weakestRegime.hitRate}% hit rate` : ''}. Size down or demand cleaner confirmation whenever tomorrow starts to look similar.`
    : regime?.state === 'high-volatility' || regime?.state === 'trend-down'
    ? 'Defensive conditions dominated. Forcing long continuation trades in a weak India tape would likely turn into churn or stop-outs.'
    : openTrades > 0
      ? `${openTrades} open trade${openTrades === 1 ? '' : 's'} still need review before adding fresh risk. Clean up open risk first so tomorrow starts with a clear risk budget.`
      : riskOffAlerts > breakoutAlerts && riskOffAlerts > 0
        ? 'Risk-off alerts outnumbered constructive alerts. Avoid treating every bounce as a trend day unless breadth and VWAP behavior improve early.'
        : 'No major structural warning stood out beyond normal trade selection discipline.';

  const tomorrowFocus = topSector
    ? `At the open, verify whether ${topSector.sector} still leads, whether breadth supports the move, and whether priority names hold VWAP or the opening range before you commit size.${topScannerItem ? ` If ${topScannerItem.name} still fits the tape, follow its action plan instead of freelancing new ideas.` : ''}`
    : `At the open, re-rank the strongest watchlist names against VWAP, opening range, and market breadth before taking the first trade.${topScannerItem ? ` ${topScannerItem.name} is the cleanest current reference name.` : ''}${calendar ? ` Keep ${calendar.events[0]?.title || 'India macro context'} on the first screen.` : ''}`;

  const openingBias = regime
    ? regime.state === 'trend-up'
      ? `Lean long only if the open confirms trend continuation. ${topSector ? `${topSector.sector} should keep leadership` : 'Leaders should stay firm'} and alerts should not flip defensive quickly.`
      : regime.state === 'trend-down'
        ? 'Open with a defensive bias. Avoid aggressive longs unless leadership and breadth improve materially after the first rotation.'
        : regime.state === 'high-volatility'
          ? 'Open smaller and slower. Treat the first move as suspect until volatility settles and price holds structure.'
          : regime.state === 'rotation'
            ? `Open stock-specific, not index-first. Prioritize ${topSector ? `${topSector.sector} and the best relative-strength names` : 'relative-strength pockets'} over broad index assumptions.`
            : 'Open neutral. Let the first 15-30 minutes reveal whether the day becomes a breakout session or another range.'
    : 'Open light. Build bias only after breadth, VWAP behavior, and sector leadership become clear.';

  const waitFor = [
    regime?.breadthPercent != null
      ? `Breadth should confirm the move instead of fading below the prior ${regime.breadthPercent}% backdrop.`
      : 'Breadth should confirm the move before you treat the open as durable.',
    topSector
      ? `Wait for ${topSector.sector} leaders to hold VWAP or reclaim the opening range with strength.`
      : 'Wait for a real sector leader to separate from the pack before committing size.',
    topScannerItem
      ? `Wait for ${topScannerItem.name} to follow through on its setup rather than triggering a weak first-candle chase.`
      : 'Wait for the strongest scanner name to hold structure after the first rotation.',
  ];

  const firstFocus = [
    topSector
      ? `${topSector.sector} is the first sector to track for leadership and follow-through.`
      : 'Start with sector leadership rather than broad market guessing.',
    ...firstFocusItems.map((name) => `${name} stays on the first-focus list if it remains above VWAP and respects opening structure.`),
  ];

  if (firstFocus.length === 1 && firstFocusItems.length === 0) {
    firstFocus.push(
      'Use the scanner after the first 15-30 minutes to promote only names with clean relative strength and confirmed structure.'
    );
  }

  const invalidation = [
    regime?.state === 'trend-up'
      ? 'Bin the bullish plan if breadth weakens, risk-off alerts expand, or leaders lose VWAP/opening support quickly.'
      : regime?.state === 'trend-down' || regime?.state === 'high-volatility'
        ? 'Bin the defensive plan only if breadth broadens, offensive alerts retake control, and leaders reclaim key levels cleanly.'
        : 'Bin the initial bias if the open fails to hold structure and sector leadership rotates too quickly to trust.',
    weakestRegime && weakestRegime.trades >= 2
      ? `If the tape starts resembling your weak ${weakestRegime.regime} journal context, cut size and require A-grade confirmation only.`
      : 'If your first setup needs too much explanation, skip it and wait for a cleaner one.',
    openTrades > 0
      ? `Do not add fresh risk if existing open trades force you past your planned risk budget.`
      : 'If the first move becomes noisy around VWAP, wait instead of manufacturing a trade.',
  ];

  const bullets = [
    regime
      ? `Trade the tape you had, not the tape you wanted: ${regime.state} regime, ${Math.round(regime.confidence * 100)}% confidence, ${regime.posture} posture.`
      : 'Regime still unavailable, so keep position size conservative until market context firms up.',
    topSector
      ? `${topSector.sector} was the best leadership reference${topSector.relativeStrength != null ? ` at ${topSector.relativeStrength >= 0 ? '+' : ''}${topSector.relativeStrength.toFixed(2)}% versus Nifty` : ''}; ${laggingSectors[0] ? `${laggingSectors[0].sector} stayed on the avoid list.` : 'use lagging sectors only if they repair structure.'}`
      : 'Sector leadership was not clean enough to anchor larger bets.',
    hotSetups > 0
      ? `Scanner produced ${hotSetups} actionable setup${hotSetups === 1 ? '' : 's'}; prefer names already above VWAP or clearing resistance instead of forcing second-tier charts.`
      : 'Scanner did not produce enough clean setups, so patience was the edge.',
    journal?.winRate != null
      ? `Closed-trade win rate sits at ${journal.winRate}% across ${journal.total} logged trade${journal.total === 1 ? '' : 's'}${topTimeBucket ? `, with the best timing edge during ${topTimeBucket.bucket}` : ''}.`
      : journal?.total
        ? `Journal has ${journal.total} entries but not enough closed trades to score cleanly yet.`
        : 'Journal is still thin; log more trades to separate a real edge from good luck.',
    longSide || shortSide
      ? `Execution leaned ${longWins >= shortWins ? 'better on longs' : 'better on shorts'}${longSide?.trades ? ` (${longSide.trades} long` : ''}${shortSide?.trades ? `${longSide?.trades ? ', ' : ' ('}${shortSide.trades} short` : longSide?.trades ? '' : ''}${longSide?.trades || shortSide?.trades ? ' trades logged)' : ''}.`
      : 'Side bias is still unclear from the journal.',
  ];

  const snapshotFields = [
    {
      label: 'Regime',
      value: regime ? `${regime.state} · ${regime.posture}` : 'Unavailable',
    },
    {
      label: 'Alert Bias',
      value: alerts?.alerts.length
        ? `${breakoutAlerts} offensive / ${riskOffAlerts} defensive`
        : 'Quiet',
    },
    {
      label: 'Sector Lead',
      value: topSector ? topSector.sector : 'Unclear',
    },
    {
      label: 'India Context',
      value: calendar?.events[0]?.title || calendar?.marketStatusLabel || 'Standard session',
    },
    {
      label: 'Journal',
      value: journal?.expectancy != null
        ? `${journal.expectancy >= 0 ? '+' : ''}${journal.expectancy}% exp${journal.winRate != null ? ` · ${journal.winRate}% hit` : ''}`
        : journal?.total
          ? `${journal.total} trades logged`
          : 'No data',
    },
  ];

  const nextSessionChecklist = [
    calendar?.marketStatus === 'holiday'
      ? `Next live session resumes after ${calendar.holidayLabel || 'the holiday'}; refresh levels and watchlists before the open.`
      : regime?.breadthPercent != null
      ? `Check opening breadth versus today's ${regime.breadthPercent}% reading before assuming follow-through.`
      : 'Check opening breadth before assuming the first move is real.',
    calendar?.events[0]
      ? `Keep ${calendar.events[0].title} in the game plan so domestic catalysts do not get drowned out by global headlines.`
      : 'Keep RBI, domestic macro, and institutional flows on the checklist before the first trade.',
    topSector
      ? `Verify whether ${topSector.sector} still leads after the first rotation and whether leaders stay above VWAP.`
      : 'Confirm which sector actually leads after the first 15-30 minutes before sizing up.',
    openTrades > 0
      ? `Review ${openTrades} open trade${openTrades === 1 ? '' : 's'} and define exit levels before placing any new order.`
      : 'Set the first-risk budget before the open so early trades do not snowball.',
    weakestRegime && weakestRegime.trades >= 2
      ? `If the tape slips back into ${weakestRegime.regime}, cut size and wait for A-grade confirmation.`
      : 'Skip mediocre setups until a leader proves itself with structure and volume.',
  ];

  const watchlistPlan = [topScannerItem, secondaryScannerItem].reduce<string[]>((items, candidate) => {
    if (!candidate) return items;
    items.push(`${candidate.name}: ${candidate.actionPlan}${candidate.risk ? ` ${candidate.risk}` : ''}`);
    return items;
  }, []);

  if (watchlistPlan.length === 0) {
    watchlistPlan.push(
      topSector
        ? `Build tomorrow's list around ${topSector.sector} names that keep relative strength and defend VWAP/opening support.`
        : 'Use tomorrow’s first hour to identify fresh leaders instead of carrying weak names forward by default.'
    );
  }

  return {
    generatedAt: new Date().toISOString(),
    title: 'Session Recap',
    summary,
    whatWorked,
    caution,
    tomorrowFocus,
    coachingView: journalCoaching,
    morningGamePlan: {
      openingBias,
      waitFor,
      firstFocus,
      invalidation,
    },
    bullets,
    snapshotFields,
    nextSessionChecklist,
    watchlistPlan,
  };
}
