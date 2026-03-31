/**
 * Paper Trading Journal Service
 * Stores trades in localStorage. Auto-calculates position sizing using Risk Settings.
 */

import { getRiskSettings, calculatePosition, formatRs } from '@/services/risk-calculator';

export interface PaperTrade {
  id: string;
  symbol: string;
  name: string;
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  slPoints: number;
  quantity: number;
  stopLoss: number;
  target: number;
  maxLoss: number;
  maxProfit: number;
  status: 'open' | 'closed';
  entryDate: string;   // ISO string
  exitPrice?: number;
  exitDate?: string;
  exitReason?: string;
  pnl?: number;        // Actual P&L in ₹
  patternName?: string;
  patternSignal?: 'bullish' | 'bearish' | 'neutral';
  notes?: string;
}

export interface PaperTradeStats {
  totalTrades: number;
  openTrades: number;
  closedTrades: number;
  wins: number;
  losses: number;
  winRate: number;        // 0–100
  totalPnl: number;
  avgProfit: number;
  avgLoss: number;
  bestTrade: PaperTrade | null;
  worstTrade: PaperTrade | null;
  dailyPnl: number;       // Today's P&L
  dailyLimitUsed: number; // % of daily loss limit consumed
  isBlocked: boolean;     // true if daily loss limit hit
  progressToTarget: number; // out of 50 trades
}

const STORAGE_KEY = 'wm-paper-trades-v1';
export const PAPER_TRADE_EVENT = 'wm-paper-trade-changed';

function saveTrades(trades: PaperTrade[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(trades));
  window.dispatchEvent(new CustomEvent(PAPER_TRADE_EVENT));
}

export function getPaperTrades(): PaperTrade[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as PaperTrade[];
  } catch {
    return [];
  }
}

export function getOpenTrades(): PaperTrade[] {
  return getPaperTrades().filter(t => t.status === 'open');
}

export function getClosedTrades(): PaperTrade[] {
  return getPaperTrades().filter(t => t.status === 'closed');
}

/** Auto-calculate position size and create a new paper trade */
export function createPaperTrade(params: {
  symbol: string;
  name?: string;
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  slPoints: number;
  patternName?: string;
  patternSignal?: PaperTrade['patternSignal'];
  notes?: string;
}): PaperTrade {
  const settings = getRiskSettings();
  const pos = calculatePosition(settings, params.slPoints);

  const sl = params.direction === 'BUY'
    ? params.entryPrice - params.slPoints
    : params.entryPrice + params.slPoints;

  const target = params.direction === 'BUY'
    ? params.entryPrice + pos.targetPoints
    : params.entryPrice - pos.targetPoints;

  const trade: PaperTrade = {
    id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    symbol: params.symbol.toUpperCase(),
    name: params.name || params.symbol,
    direction: params.direction,
    entryPrice: params.entryPrice,
    slPoints: params.slPoints,
    quantity: pos.quantity,
    stopLoss: Math.round(sl * 100) / 100,
    target: Math.round(target * 100) / 100,
    maxLoss: pos.maxLossRs,
    maxProfit: pos.maxProfitRs,
    status: 'open',
    entryDate: new Date().toISOString(),
    patternName: params.patternName,
    patternSignal: params.patternSignal,
    notes: params.notes,
  };

  const trades = getPaperTrades();
  trades.unshift(trade);
  saveTrades(trades);
  return trade;
}

/** Close an open paper trade and record outcome */
export function closePaperTrade(id: string, exitPrice: number, exitReason?: string): PaperTrade | null {
  const trades = getPaperTrades();
  const idx = trades.findIndex(t => t.id === id);
  if (idx < 0) return null;

  const trade = trades[idx];
  if (!trade) return null;
  if (trade.status === 'closed') return trade;

  const pnlPerShare = trade.direction === 'BUY'
    ? exitPrice - trade.entryPrice
    : trade.entryPrice - exitPrice;
  const pnl = Math.round(pnlPerShare * trade.quantity * 100) / 100;

  const updated: PaperTrade = {
    ...trade,
    status: 'closed',
    exitPrice,
    exitDate: new Date().toISOString(),
    exitReason: exitReason ?? 'Manual exit',
    pnl,
  };
  trades[idx] = updated;

  saveTrades(trades);
  return updated;
}

/** Delete a trade */
export function deletePaperTrade(id: string): void {
  const trades = getPaperTrades().filter(t => t.id !== id);
  saveTrades(trades);
}

/** Get today's P&L (closed trades today only) */
export function getTodaysPnl(): number {
  const today = new Date().toDateString();
  return getPaperTrades()
    .filter(t => t.status === 'closed' && t.exitDate && new Date(t.exitDate).toDateString() === today)
    .reduce((sum, t) => sum + (t.pnl ?? 0), 0);
}

/** Get daily loss limit from risk settings */
export function getDailyLossLimit(): number {
  const s = getRiskSettings();
  return s.totalCapital * s.tradingCapitalPct * s.dailyLossPct;
}

/** Check if user has hit daily loss limit */
export function isDailyLimitHit(): boolean {
  const todayPnl = getTodaysPnl();
  const limit = getDailyLossLimit();
  return todayPnl <= -limit;
}

/** Get comprehensive stats */
export function getPaperTradeStats(): PaperTradeStats {
  const all = getPaperTrades();
  const closed = all.filter(t => t.status === 'closed');
  const open = all.filter(t => t.status === 'open');

  const wins = closed.filter(t => (t.pnl ?? 0) > 0);
  const losses = closed.filter(t => (t.pnl ?? 0) <= 0);

  const totalPnl = closed.reduce((s, t) => s + (t.pnl ?? 0), 0);
  const avgProfit = wins.length > 0 ? wins.reduce((s, t) => s + (t.pnl ?? 0), 0) / wins.length : 0;
  const avgLoss = losses.length > 0 ? losses.reduce((s, t) => s + (t.pnl ?? 0), 0) / losses.length : 0;

  const bestTrade = closed.reduce<PaperTrade | null>((best, t) => {
    if (!best || (t.pnl ?? -Infinity) > (best.pnl ?? -Infinity)) return t;
    return best;
  }, null);

  const worstTrade = closed.reduce<PaperTrade | null>((worst, t) => {
    if (!worst || (t.pnl ?? Infinity) < (worst.pnl ?? Infinity)) return t;
    return worst;
  }, null);

  const dailyPnl = getTodaysPnl();
  const dailyLimit = getDailyLossLimit();
  const dailyLimitUsed = dailyLimit > 0 ? Math.min(100, Math.round((-dailyPnl / dailyLimit) * 100)) : 0;

  return {
    totalTrades: closed.length,
    openTrades: open.length,
    closedTrades: closed.length,
    wins: wins.length,
    losses: losses.length,
    winRate: closed.length > 0 ? Math.round((wins.length / closed.length) * 100) : 0,
    totalPnl,
    avgProfit,
    avgLoss,
    bestTrade,
    worstTrade,
    dailyPnl,
    dailyLimitUsed,
    isBlocked: isDailyLimitHit(),
    progressToTarget: closed.length,
  };
}

/** Monthly performance summary */
export interface MonthlyStats {
  month: string;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnl: number;
  bestPattern: string | null;
}

export function getMonthlyStats(): MonthlyStats {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const monthTrades = getPaperTrades().filter(
    t => t.status === 'closed' && t.exitDate && t.exitDate >= monthStart
  );

  const wins = monthTrades.filter(t => (t.pnl ?? 0) > 0);
  const losses = monthTrades.filter(t => (t.pnl ?? 0) <= 0);
  const netPnl = monthTrades.reduce((s, t) => s + (t.pnl ?? 0), 0);

  // Best pattern (most wins)
  const patternWins: Record<string, number> = {};
  for (const t of wins) {
    if (t.patternName) patternWins[t.patternName] = (patternWins[t.patternName] ?? 0) + 1;
  }
  const bestPattern = Object.entries(patternWins).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  return {
    month: now.toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
    trades: monthTrades.length,
    wins: wins.length,
    losses: losses.length,
    winRate: monthTrades.length > 0 ? Math.round((wins.length / monthTrades.length) * 100) : 0,
    netPnl,
    bestPattern,
  };
}

/** Formatted helper for display */
export { formatRs };
