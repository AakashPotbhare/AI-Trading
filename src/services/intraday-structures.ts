import { toApiUrl } from '@/services/runtime';

export type IntradayState =
  | 'orb-up'
  | 'orb-down'
  | 'prior-high-reclaim'
  | 'prior-low-loss'
  | 'above-vwap'
  | 'below-vwap'
  | 'inside-range';

export interface IntradayStructure {
  symbol: string;
  lastPrice: number | null;
  vwap: number | null;
  openingRangeHigh: number | null;
  openingRangeLow: number | null;
  priorDayHigh: number | null;
  priorDayLow: number | null;
  aboveVwap: boolean;
  openingRangeBreakout: boolean;
  openingRangeBreakdown: boolean;
  reclaimedPriorHigh: boolean;
  lostPriorLow: boolean;
  intradayState: IntradayState;
}

export async function fetchIntradayStructures(symbols: string[]): Promise<Map<string, IntradayStructure>> {
  const unique = [...new Set(symbols.map((item) => item.trim()).filter(Boolean))].slice(0, 12);
  if (unique.length === 0) return new Map();
  const response = await fetch(toApiUrl(`/api/india-intraday-structures?symbols=${encodeURIComponent(unique.join(','))}`), {
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    throw new Error(`Intraday structures HTTP ${response.status}`);
  }
  const payload = await response.json() as { items?: IntradayStructure[] };
  const map = new Map<string, IntradayStructure>();
  for (const item of payload.items || []) {
    map.set(item.symbol, item);
  }
  return map;
}
