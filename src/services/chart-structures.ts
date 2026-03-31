import { toApiUrl } from '@/services/runtime';

export interface ChartStructure {
  symbol: string;
  support: number | null;
  resistance: number | null;
  stopLevel: number | null;
  sma10: number | null;
  sma20: number | null;
  breakoutState: 'breakout' | 'breakdown' | 'trend-up' | 'trend-down' | 'range';
  lastClose: number | null;
  sparkline: number[];
}

export async function fetchChartStructures(symbols: string[]): Promise<Map<string, ChartStructure>> {
  const unique = [...new Set(symbols.map((item) => item.trim()).filter(Boolean))].slice(0, 20);
  if (unique.length === 0) return new Map();
  const response = await fetch(toApiUrl(`/api/india-chart-structures?symbols=${encodeURIComponent(unique.join(','))}`), {
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    throw new Error(`Chart structures HTTP ${response.status}`);
  }
  const payload = await response.json() as { items?: ChartStructure[] };
  const map = new Map<string, ChartStructure>();
  for (const item of payload.items || []) {
    map.set(item.symbol, item);
  }
  return map;
}
