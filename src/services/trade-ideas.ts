import type { NewsItem } from '@/types';
import type { IndiaMarketPulseQuote } from '@/services/india-market-pulse';
import { INDIA_DEFAULT_WATCHLIST, INDIA_SECTOR_MAPPINGS, INDIA_SESSION_WINDOWS, INDIA_TRADING_THEME, getIndiaHour } from '@/config/india-trading';

export type TradeIdeaAction = 'buy-bias' | 'reduce-risk' | 'watch' | 'wait';

export interface TradeIdea {
  id: string;
  headline: string;
  link: string;
  sector: string;
  symbols: string[];
  leadingSymbol: string;
  action: TradeIdeaAction;
  confidence: number;
  timeHorizon: 'intraday' | 'swing' | 'watchlist';
  whyItMatters: string;
  evidence: string;
  marketContext: string;
  setup: string;
  risk: string;
  trigger: string;
}

export interface TradeIdeaSnapshot {
  generatedAt: string;
  sessionLabel: string;
  summary: string;
  ideas: TradeIdea[];
}

function getIstHour(date = new Date()): number {
  return getIndiaHour(date);
}

function getCurrentSessionLabel(now = new Date()): string {
  const hour = getIstHour(now);
  const hit = INDIA_SESSION_WINDOWS.find((window) => hour >= window.startHour && hour < window.endHour);
  return hit ? `${hit.label} - ${hit.summary}` : 'After-hours prep - review missed opportunities and queue next-session alerts.';
}

function newsPool(newsByCategory: Record<string, NewsItem[]>): NewsItem[] {
  return ['markets', 'finance', 'economic', 'trade-policy', 'supply-chain', 'live-news']
    .flatMap((key) => newsByCategory[key] || [])
    .filter((item) => item?.title)
    .sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime())
    .slice(0, 40);
}

function matchesKeyword(title: string, keywords: string[]): boolean {
  const normalized = title.toLowerCase();
  return keywords.some((keyword) => normalized.includes(keyword));
}

function actionForDirection(direction: 'bullish' | 'defensive' | 'volatile'): TradeIdeaAction {
  if (direction === 'bullish') return 'buy-bias';
  if (direction === 'defensive') return 'reduce-risk';
  return 'watch';
}

function setupForAction(action: TradeIdeaAction, symbols: string[], pulse: IndiaMarketPulseQuote[]): string {
  const reference = pulse.find((item) => symbols.includes(item.symbol));
  const lead = reference ? `${reference.display} ${reference.change != null ? `${reference.change >= 0 ? '+' : ''}${reference.change.toFixed(2)}%` : 'flat'}` : symbols[0] || 'watchlist lead';
  switch (action) {
    case 'buy-bias':
      return `Look for confirmation through early strength in ${lead}, then scale only if breadth holds after the first 15 minutes.`;
    case 'reduce-risk':
      return `Treat ${lead} as the stress signal. If weakness persists, prefer reducing risk over averaging down.`;
    case 'watch':
      return `Keep ${lead} on alert and wait for price plus volume confirmation before committing capital.`;
    default:
      return `No clean edge yet. Let ${lead} prove direction before acting.`;
  }
}

function pulseBySymbol(symbol: string, pulse: IndiaMarketPulseQuote[]): IndiaMarketPulseQuote | null {
  return pulse.find((item) => item.symbol === symbol) || null;
}

function evidenceForSymbol(symbols: string[], pulse: IndiaMarketPulseQuote[]): string {
  const quote = symbols.map((symbol) => pulseBySymbol(symbol, pulse)).find(Boolean);
  if (!quote || typeof quote.change !== 'number') return 'Price confirmation is still limited, so the setup depends more on catalyst follow-through.';
  return `${quote.display} is currently ${quote.change >= 0 ? 'up' : 'down'} ${Math.abs(quote.change).toFixed(2)}%, giving the headline a live market echo.`;
}

function marketContext(action: TradeIdeaAction, pulse: IndiaMarketPulseQuote[]): string {
  const nifty = pulse.find((item) => item.symbol === '^NSEI');
  const vix = pulse.find((item) => item.symbol === '^INDIAVIX');
  const niftyLine = nifty && typeof nifty.change === 'number'
    ? `Nifty ${nifty.change >= 0 ? '+' : ''}${nifty.change.toFixed(2)}%`
    : 'Nifty tone unclear';
  const vixLine = vix && typeof vix.change === 'number'
    ? `India VIX ${vix.change >= 0 ? '+' : ''}${vix.change.toFixed(2)}%`
    : 'India VIX mixed';
  const posture = action === 'buy-bias'
    ? 'Lean on strength only if breadth stays supportive.'
    : action === 'reduce-risk'
      ? 'Respect volatility and avoid oversized reversals.'
      : 'Treat this as a monitored setup rather than a forced trade.';
  return `${niftyLine}; ${vixLine}. ${posture}`;
}

function triggerForAction(action: TradeIdeaAction, symbols: string[], pulse: IndiaMarketPulseQuote[]): string {
  const quote = symbols.map((symbol) => pulseBySymbol(symbol, pulse)).find(Boolean);
  const ref = quote?.display || symbols[0] || 'the lead symbol';
  if (action === 'buy-bias') return `Act only if ${ref} holds above its opening support and volume remains constructive.`;
  if (action === 'reduce-risk') return `Reduce risk if ${ref} fails to stabilize after the first meaningful bounce.`;
  if (action === 'watch') return `Promote to a trade only if ${ref} shows fresh momentum versus Nifty.`;
  return `Wait for ${ref} to break out of indecision before acting.`;
}

function riskForAction(action: TradeIdeaAction): string {
  if (action === 'buy-bias') return 'Do not chase if the opening move is already extended; respect a fixed rupee stop.';
  if (action === 'reduce-risk') return 'Avoid impulsive revenge trades. If volatility expands, cut size first.';
  if (action === 'watch') return 'Headline impact can fade quickly. Require price confirmation and avoid forcing entries.';
  return 'If the signal is mixed, preserving capital is the trade.';
}

export function buildTradeIdeaSnapshot(
  newsByCategory: Record<string, NewsItem[]>,
  pulse: IndiaMarketPulseQuote[] = [],
): TradeIdeaSnapshot {
  const pool = newsPool(newsByCategory);
  const ideas: TradeIdea[] = [];

  for (const mapping of INDIA_SECTOR_MAPPINGS) {
    const hit = pool.find((item) => matchesKeyword(item.title, mapping.keywords));
    if (!hit) continue;
    const action = actionForDirection(mapping.direction);
    ideas.push({
      id: `${mapping.sector}-${hit.pubDate.getTime()}`,
      headline: hit.title,
      link: hit.link,
      sector: mapping.sector,
      symbols: mapping.symbols,
      leadingSymbol: mapping.symbols[0] || mapping.sector,
      action,
      confidence: mapping.direction === 'volatile' ? 0.58 : 0.68,
      timeHorizon: action === 'buy-bias' ? 'intraday' : action === 'reduce-risk' ? 'intraday' : 'watchlist',
      whyItMatters: mapping.rationale,
      evidence: evidenceForSymbol(mapping.symbols, pulse),
      marketContext: marketContext(action, pulse),
      setup: setupForAction(action, mapping.symbols, pulse),
      risk: riskForAction(action),
      trigger: triggerForAction(action, mapping.symbols, pulse),
    });
  }

  if (ideas.length === 0) {
    ideas.push({
      id: 'default-watch',
      headline: 'No high-conviction India-specific catalyst detected yet.',
      link: '',
      sector: 'Core watchlist',
      symbols: INDIA_DEFAULT_WATCHLIST.slice(0, 4).map((item) => item.symbol),
      leadingSymbol: INDIA_DEFAULT_WATCHLIST[0]?.symbol || 'watchlist',
      action: 'wait',
      confidence: 0.42,
      timeHorizon: 'watchlist',
      whyItMatters: 'The system did not find a strong global-to-India catalyst from the current headline mix.',
      evidence: 'Signal quality is mixed, so patience is more valuable than forcing a trade.',
      marketContext: marketContext('wait', pulse),
      setup: 'Stay with the strongest names in the watchlist and let the opening range define the day before sizing up.',
      risk: 'Low signal quality is itself a risk condition. Smaller size is the default response.',
      trigger: 'Promote any watchlist name only after clear relative-strength confirmation.',
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    sessionLabel: getCurrentSessionLabel(),
    summary: `Monitoring ${INDIA_TRADING_THEME.market} through a global-news lens with ${ideas.length} actionable idea${ideas.length === 1 ? '' : 's'} queued.`,
    ideas: ideas.slice(0, 4),
  };
}
