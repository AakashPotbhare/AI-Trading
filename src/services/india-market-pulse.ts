import { toApiUrl } from '@/services/runtime';
import { getIndiaTrackedSymbols } from '@/config/india-trading';

export interface IndiaMarketPulseQuote {
  symbol: string;
  name: string;
  display: string;
  price: number | null;
  change: number | null;
  currency: string;
  marketState?: string;
}

export interface IndiaMarketPulseResponse {
  asOf: string;
  source: string;
  quotes: IndiaMarketPulseQuote[];
}

export async function fetchIndiaMarketPulse(extraSymbols: string[] = []): Promise<IndiaMarketPulseResponse> {
  const ordered = [...getIndiaTrackedSymbols().map((item) => item.symbol), ...extraSymbols];
  const symbols = [...new Set(ordered.map((item) => item.trim()).filter(Boolean))].slice(0, 30).join(',');
  const response = await fetch(toApiUrl(`/api/india-market-snapshot?symbols=${encodeURIComponent(symbols)}`), {
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`India market pulse HTTP ${response.status}`);
  }
  return response.json() as Promise<IndiaMarketPulseResponse>;
}
