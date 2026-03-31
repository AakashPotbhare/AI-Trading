import { INDIA_DEFAULT_WATCHLIST } from '@/config/india-trading';
import type { IndiaMarketPulseQuote } from '@/services/india-market-pulse';
import type { ChartStructure } from '@/services/chart-structures';
import type { IntradayStructure } from '@/services/intraday-structures';
import type { MarketRegimeSnapshot } from '@/services/market-regime';
import type { TradeIdeaSnapshot } from '@/services/trade-ideas';
import type { SectorRotationSnapshot } from '@/services/sector-rotation';
import { buildSymbolDecision } from '@/services/symbol-decision-engine';
import {
  getMarketWatchlistEntries,
  type MarketWatchlistEntry,
} from '@/services/market-watchlist';

export interface WatchlistFocusItem {
  symbol: string;
  sector: string | null;
  name: string;
  display: string;
  price: number | null;
  change: number | null;
  relativeStrength: number | null;
  breakoutState: ChartStructure['breakoutState'];
  intradayState: IntradayStructure['intradayState'];
  support: number | null;
  resistance: number | null;
  vwap: number | null;
  setup: string;
  confidence: number;
  entryZone: string;
  stopLevel: number | null;
  targetOne: number | null;
  stance: 'focus-long' | 'watch' | 'avoid' | 'risk-off';
  note: string;
}

export interface WatchlistFocusSnapshot {
  generatedAt: string;
  summary: string;
  items: WatchlistFocusItem[];
}

function quoteFor(symbol: string, pulse: IndiaMarketPulseQuote[]): IndiaMarketPulseQuote | null {
  return pulse.find((item) => item.symbol === symbol) || null;
}

function getWatchlistBase(): MarketWatchlistEntry[] {
  const custom = getMarketWatchlistEntries();
  if (custom.length > 0) return custom;
  return INDIA_DEFAULT_WATCHLIST;
}

function relativeStrength(change: number | null, pulse: IndiaMarketPulseQuote[]): number | null {
  if (typeof change !== 'number') return null;
  const nifty = quoteFor('^NSEI', pulse);
  if (typeof nifty?.change !== 'number') return null;
  return Number((change - nifty.change).toFixed(2));
}

export function buildWatchlistFocusSnapshot(
  pulse: IndiaMarketPulseQuote[],
  structures: Map<string, ChartStructure> = new Map(),
  intradayStructures: Map<string, IntradayStructure> = new Map(),
  regime: MarketRegimeSnapshot | null = null,
  ideas: TradeIdeaSnapshot | null = null,
  sectors: SectorRotationSnapshot | null = null,
): WatchlistFocusSnapshot {
  const items = getWatchlistBase()
    .slice(0, 12)
    .map((entry) => {
      const quote = quoteFor(entry.symbol, pulse);
      const structure = structures.get(entry.symbol);
      const intraday = intradayStructures.get(entry.symbol);
      const matchingIdea = ideas?.ideas.find((idea) => idea.symbols.includes(entry.symbol)) || null;
      const rs = relativeStrength(quote?.change ?? null, pulse);
      const decision = buildSymbolDecision({
        symbol: entry.symbol,
        quote,
        structure,
        intraday,
        regime,
        ideas,
        sectorRotation: sectors,
      }, pulse);
      const positive = decision.bias === 'buy-bias' || decision.bias === 'hold';
      const weak = decision.bias === 'reduce-risk' || (rs ?? 0) <= -1;

      const stance: WatchlistFocusItem['stance'] = regime?.state === 'trend-down' || regime?.state === 'high-volatility'
        ? weak ? 'risk-off' : 'watch'
        : positive && (intraday?.aboveVwap || intraday?.openingRangeBreakout || decision.setup === 'trend-continuation')
          ? 'focus-long'
          : weak
            ? 'avoid'
            : 'watch';

      const note = stance === 'focus-long'
        ? `${entry.display || entry.symbol} is lining up for ${decision.setupLabel.toLowerCase()} with ${decision.confidence}% confidence${matchingIdea?.sector ? ` in the ${matchingIdea.sector} pocket` : ''}.`
        : stance === 'risk-off'
          ? `Market regime is defensive, so this name needs extra caution even if it stabilizes.`
          : stance === 'avoid'
            ? decision.whyNot
            : `Keep this on the active list and wait for cleaner confirmation around ${decision.entryLow != null ? `Rs ${decision.entryLow.toFixed(2)}` : 'the entry zone'}.`;

      return {
        symbol: entry.symbol,
        sector: matchingIdea?.sector || null,
        name: entry.name || quote?.name || entry.symbol,
        display: entry.display || quote?.display || entry.symbol,
        price: quote?.price ?? null,
        change: quote?.change ?? null,
        relativeStrength: rs,
        breakoutState: structure?.breakoutState ?? 'range',
        intradayState: intraday?.intradayState ?? 'inside-range',
        support: structure?.support ?? null,
        resistance: structure?.resistance ?? null,
        vwap: intraday?.vwap ?? null,
        setup: decision.setupLabel,
        confidence: decision.confidence,
        entryZone: typeof decision.entryLow === 'number' && typeof decision.entryHigh === 'number'
          ? `Rs ${decision.entryLow.toFixed(2)} - Rs ${decision.entryHigh.toFixed(2)}`
          : typeof decision.entryLow === 'number'
            ? `Above Rs ${decision.entryLow.toFixed(2)}`
            : 'Wait',
        stopLevel: decision.stopLevel,
        targetOne: decision.targetOne,
        stance,
        note,
      };
    });

  const focusCount = items.filter((item) => item.stance === 'focus-long').length;
  return {
    generatedAt: new Date().toISOString(),
    summary: focusCount > 0
      ? `${focusCount} watchlist name${focusCount === 1 ? '' : 's'} currently deserve front-row attention.`
      : 'No watchlist name has clean enough structure yet. Stay selective.',
    items,
  };
}
