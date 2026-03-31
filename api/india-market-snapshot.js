import { jsonResponse } from './_json-response.js';

export const config = { runtime: 'edge' };

const DEFAULT_SYMBOLS = '^NSEI,^NSEBANK,^BSESN,^INDIAVIX,USDINR=X,BZ=F,GC=F,NQ=F';
const YAHOO_URL = 'https://query1.finance.yahoo.com/v7/finance/quote';

function readSymbols(req) {
  const { searchParams } = new URL(req.url);
  const raw = (searchParams.get('symbols') || DEFAULT_SYMBOLS).trim();
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 30);
}

export default async function handler(req) {
  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const symbols = readSymbols(req);
  const response = await fetch(`${YAHOO_URL}?symbols=${encodeURIComponent(symbols.join(','))}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0',
      'Accept': 'application/json',
    },
    signal: AbortSignal.timeout(7000),
  });

  if (!response.ok) {
    return jsonResponse({ error: `Yahoo Finance HTTP ${response.status}` }, 502);
  }

  const data = await response.json();
  const quotes = Array.isArray(data?.quoteResponse?.result) ? data.quoteResponse.result : [];

  return jsonResponse({
    asOf: new Date().toISOString(),
    source: 'Yahoo Finance',
    quotes: quotes.map((quote) => ({
      symbol: quote.symbol,
      name: quote.longName || quote.shortName || quote.symbol,
      display: quote.symbol,
      price: typeof quote.regularMarketPrice === 'number'
        ? quote.regularMarketPrice
        : (quote.ask ?? quote.bid ?? quote.regularMarketPreviousClose ?? null),
      stalePrice: typeof quote.regularMarketPrice !== 'number' && (quote.ask ?? quote.bid ?? quote.regularMarketPreviousClose) != null,
      change: typeof quote.regularMarketChangePercent === 'number' ? quote.regularMarketChangePercent : null,
      currency: quote.currency || 'INR',
      marketState: quote.marketState || '',
    })),
  }, 200);
}
