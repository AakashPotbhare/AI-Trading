import type { MarketSymbol, Sector } from '@/types';

export interface IndiaTradingTheme {
  title: string;
  subtitle: string;
  timezone: string;
  market: string;
  locale: string;
  currency: string;
}

export interface IndiaSessionWindow {
  id: 'pre-open' | 'opening-drive' | 'midday' | 'close';
  label: string;
  startHour: number;
  endHour: number;
  summary: string;
}

export type IndiaSessionBucket = IndiaSessionWindow['id'] | 'after-hours';

export const INDIA_TRADING_THEME: IndiaTradingTheme = {
  title: 'India Trading Copilot',
  subtitle: 'Global news translated into NSE/BSE-ready decisions',
  timezone: 'Asia/Kolkata',
  market: 'NSE / BSE',
  locale: 'en-IN',
  currency: 'INR',
};

export const INDIA_MARKET_PULSE_SYMBOLS: MarketSymbol[] = [
  { symbol: '^NSEI', name: 'Nifty 50', display: 'NIFTY' },
  { symbol: '^NSEBANK', name: 'Bank Nifty', display: 'BANKNIFTY' },
  { symbol: '^BSESN', name: 'Sensex', display: 'SENSEX' },
  { symbol: '^INDIAVIX', name: 'India VIX', display: 'INDIAVIX' },
  { symbol: '^CNXIT', name: 'Nifty IT', display: 'NIFTYIT' },
  { symbol: 'USDINR=X', name: 'USD / INR', display: 'USDINR' },
  { symbol: 'BZ=F', name: 'Brent Crude', display: 'BRENT' },
  { symbol: 'GC=F', name: 'Gold', display: 'GOLD' },
  { symbol: 'NQ=F', name: 'Nasdaq Futures', display: 'NASDAQ F' },
];

export const INDIA_SECTOR_SYMBOLS: Sector[] = [
  { symbol: 'HDFCBANK.NS', name: 'Banks' },
  { symbol: 'INFY.NS', name: 'IT Services' },
  { symbol: 'SUNPHARMA.NS', name: 'Pharma' },
  { symbol: 'RELIANCE.NS', name: 'Energy' },
  { symbol: 'TATAMOTORS.NS', name: 'Auto' },
  { symbol: 'TATASTEEL.NS', name: 'Metals' },
  { symbol: 'ITC.NS', name: 'FMCG' },
  { symbol: 'DLF.NS', name: 'Realty' },
  { symbol: 'HAL.NS', name: 'Defence' },
  { symbol: 'LT.NS', name: 'Capital Goods' },
];

export const INDIA_DEFAULT_WATCHLIST: MarketSymbol[] = [
  { symbol: 'RELIANCE.NS', name: 'Reliance Industries', display: 'RELIANCE' },
  { symbol: 'HDFCBANK.NS', name: 'HDFC Bank', display: 'HDFCBANK' },
  { symbol: 'ICICIBANK.NS', name: 'ICICI Bank', display: 'ICICIBANK' },
  { symbol: 'SBIN.NS', name: 'State Bank of India', display: 'SBIN' },
  { symbol: 'TCS.NS', name: 'TCS', display: 'TCS' },
  { symbol: 'INFY.NS', name: 'Infosys', display: 'INFY' },
  { symbol: 'LT.NS', name: 'Larsen & Toubro', display: 'LT' },
  { symbol: 'SUNPHARMA.NS', name: 'Sun Pharma', display: 'SUNPHARMA' },
  { symbol: 'TATAMOTORS.NS', name: 'Tata Motors', display: 'TATAMOTORS' },
  { symbol: 'BHARTIARTL.NS', name: 'Bharti Airtel', display: 'BHARTIARTL' },
];

export const INDIA_SESSION_WINDOWS: IndiaSessionWindow[] = [
  {
    id: 'pre-open',
    label: 'Pre-open setup',
    startHour: 8,
    endHour: 9,
    summary: 'Translate overnight global developments into opening scenarios and focus lists.',
  },
  {
    id: 'opening-drive',
    label: 'Opening drive',
    startHour: 9,
    endHour: 11,
    summary: 'Validate overnight thesis with opening breadth, volatility, and sector leadership.',
  },
  {
    id: 'midday',
    label: 'Midday filter',
    startHour: 11,
    endHour: 14,
    summary: 'Reduce noise, trade only fresh catalysts, and keep conviction thresholds high.',
  },
  {
    id: 'close',
    label: 'Closing game plan',
    startHour: 14,
    endHour: 16,
    summary: 'Watch for momentum continuation, de-risking, and next-session carry setups.',
  },
];

export interface IndiaSectorMapping {
  sector: string;
  direction: 'bullish' | 'defensive' | 'volatile';
  symbols: string[];
  keywords: string[];
  rationale: string;
}

export const INDIA_SECTOR_MAPPINGS: IndiaSectorMapping[] = [
  {
    sector: 'Energy',
    direction: 'bullish',
    symbols: ['RELIANCE.NS', 'ONGC.NS'],
    keywords: ['oil', 'brent', 'opec', 'crude', 'shipping disruption', 'red sea', 'energy'],
    rationale: 'Higher crude and supply disruptions tend to move Indian energy majors and inflation-sensitive sectors.',
  },
  {
    sector: 'Banks',
    direction: 'volatile',
    symbols: ['HDFCBANK.NS', 'ICICIBANK.NS', 'SBIN.NS'],
    keywords: ['bond yield', 'bank', 'rbi', 'liquidity', 'credit', 'npa', 'rates', 'inflation'],
    rationale: 'Rates, liquidity, and macro surprise headlines change bank leadership quickly in India.',
  },
  {
    sector: 'IT Services',
    direction: 'bullish',
    symbols: ['TCS.NS', 'INFY.NS', 'WIPRO.NS'],
    keywords: ['nasdaq', 'ai', 'software', 'cloud', 'us tech', 'earnings guidance', 'semiconductor'],
    rationale: 'US growth, AI spending, and large-cap tech sentiment often spill into Indian IT.',
  },
  {
    sector: 'Pharma',
    direction: 'bullish',
    symbols: ['SUNPHARMA.NS', 'DIVISLAB.NS', 'CIPLA.NS'],
    keywords: ['fda', 'drug', 'pharma', 'healthcare', 'regulatory approval', 'us healthcare'],
    rationale: 'Regulatory approvals and healthcare headlines can move export-heavy Indian pharma.',
  },
  {
    sector: 'Metals',
    direction: 'volatile',
    symbols: ['TATASTEEL.NS', 'HINDALCO.NS'],
    keywords: ['china stimulus', 'steel', 'aluminium', 'copper', 'metal', 'iron ore'],
    rationale: 'China demand and commodity pricing are major swing factors for Indian metals.',
  },
  {
    sector: 'Auto',
    direction: 'defensive',
    symbols: ['TATAMOTORS.NS', 'MARUTI.NS', 'M&M.NS'],
    keywords: ['consumer demand', 'ev', 'battery', 'supply chain', 'auto sales', 'fuel price'],
    rationale: 'Demand, fuel, and supply chain headlines drive India auto relative strength and weakness.',
  },
];

export function getIndiaTrackedSymbols(): MarketSymbol[] {
  const out = new Map<string, MarketSymbol>();
  const add = (entry: MarketSymbol): void => {
    if (!out.has(entry.symbol)) out.set(entry.symbol, entry);
  };
  INDIA_MARKET_PULSE_SYMBOLS.forEach(add);
  INDIA_DEFAULT_WATCHLIST.forEach(add);
  INDIA_SECTOR_MAPPINGS.flatMap((mapping) => mapping.symbols).forEach((symbol) => {
    add({ symbol, name: symbol.replace(/\.NS$/, ''), display: symbol.replace(/\.NS$/, '') });
  });
  return [...out.values()];
}

export function isIndiaTradingVariant(): boolean {
  return import.meta.env.VITE_VARIANT === 'finance';
}

export function getIndiaSessionBucket(date = new Date()): IndiaSessionBucket {
  const hour = getIndiaHour(date);
  const hit = INDIA_SESSION_WINDOWS.find((window) => hour >= window.startHour && hour < window.endHour);
  return hit?.id ?? 'after-hours';
}

export function getIndiaHour(date = new Date()): number {
  const parts = new Intl.DateTimeFormat(INDIA_TRADING_THEME.locale, {
    timeZone: INDIA_TRADING_THEME.timezone,
    hour: '2-digit',
    hour12: false,
  }).formatToParts(date);
  return Number.parseInt(parts.find((part) => part.type === 'hour')?.value ?? '0', 10) || 0;
}

export function formatIndiaNumber(value: number, maximumFractionDigits = 2, minimumFractionDigits = 0): string {
  return value.toLocaleString(INDIA_TRADING_THEME.locale, {
    maximumFractionDigits,
    minimumFractionDigits,
  });
}

export function formatIndiaMoney(value: number, maximumFractionDigits = 2, minimumFractionDigits = 0): string {
  return `Rs ${formatIndiaNumber(value, maximumFractionDigits, minimumFractionDigits)}`;
}

export function formatIndiaDateTime(
  value: string | number | Date,
  options: Intl.DateTimeFormatOptions = {},
): string {
  const date = value instanceof Date ? value : new Date(value);
  return date.toLocaleString(INDIA_TRADING_THEME.locale, {
    timeZone: INDIA_TRADING_THEME.timezone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    ...options,
  });
}
