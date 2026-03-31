import { getDecisionContextSnapshot } from '@/services/decision-context';
import { getIndiaSessionBucket, type IndiaSessionBucket } from '@/config/india-trading';

export const TRADE_MISTAKE_TAGS = [
  'early-entry',
  'late-chase',
  'no-vwap-confirmation',
  'oversized-risk',
  'held-loser-too-long',
  'cut-winner-too-early',
  'ignored-regime',
] as const;

export const TRADE_EMOTION_TAGS = [
  'calm',
  'disciplined',
  'hesitant',
  'fearful',
  'greedy',
  'revenge-mode',
] as const;

export type TradeMistakeTag = typeof TRADE_MISTAKE_TAGS[number];
export type TradeEmotionTag = typeof TRADE_EMOTION_TAGS[number];
type TradeJournalRegimeTag = NonNullable<TradeJournalEntry['regimeTag']>;

interface AggregatedTradeStats {
  trades: number;
  closed: number;
  wins: number;
  losses: number;
  breakevens: number;
  pnlSum: number;
  pnlCount: number;
  winnerSum: number;
  winnerCount: number;
  loserSum: number;
  loserCount: number;
}

export interface TradeJournalEntry {
  id: string;
  symbol: string;
  side: 'long' | 'short';
  setup: string;
  outcome: 'win' | 'loss' | 'breakeven' | 'open';
  sessionBucket?: IndiaSessionBucket;
  regimeTag?: 'trend-up' | 'trend-down' | 'range' | 'rotation' | 'high-volatility' | 'unknown';
  notes: string;
  entryPrice?: number;
  exitPrice?: number;
  exitNotes?: string;
  pnlPercent?: number;
  mistakeTags?: TradeMistakeTag[];
  emotionTags?: TradeEmotionTag[];
  closedAt?: string;
  createdAt: string;
}

export interface TradeJournalSnapshot {
  generatedAt: string;
  total: number;
  winRate: number | null;
  expectancy: number | null;
  avgWinner: number | null;
  avgLoser: number | null;
  payoffRatio: number | null;
  openCount: number;
  closedCount: number;
  avgClosedPnl: number | null;
  setupBreakdown: Array<{
    setup: string;
    trades: number;
    closedTrades: number;
    wins: number;
    losses: number;
    winRate: number | null;
    hitRate: number | null;
    expectancy: number | null;
    avgWinner: number | null;
    avgLoser: number | null;
    avgPnl: number | null;
    payoffRatio: number | null;
  }>;
  sideBreakdown: Array<{
    side: 'long' | 'short';
    trades: number;
    wins: number;
  }>;
  currentContext: {
    sessionBucket: IndiaSessionBucket;
    regimeTag: 'trend-up' | 'trend-down' | 'range' | 'rotation' | 'high-volatility' | 'unknown';
  };
  timeBucketBreakdown: Array<{
    bucket: IndiaSessionBucket;
    trades: number;
    closedTrades: number;
    wins: number;
    losses: number;
    winRate: number | null;
    hitRate: number | null;
    expectancy: number | null;
    avgPnl: number | null;
  }>;
  regimeBreakdown: Array<{
    regime: 'trend-up' | 'trend-down' | 'range' | 'rotation' | 'high-volatility' | 'unknown';
    trades: number;
    closedTrades: number;
    wins: number;
    losses: number;
    winRate: number | null;
    hitRate: number | null;
    expectancy: number | null;
    avgPnl: number | null;
  }>;
  mistakeBreakdown: Array<{
    tag: TradeMistakeTag;
    trades: number;
  }>;
  emotionBreakdown: Array<{
    tag: TradeEmotionTag;
    trades: number;
  }>;
  coachingView: {
    headline: string;
    trust: string[];
    avoid: string[];
    evidence: string[];
  };
  entries: TradeJournalEntry[];
  summary: string;
}

const STORAGE_KEY = 'wm-india-trade-journal-v1';
export const TRADE_JOURNAL_EVENT = 'wm-india-trade-journal-changed';
const PERFORMANCE_MIN_SAMPLE = 3;
const BUCKET_MIN_SAMPLE = 2;

function createStats(): AggregatedTradeStats {
  return {
    trades: 0,
    closed: 0,
    wins: 0,
    losses: 0,
    breakevens: 0,
    pnlSum: 0,
    pnlCount: 0,
    winnerSum: 0,
    winnerCount: 0,
    loserSum: 0,
    loserCount: 0,
  };
}

function finalizeStats(stats: AggregatedTradeStats): {
  trades: number;
  closedTrades: number;
  wins: number;
  losses: number;
  winRate: number | null;
  hitRate: number | null;
  expectancy: number | null;
  avgWinner: number | null;
  avgLoser: number | null;
  avgPnl: number | null;
  payoffRatio: number | null;
} {
  const hitRate = stats.closed > 0 ? Number(((stats.wins / stats.closed) * 100).toFixed(0)) : null;
  const expectancy = stats.pnlCount > 0 ? Number((stats.pnlSum / stats.pnlCount).toFixed(2)) : null;
  const avgWinner = stats.winnerCount > 0 ? Number((stats.winnerSum / stats.winnerCount).toFixed(2)) : null;
  const avgLoser = stats.loserCount > 0 ? Number((stats.loserSum / stats.loserCount).toFixed(2)) : null;
  const payoffRatio = avgWinner != null && avgLoser != null && avgLoser !== 0
    ? Number((avgWinner / Math.abs(avgLoser)).toFixed(2))
    : null;
  return {
    trades: stats.trades,
    closedTrades: stats.closed,
    wins: stats.wins,
    losses: stats.losses,
    winRate: hitRate,
    hitRate,
    expectancy,
    avgWinner,
    avgLoser,
    avgPnl: expectancy,
    payoffRatio,
  };
}

function formatPnl(value: number | null): string {
  if (value == null) return 'N/A';
  return `${value >= 0 ? '+' : ''}${value}%`;
}

function buildPerformanceLabel(kind: 'setup' | 'regime' | 'time', label: string, stats: ReturnType<typeof finalizeStats>): string {
  const pieces = [
    `${label} ${kind === 'time' ? 'window' : kind}`,
    `${stats.trades} trade${stats.trades === 1 ? '' : 's'}`,
  ];
  if (stats.closedTrades > 0) pieces.push(`${stats.hitRate ?? 'N/A'}% hit rate`);
  if (stats.expectancy != null) pieces.push(`${stats.expectancy >= 0 ? '+' : ''}${stats.expectancy}% expectancy`);
  return pieces.join(' · ');
}

function safeParse(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function coerceEntry(value: unknown): TradeJournalEntry | null {
  if (!value || typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;
  const symbol = String(obj.symbol || '').trim();
  const setup = String(obj.setup || '').trim();
  const notes = String(obj.notes || '').trim();
  const exitNotes = String(obj.exitNotes || '').trim();
  const entryPrice = typeof obj.entryPrice === 'number' && Number.isFinite(obj.entryPrice)
    ? obj.entryPrice
    : typeof obj.entryPrice === 'string' && obj.entryPrice.trim() && Number.isFinite(Number(obj.entryPrice))
      ? Number(obj.entryPrice)
      : undefined;
  const exitPrice = typeof obj.exitPrice === 'number' && Number.isFinite(obj.exitPrice)
    ? obj.exitPrice
    : typeof obj.exitPrice === 'string' && obj.exitPrice.trim() && Number.isFinite(Number(obj.exitPrice))
      ? Number(obj.exitPrice)
      : undefined;
  const side = obj.side === 'short' ? 'short' : 'long';
  const outcome = obj.outcome === 'win' || obj.outcome === 'loss' || obj.outcome === 'breakeven' || obj.outcome === 'open'
    ? obj.outcome
    : 'open';
  const sessionBucket = obj.sessionBucket === 'pre-open' || obj.sessionBucket === 'opening-drive' || obj.sessionBucket === 'midday' || obj.sessionBucket === 'close' || obj.sessionBucket === 'after-hours'
    ? obj.sessionBucket
    : undefined;
  const regimeTag = obj.regimeTag === 'trend-up' || obj.regimeTag === 'trend-down' || obj.regimeTag === 'range' || obj.regimeTag === 'rotation' || obj.regimeTag === 'high-volatility' || obj.regimeTag === 'unknown'
    ? obj.regimeTag
    : undefined;
  const pnlPercent = typeof obj.pnlPercent === 'number' && Number.isFinite(obj.pnlPercent)
    ? obj.pnlPercent
    : typeof obj.pnlPercent === 'string' && obj.pnlPercent.trim() && Number.isFinite(Number(obj.pnlPercent))
      ? Number(obj.pnlPercent)
      : undefined;
  const mistakeTags = Array.isArray(obj.mistakeTags)
    ? obj.mistakeTags.filter((tag): tag is TradeMistakeTag => typeof tag === 'string' && TRADE_MISTAKE_TAGS.includes(tag as TradeMistakeTag))
    : [];
  const emotionTags = Array.isArray(obj.emotionTags)
    ? obj.emotionTags.filter((tag): tag is TradeEmotionTag => typeof tag === 'string' && TRADE_EMOTION_TAGS.includes(tag as TradeEmotionTag))
    : [];
  const closedAt = typeof obj.closedAt === 'string' && obj.closedAt ? obj.closedAt : undefined;
  const createdAt = typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : new Date().toISOString();
  const id = typeof obj.id === 'string' && obj.id ? obj.id : `${symbol}-${createdAt}`;
  if (!symbol) return null;
  return { id, symbol, side, setup, outcome, sessionBucket, regimeTag, notes, entryPrice, exitPrice, exitNotes, pnlPercent, mistakeTags, emotionTags, closedAt, createdAt };
}

export function deriveTradePnlPercent(
  side: TradeJournalEntry['side'],
  entryPrice?: number,
  exitPrice?: number,
): number | undefined {
  if (typeof entryPrice !== 'number' || typeof exitPrice !== 'number' || !Number.isFinite(entryPrice) || !Number.isFinite(exitPrice) || entryPrice <= 0) {
    return undefined;
  }
  const raw = side === 'short'
    ? ((entryPrice - exitPrice) / entryPrice) * 100
    : ((exitPrice - entryPrice) / entryPrice) * 100;
  return Number(raw.toFixed(2));
}

export function getTradeJournalEntries(): TradeJournalEntry[] {
  const parsed = safeParse(localStorage.getItem(STORAGE_KEY));
  if (!Array.isArray(parsed)) return [];
  return parsed.map(coerceEntry).filter(Boolean) as TradeJournalEntry[];
}

export function setTradeJournalEntries(entries: TradeJournalEntry[]): void {
  const cleaned = entries.map(coerceEntry).filter(Boolean).slice(0, 200) as TradeJournalEntry[];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
  window.dispatchEvent(new CustomEvent(TRADE_JOURNAL_EVENT, { detail: { entries: cleaned } }));
}

export function appendTradeJournalEntry(
  draft: Omit<TradeJournalEntry, 'id' | 'createdAt' | 'sessionBucket' | 'regimeTag'> &
  Partial<Pick<TradeJournalEntry, 'sessionBucket' | 'regimeTag'>>,
): TradeJournalEntry | null {
  const context = getDecisionContextSnapshot();
  const entry = coerceEntry({
    ...draft,
    sessionBucket: draft.sessionBucket || context.sessionBucket,
    regimeTag: draft.regimeTag || context.regimeTag,
    createdAt: new Date().toISOString(),
  });
  if (!entry) return null;
  const entries = getTradeJournalEntries();
  setTradeJournalEntries([entry, ...entries]);
  return entry;
}

export function updateTradeJournalEntry(
  id: string,
  patch: Partial<Pick<TradeJournalEntry, 'outcome' | 'entryPrice' | 'exitPrice' | 'exitNotes' | 'pnlPercent' | 'mistakeTags' | 'emotionTags' | 'closedAt'>>,
): TradeJournalEntry | null {
  if (!id) return null;
  let updated: TradeJournalEntry | null = null;
  const entries = getTradeJournalEntries().map((entry) => {
    if (entry.id !== id) return entry;
    const nextEntry = {
      ...entry,
      ...patch,
    };
    if (patch.pnlPercent == null) {
      nextEntry.pnlPercent = deriveTradePnlPercent(nextEntry.side, nextEntry.entryPrice, nextEntry.exitPrice);
    }
    updated = coerceEntry(nextEntry) as TradeJournalEntry | null;
    return updated;
  }).filter(Boolean) as TradeJournalEntry[];
  if (!updated) return null;
  setTradeJournalEntries(entries);
  return updated;
}

export function parseTradeJournalInput(
  text: string,
  defaults: Partial<Pick<TradeJournalEntry, 'sessionBucket' | 'regimeTag'>> = {},
): TradeJournalEntry[] {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split('|').map((part) => part.trim());
      const [symbol, side, setup, outcome] = parts;
      const sessionBucket = parts.length >= 7 ? parts[4] : undefined;
      const regimeTag = parts.length >= 7 ? parts[5] : undefined;
      const notes = parts.length >= 7 ? parts.slice(6).join('|') : parts.slice(4).join('|');
      return coerceEntry({
        symbol,
        side,
        setup,
        outcome,
        sessionBucket: sessionBucket || defaults.sessionBucket,
        regimeTag: regimeTag || defaults.regimeTag,
        notes,
        createdAt: new Date().toISOString(),
      });
    })
    .filter(Boolean) as TradeJournalEntry[];
}

export function buildTradeJournalSnapshot(): TradeJournalSnapshot {
  const currentContext = getDecisionContextSnapshot();
  const entries = getTradeJournalEntries()
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const closed = entries.filter((entry) => entry.outcome !== 'open');
  const wins = closed.filter((entry) => entry.outcome === 'win').length;
  const winRate = closed.length > 0 ? Number(((wins / closed.length) * 100).toFixed(0)) : null;
  const openCount = entries.filter((entry) => entry.outcome === 'open').length;
  const pnlValues = closed
    .map((entry) => entry.pnlPercent)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const avgClosedPnl = pnlValues.length > 0
    ? Number((pnlValues.reduce((sum, value) => sum + value, 0) / pnlValues.length).toFixed(2))
    : null;
  const positivePnlValues = pnlValues.filter((value) => value > 0);
  const negativePnlValues = pnlValues.filter((value) => value < 0);
  const avgWinner = positivePnlValues.length > 0
    ? Number((positivePnlValues.reduce((sum, value) => sum + value, 0) / positivePnlValues.length).toFixed(2))
    : null;
  const avgLoser = negativePnlValues.length > 0
    ? Number((negativePnlValues.reduce((sum, value) => sum + value, 0) / negativePnlValues.length).toFixed(2))
    : null;
  const payoffRatio = avgWinner != null && avgLoser != null && avgLoser !== 0
    ? Number((avgWinner / Math.abs(avgLoser)).toFixed(2))
    : null;
  const setupMap = new Map<string, AggregatedTradeStats>();
  const sideMap = new Map<'long' | 'short', { trades: number; wins: number }>();
  const timeBucketMap = new Map<IndiaSessionBucket, AggregatedTradeStats>();
  const regimeMap = new Map<TradeJournalRegimeTag, AggregatedTradeStats>();
  const mistakeMap = new Map<TradeMistakeTag, number>();
  const emotionMap = new Map<TradeEmotionTag, number>();

  for (const entry of entries) {
    const setup = entry.setup || 'Unlabeled setup';
    const setupStats = setupMap.get(setup) || createStats();
    setupStats.trades += 1;
    if (entry.outcome !== 'open') {
      setupStats.closed += 1;
      if (entry.outcome === 'win') {
        setupStats.wins += 1;
      } else if (entry.outcome === 'loss') {
        setupStats.losses += 1;
      } else {
        setupStats.breakevens += 1;
      }
      if (typeof entry.pnlPercent === 'number' && Number.isFinite(entry.pnlPercent)) {
        setupStats.pnlSum += entry.pnlPercent;
        setupStats.pnlCount += 1;
        if (entry.pnlPercent > 0) {
          setupStats.winnerSum += entry.pnlPercent;
          setupStats.winnerCount += 1;
        } else if (entry.pnlPercent < 0) {
          setupStats.loserSum += entry.pnlPercent;
          setupStats.loserCount += 1;
        }
      }
    }
    setupMap.set(setup, setupStats);

    const sideStats = sideMap.get(entry.side) || { trades: 0, wins: 0 };
    sideStats.trades += 1;
    if (entry.outcome === 'win') sideStats.wins += 1;
    sideMap.set(entry.side, sideStats);

    const bucket = entry.sessionBucket || getIndiaSessionBucket(new Date(entry.createdAt));
    const bucketStats = timeBucketMap.get(bucket) || createStats();
    bucketStats.trades += 1;
    if (entry.outcome !== 'open') {
      bucketStats.closed += 1;
      if (entry.outcome === 'win') {
        bucketStats.wins += 1;
      } else if (entry.outcome === 'loss') {
        bucketStats.losses += 1;
      } else {
        bucketStats.breakevens += 1;
      }
      if (typeof entry.pnlPercent === 'number' && Number.isFinite(entry.pnlPercent)) {
        bucketStats.pnlSum += entry.pnlPercent;
        bucketStats.pnlCount += 1;
        if (entry.pnlPercent > 0) {
          bucketStats.winnerSum += entry.pnlPercent;
          bucketStats.winnerCount += 1;
        } else if (entry.pnlPercent < 0) {
          bucketStats.loserSum += entry.pnlPercent;
          bucketStats.loserCount += 1;
        }
      }
    }
    timeBucketMap.set(bucket, bucketStats);

    const regime = entry.regimeTag || 'unknown';
    const regimeStats = regimeMap.get(regime) || createStats();
    regimeStats.trades += 1;
    if (entry.outcome !== 'open') {
      regimeStats.closed += 1;
      if (entry.outcome === 'win') {
        regimeStats.wins += 1;
      } else if (entry.outcome === 'loss') {
        regimeStats.losses += 1;
      } else {
        regimeStats.breakevens += 1;
      }
      if (typeof entry.pnlPercent === 'number' && Number.isFinite(entry.pnlPercent)) {
        regimeStats.pnlSum += entry.pnlPercent;
        regimeStats.pnlCount += 1;
        if (entry.pnlPercent > 0) {
          regimeStats.winnerSum += entry.pnlPercent;
          regimeStats.winnerCount += 1;
        } else if (entry.pnlPercent < 0) {
          regimeStats.loserSum += entry.pnlPercent;
          regimeStats.loserCount += 1;
        }
      }
    }
    regimeMap.set(regime, regimeStats);

    for (const tag of entry.mistakeTags || []) {
      mistakeMap.set(tag, (mistakeMap.get(tag) || 0) + 1);
    }

    for (const tag of entry.emotionTags || []) {
      emotionMap.set(tag, (emotionMap.get(tag) || 0) + 1);
    }
  }

  const setupBreakdown = [...setupMap.entries()]
    .map(([setup, stats]) => ({
      setup,
      ...finalizeStats(stats),
    }))
    .sort((a, b) => {
      const scoreA = a.expectancy ?? Number.NEGATIVE_INFINITY;
      const scoreB = b.expectancy ?? Number.NEGATIVE_INFINITY;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return b.trades - a.trades;
    })
    .slice(0, 5);

  const sideBreakdown = (['long', 'short'] as const)
    .map((side) => {
      const stats = sideMap.get(side) || { trades: 0, wins: 0 };
      return { side, trades: stats.trades, wins: stats.wins };
    })
    .filter((item) => item.trades > 0);

  const timeBucketBreakdown = (['opening-drive', 'midday', 'close', 'pre-open', 'after-hours'] as const)
    .map((bucket) => {
      const stats = timeBucketMap.get(bucket) || createStats();
      return {
        bucket,
        ...finalizeStats(stats),
      };
    })
    .filter((item) => item.trades > 0)
    .sort((a, b) => {
      const scoreA = a.expectancy ?? Number.NEGATIVE_INFINITY;
      const scoreB = b.expectancy ?? Number.NEGATIVE_INFINITY;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return b.trades - a.trades;
    });

  const regimeBreakdown = (['trend-up', 'trend-down', 'rotation', 'range', 'high-volatility', 'unknown'] as const)
    .map((regime) => {
      const stats = regimeMap.get(regime) || createStats();
      return {
        regime,
        ...finalizeStats(stats),
      };
    })
    .filter((item) => item.trades > 0)
    .sort((a, b) => {
      const scoreA = a.expectancy ?? Number.NEGATIVE_INFINITY;
      const scoreB = b.expectancy ?? Number.NEGATIVE_INFINITY;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return b.trades - a.trades;
    });

  const mistakeBreakdown = [...mistakeMap.entries()]
    .map(([tag, trades]) => ({ tag, trades }))
    .sort((a, b) => b.trades - a.trades)
    .slice(0, 5);

  const emotionBreakdown = [...emotionMap.entries()]
    .map(([tag, trades]) => ({ tag, trades }))
    .sort((a, b) => b.trades - a.trades)
    .slice(0, 5);

  const eligibleSetups = setupBreakdown.filter((item) => item.closedTrades >= PERFORMANCE_MIN_SAMPLE);
  const trustedSetups = eligibleSetups.filter((item) => (item.expectancy ?? Number.NEGATIVE_INFINITY) > 0);
  const trustedRegimes = regimeBreakdown
    .filter((item) => item.closedTrades >= PERFORMANCE_MIN_SAMPLE)
    .filter((item) => (item.expectancy ?? Number.NEGATIVE_INFINITY) > 0);
  const trustedTimeBuckets = timeBucketBreakdown
    .filter((item) => item.closedTrades >= BUCKET_MIN_SAMPLE)
    .filter((item) => (item.expectancy ?? Number.NEGATIVE_INFINITY) > 0);
  const bestSetup = trustedSetups[0] || null;
  const bestRegime = trustedRegimes[0] || null;
  const bestTimeBucket = trustedTimeBuckets[0] || null;
  const candidateSetup = eligibleSetups[0] || null;
  const candidateRegime = regimeBreakdown.filter((item) => item.closedTrades >= PERFORMANCE_MIN_SAMPLE)[0] || null;
  const candidateTimeBucket = timeBucketBreakdown.filter((item) => item.closedTrades >= BUCKET_MIN_SAMPLE)[0] || null;
  const worstSetup = setupBreakdown
    .filter((item) => item.closedTrades >= PERFORMANCE_MIN_SAMPLE && (item.expectancy ?? Number.POSITIVE_INFINITY) < 0)
    .slice()
    .sort((a, b) => {
      const scoreA = a.expectancy ?? Number.POSITIVE_INFINITY;
      const scoreB = b.expectancy ?? Number.POSITIVE_INFINITY;
      if (scoreA !== scoreB) return scoreA - scoreB;
      return b.trades - a.trades;
    })[0] || null;
  const worstRegime = regimeBreakdown
    .filter((item) => item.closedTrades >= PERFORMANCE_MIN_SAMPLE && (item.expectancy ?? Number.POSITIVE_INFINITY) < 0)
    .slice()
    .sort((a, b) => {
      const scoreA = a.expectancy ?? Number.POSITIVE_INFINITY;
      const scoreB = b.expectancy ?? Number.POSITIVE_INFINITY;
      if (scoreA !== scoreB) return scoreA - scoreB;
      return b.trades - a.trades;
    })[0] || null;
  const worstTimeBucket = timeBucketBreakdown
    .filter((item) => item.closedTrades >= BUCKET_MIN_SAMPLE && (item.expectancy ?? Number.POSITIVE_INFINITY) < 0)
    .slice()
    .sort((a, b) => {
      const scoreA = a.expectancy ?? Number.POSITIVE_INFINITY;
      const scoreB = b.expectancy ?? Number.POSITIVE_INFINITY;
      if (scoreA !== scoreB) return scoreA - scoreB;
      return b.trades - a.trades;
    })[0] || null;

  const coachingView = (() => {
    const evidence = [
      bestSetup ? `Best setup: ${buildPerformanceLabel('setup', bestSetup.setup, bestSetup)}` : null,
      bestRegime ? `Best regime: ${buildPerformanceLabel('regime', bestRegime.regime, bestRegime)}` : null,
      bestTimeBucket ? `Best time: ${buildPerformanceLabel('time', bestTimeBucket.bucket, bestTimeBucket)}` : null,
    ].filter((item): item is string => Boolean(item));
    if (evidence.length === 0 && candidateSetup) {
      evidence.push(`Closest setup to an edge: ${buildPerformanceLabel('setup', candidateSetup.setup, candidateSetup)}`);
    }

    const trust = [
      bestSetup ? `${bestSetup.setup} is the cleanest repeatable setup so far.` : candidateSetup ? `${candidateSetup.setup} has sample size, but not enough positive expectancy to trust yet.` : 'No setup has enough closed trades yet to trust it heavily.',
      bestRegime ? `${bestRegime.regime} regime is where the journal currently pays best.` : candidateRegime ? `${candidateRegime.regime} has sample size, but it still needs positive expectancy.` : 'No regime has a reliable edge yet; keep the context filter loose.',
      bestTimeBucket ? `${bestTimeBucket.bucket} is your strongest time window.` : candidateTimeBucket ? `${candidateTimeBucket.bucket} has sample size, but it still needs a positive edge.` : 'Time-of-day edge is still too thin to lean on.',
    ];

    const avoid = [
      worstSetup ? `${worstSetup.setup} is the weakest setup pocket${worstSetup.expectancy != null ? ` at ${formatPnl(worstSetup.expectancy)} expectancy` : ''}.` : 'No setup is weak enough yet to blacklist.',
      worstRegime ? `${worstRegime.regime} is the regime most likely to hurt you${worstRegime.expectancy != null ? ` at ${formatPnl(worstRegime.expectancy)} expectancy` : ''}.` : 'No regime has enough evidence to avoid outright.',
      worstTimeBucket ? `${worstTimeBucket.bucket} is the weakest time window${worstTimeBucket.expectancy != null ? ` at ${formatPnl(worstTimeBucket.expectancy)} expectancy` : ''}.` : 'No time window has enough evidence to fade completely.',
    ];

    const headline = bestSetup && bestRegime && bestTimeBucket
      ? `Trust ${bestSetup.setup} inside ${bestRegime.regime} conditions, especially during ${bestTimeBucket.bucket}.`
      : bestSetup
        ? `Trust ${bestSetup.setup} first, then demand the market context that keeps it profitable.`
        : candidateSetup
          ? `No setup has earned trust yet; ${candidateSetup.setup} is the closest current candidate.`
        : 'The journal is still building evidence. Keep size small until one setup, regime, and time window prove themselves.';

    return { headline, trust, avoid, evidence };
  })();

  return {
    generatedAt: new Date().toISOString(),
    total: entries.length,
    winRate,
    expectancy: avgClosedPnl,
    avgWinner,
    avgLoser,
    payoffRatio,
    openCount,
    closedCount: closed.length,
    avgClosedPnl,
    currentContext: {
      sessionBucket: currentContext.sessionBucket,
      regimeTag: currentContext.regimeTag,
    },
    setupBreakdown,
    sideBreakdown,
    timeBucketBreakdown,
    regimeBreakdown,
    mistakeBreakdown,
    emotionBreakdown,
    coachingView,
    entries: entries.slice(0, 8),
    summary: entries.length > 0
      ? `Journal holds ${entries.length} trade record${entries.length === 1 ? '' : 's'} with ${winRate ?? 'N/A'}% win rate, ${avgClosedPnl != null ? `${avgClosedPnl >= 0 ? '+' : ''}${avgClosedPnl}% expectancy` : 'no expectancy yet'}${avgWinner != null ? `, avg winner ${formatPnl(avgWinner)}` : ''}${avgLoser != null ? `, avg loser ${formatPnl(avgLoser)}` : ''}.`
      : 'No journal entries yet. Start logging trades to build a feedback loop.',
  };
}
