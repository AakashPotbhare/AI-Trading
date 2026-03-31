import type { IndiaMarketPulseQuote } from '@/services/india-market-pulse';
import type { ChartStructure } from '@/services/chart-structures';
import type { TradeIdeaSnapshot } from '@/services/trade-ideas';
import type { IndiaMarketCalendarSnapshot } from '@/services/india-market-calendar';

export type MarketRegimeState =
  | 'trend-up'
  | 'trend-down'
  | 'range'
  | 'rotation'
  | 'high-volatility';

export interface MarketRegimeSnapshot {
  generatedAt: string;
  state: MarketRegimeState;
  posture: 'offensive' | 'balanced' | 'defensive';
  confidence: number;
  breadthPercent: number | null;
  leaders: string[];
  laggards: string[];
  marketStatusLabel: string;
  eventContext: string;
  summary: string;
  playbook: string;
  riskFlag: string;
}

function quoteFor(symbol: string, pulse: IndiaMarketPulseQuote[]): IndiaMarketPulseQuote | null {
  return pulse.find((item) => item.symbol === symbol) || null;
}

function formatSigned(value: number | null): string {
  if (typeof value !== 'number') return 'N/A';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

export function buildMarketRegimeSnapshot(
  pulse: IndiaMarketPulseQuote[],
  structures: Map<string, ChartStructure> = new Map(),
  ideas: TradeIdeaSnapshot | null = null,
  calendar: IndiaMarketCalendarSnapshot | null = null,
): MarketRegimeSnapshot {
  const nifty = quoteFor('^NSEI', pulse)?.change ?? null;
  const bankNifty = quoteFor('^NSEBANK', pulse)?.change ?? null;
  const vix = quoteFor('^INDIAVIX', pulse)?.change ?? null;

  const stockQuotes = pulse.filter((item) => item.symbol.endsWith('.NS') && typeof item.change === 'number');
  const advancing = stockQuotes.filter((item) => (item.change ?? 0) > 0).length;
  const breadthPercent = stockQuotes.length > 0
    ? Math.round((advancing / stockQuotes.length) * 100)
    : null;

  const structuresList = [...structures.values()];
  const trendUpCount = structuresList.filter((item) => item.breakoutState === 'breakout' || item.breakoutState === 'trend-up').length;
  const trendDownCount = structuresList.filter((item) => item.breakoutState === 'breakdown' || item.breakoutState === 'trend-down').length;
  const buyIdeas = ideas?.ideas.filter((idea) => idea.action === 'buy-bias').length ?? 0;
  const reduceIdeas = ideas?.ideas.filter((idea) => idea.action === 'reduce-risk').length ?? 0;

  const leaders = stockQuotes
    .slice()
    .sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity))
    .slice(0, 3)
    .map((item) => item.display || item.symbol);
  const laggards = stockQuotes
    .slice()
    .sort((a, b) => (a.change ?? Infinity) - (b.change ?? Infinity))
    .slice(0, 3)
    .map((item) => item.display || item.symbol);

  let state: MarketRegimeState = 'range';
  let posture: MarketRegimeSnapshot['posture'] = 'balanced';
  let confidence = 0.56;

  if ((typeof vix === 'number' && vix >= 8) || trendDownCount >= Math.max(3, trendUpCount + 2)) {
    state = 'high-volatility';
    posture = 'defensive';
    confidence = 0.74;
  } else if ((typeof nifty === 'number' && nifty >= 0.75) && (typeof bankNifty === 'number' && bankNifty >= 0.75) && (breadthPercent ?? 0) >= 60 && trendUpCount >= trendDownCount) {
    state = 'trend-up';
    posture = 'offensive';
    confidence = 0.79;
  } else if ((typeof nifty === 'number' && nifty <= -0.75) && (typeof bankNifty === 'number' && bankNifty <= -0.75) && (breadthPercent ?? 100) <= 40 && trendDownCount >= trendUpCount) {
    state = 'trend-down';
    posture = 'defensive';
    confidence = 0.79;
  } else if ((breadthPercent ?? 50) >= 55 && (breadthPercent ?? 50) <= 65 && Math.abs(nifty ?? 0) < 0.6) {
    state = 'rotation';
    posture = 'balanced';
    confidence = 0.63;
  }

  const baseSummary = state === 'trend-up'
    ? `Bullish trend day bias: Nifty ${formatSigned(nifty)}, Bank Nifty ${formatSigned(bankNifty)}, breadth ${breadthPercent ?? 'N/A'}%.`
    : state === 'trend-down'
      ? `Risk-off tape: Nifty ${formatSigned(nifty)}, Bank Nifty ${formatSigned(bankNifty)}, breadth ${breadthPercent ?? 'N/A'}%.`
      : state === 'high-volatility'
        ? `High-volatility regime: India VIX ${formatSigned(vix)} with uneven structure across leaders.`
        : state === 'rotation'
          ? 'Rotational tape: index direction is muted, but stock-specific leadership is active.'
          : 'Range-bound session so far: wait for confirmation before treating moves as durable.';
  const summary = calendar
    ? `${baseSummary} ${calendar.marketStatusLabel} in IST.`
    : baseSummary;

  const playbookBase = state === 'trend-up'
    ? 'Favor strongest sectors and continuation setups. Buy only when support holds after pullbacks.'
    : state === 'trend-down'
      ? 'Reduce weak holdings, keep size smaller, and avoid averaging down into fading names.'
      : state === 'high-volatility'
        ? 'Trade less, demand cleaner confirmation, and treat fast reversals as traps until volatility settles.'
        : state === 'rotation'
          ? 'Focus on relative-strength names and sector leaders instead of broad index assumptions.'
          : 'Stay selective, take quicker profits, and wait for breakout confirmation before adding exposure.';
  const playbook = calendar?.marketStatus === 'holiday' || calendar?.marketStatus === 'closed'
    ? `${playbookBase} Use the closure window to prepare tomorrow's watchlist instead of overreacting to offshore noise.`
    : playbookBase;

  const riskFlagBase = reduceIdeas > buyIdeas
    ? 'Headline flow is warning of more risk than upside right now.'
    : state === 'high-volatility'
      ? 'Volatility is elevated, so false breakouts are more likely than usual.'
      : 'Risk is manageable only while leadership and support zones continue to hold.';
  const riskFlag = calendar?.eventHeadline
    ? `${riskFlagBase} ${calendar.eventHeadline}`
    : riskFlagBase;

  return {
    generatedAt: new Date().toISOString(),
    state,
    posture,
    confidence,
    breadthPercent,
    leaders,
    laggards,
    marketStatusLabel: calendar?.marketStatusLabel || 'India Market',
    eventContext: calendar?.eventHeadline || 'No India-specific calendar catalyst is overriding the current tape.',
    summary,
    playbook,
    riskFlag,
  };
}
