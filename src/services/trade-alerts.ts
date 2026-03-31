import type { IndiaMarketPulseQuote } from '@/services/india-market-pulse';
import type { ChartStructure } from '@/services/chart-structures';
import type { IntradayStructure } from '@/services/intraday-structures';
import type { MarketRegimeSnapshot } from '@/services/market-regime';
import type { TradeIdeaSnapshot } from '@/services/trade-ideas';
import type { TradingPreferences } from '@/services/trading-preferences';
import type { SectorRotationSnapshot } from '@/services/sector-rotation';
import type { IndiaMarketCalendarSnapshot } from '@/services/india-market-calendar';
import { getSectorRotationItem, sectorStanceWeight } from '@/services/sector-rotation';

export type TradeAlertSeverity = 'high' | 'medium';

export interface TradeAlert {
  id: string;
  symbol: string;
  sector: string | null;
  title: string;
  message: string;
  severity: TradeAlertSeverity;
  category: 'breakout' | 'reclaim' | 'risk-off' | 'regime';
  confidence: number;
  priority: number;
  createdAt: string;
}

export interface TradeAlertSnapshot {
  generatedAt: string;
  summary: string;
  alerts: TradeAlert[];
}

interface TradeAlertDedupeEntry {
  ts: number;
  fingerprint: string;
}

const DEDUPE_KEY = 'wm-india-trade-alert-dedupe-v1';
const DEDUPE_WINDOW_MS = 30 * 60 * 1000;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function loadDedupe(): Record<string, TradeAlertDedupeEntry> {
  try {
    const raw = JSON.parse(localStorage.getItem(DEDUPE_KEY) || '{}') as Record<string, unknown>;
    const out: Record<string, TradeAlertDedupeEntry> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (typeof value === 'number') {
        out[key] = { ts: value, fingerprint: '' };
        continue;
      }
      if (value && typeof value === 'object') {
        const entry = value as { ts?: unknown; fingerprint?: unknown };
        const ts = typeof entry.ts === 'number' ? entry.ts : 0;
        const fingerprint = typeof entry.fingerprint === 'string' ? entry.fingerprint : '';
        if (ts > 0) out[key] = { ts, fingerprint };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveDedupe(entries: Record<string, TradeAlertDedupeEntry>): void {
  try {
    localStorage.setItem(DEDUPE_KEY, JSON.stringify(entries));
  } catch {
    // ignore
  }
}

function showToast(message: string): void {
  document.querySelector('.toast-notification')?.remove();
  const el = document.createElement('div');
  el.className = 'toast-notification';
  el.textContent = message;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('visible'));
  setTimeout(() => {
    el.classList.remove('visible');
    setTimeout(() => el.remove(), 300);
  }, 3200);
}

function quoteFor(symbol: string, pulse: IndiaMarketPulseQuote[]): IndiaMarketPulseQuote | null {
  return pulse.find((item) => item.symbol === symbol) || null;
}

function sectorLabelFor(symbol: string, ideas: TradeIdeaSnapshot | null): string | null {
  return ideas?.ideas.find((idea) => idea.symbols.includes(symbol))?.sector || null;
}

function sectorAdjustment(sectorRotation: SectorRotationSnapshot | null, sector: string | null): number {
  const item = getSectorRotationItem(sectorRotation, sector);
  if (!item) return 0;
  const score = item.leadershipScore / 5 + sectorStanceWeight(item.stance);
  return Number(clamp(score, -1.25, 1.45).toFixed(2));
}

function buildConfidence(
  severity: TradeAlertSeverity,
  category: TradeAlert['category'],
  sectorBoost: number,
  regime: MarketRegimeSnapshot | null,
): number {
  const base = severity === 'high' ? 66 : 54;
  const categoryBoost = category === 'regime'
    ? 8
    : category === 'risk-off'
      ? 7
      : category === 'breakout'
        ? 5
        : 2;
  const regimePenalty = regime?.state === 'high-volatility' && category === 'reclaim'
    ? -6
    : regime?.state === 'trend-down' && category === 'breakout'
      ? -4
      : 0;
  return Math.round(clamp(base + categoryBoost + sectorBoost * 6 + regimePenalty, 28, 96));
}

function buildPriority(
  severity: TradeAlertSeverity,
  category: TradeAlert['category'],
  confidence: number,
  sectorBoost: number,
  regime: MarketRegimeSnapshot | null,
): number {
  const base = severity === 'high' ? 4.1 : 3;
  const categoryBoost = category === 'regime'
    ? 0.95
    : category === 'risk-off'
      ? 0.8
      : category === 'breakout'
        ? 0.65
        : 0.25;
  const regimePenalty = regime?.state === 'high-volatility' && category === 'reclaim'
    ? -0.3
    : regime?.state === 'trend-down' && category === 'breakout'
      ? -0.25
      : 0;
  return Number(clamp(base + (confidence / 18) + categoryBoost + sectorBoost + regimePenalty, 0, 10).toFixed(2));
}

function fingerprint(alert: TradeAlert): string {
  return [
    alert.symbol,
    alert.sector || 'na',
    alert.category,
    alert.severity,
    alert.title,
    alert.message,
    Math.round(alert.confidence),
  ].join('|');
}

function buildAlert(
  symbol: string,
  title: string,
  message: string,
  severity: TradeAlertSeverity,
  category: TradeAlert['category'],
  createdAt: string,
  ideas: TradeIdeaSnapshot | null,
  sectors: SectorRotationSnapshot | null,
  regime: MarketRegimeSnapshot | null,
): TradeAlert {
  const sector = sectorLabelFor(symbol, ideas);
  const sectorBoost = sectorAdjustment(sectors, sector);
  const confidence = buildConfidence(severity, category, sectorBoost, regime);
  const priority = buildPriority(severity, category, confidence, sectorBoost, regime);
  return {
    id: `${symbol}-${category}`,
    symbol,
    sector,
    title,
    message,
    severity,
    category,
    confidence,
    priority,
    createdAt,
  };
}

function passesSensitivity(alert: TradeAlert, preferences: TradingPreferences | null): boolean {
  switch (preferences?.alertSensitivity) {
    case 'high-only':
      return alert.severity === 'high' && alert.priority >= 7 && alert.confidence >= 62;
    case 'balanced':
      return alert.priority >= 5.4 || (alert.severity === 'high' && alert.confidence >= 58);
    default:
      return alert.priority >= 4.2 || alert.confidence >= 50;
  }
}

function selectAlerts(alerts: TradeAlert[], preferences: TradingPreferences | null): TradeAlert[] {
  const ranked = [...alerts].sort((a, b) => b.priority - a.priority || b.confidence - a.confidence);
  if (preferences?.alertSensitivity === 'high-only') {
    return ranked.filter((alert) => passesSensitivity(alert, preferences)).slice(0, 5);
  }
  if (preferences?.alertSensitivity === 'balanced') {
    const selected: TradeAlert[] = [];
    const sectorCounts = new Map<string, number>();
    for (const alert of ranked) {
      if (!passesSensitivity(alert, preferences)) continue;
      const key = alert.sector || alert.symbol;
      const count = sectorCounts.get(key) || 0;
      if (alert.category !== 'regime' && alert.category !== 'risk-off' && count >= 1) continue;
      sectorCounts.set(key, count + 1);
      selected.push(alert);
      if (selected.length >= 6) break;
    }
    return selected;
  }
  return ranked.filter((alert) => passesSensitivity(alert, preferences)).slice(0, 8);
}

export function buildTradeAlertSnapshot(
  pulse: IndiaMarketPulseQuote[],
  structures: Map<string, ChartStructure> = new Map(),
  intradayStructures: Map<string, IntradayStructure> = new Map(),
  regime: MarketRegimeSnapshot | null = null,
  ideas: TradeIdeaSnapshot | null = null,
  sectors: SectorRotationSnapshot | null = null,
  preferences: TradingPreferences | null = null,
  calendar: IndiaMarketCalendarSnapshot | null = null,
): TradeAlertSnapshot {
  const alerts: TradeAlert[] = [];
  const now = new Date().toISOString();
  const enableBreakout = preferences?.enableBreakoutAlerts !== false;
  const enableReclaim = preferences?.enableReclaimAlerts !== false;
  const enableRiskOff = preferences?.enableRiskOffAlerts !== false;

  if (enableRiskOff && (regime?.state === 'high-volatility' || regime?.state === 'trend-down')) {
    alerts.push(buildAlert(
      '^NSEI',
      'Defensive Regime Active',
      regime.playbook,
      'high',
      'regime',
      now,
      ideas,
      sectors,
      regime,
    ));
  }

  if (calendar?.marketStatus === 'holiday') {
    alerts.push(buildAlert(
      '^NSEI',
      'NSE Holiday Context',
      calendar.holidayLabel || 'Exchange holiday in India. Treat offshore noise as prep, not execution.',
      'medium',
      'regime',
      now,
      ideas,
      sectors,
      regime,
    ));
  } else if (calendar && (calendar.marketStatus === 'pre-open' || calendar.marketStatus === 'closing' || calendar.marketStatus === 'post-close')) {
    alerts.push(buildAlert(
      '^NSEI',
      `India Session: ${calendar.marketStatusLabel}`,
      calendar.eventHeadline,
      calendar.marketStatus === 'pre-open' ? 'high' : 'medium',
      'regime',
      now,
      ideas,
      sectors,
      regime,
    ));
  } else if (calendar?.events.some((item) => item.priority === 'high' && (item.status === 'active' || item.status === 'today'))) {
    const leadEvent = calendar.events.find((item) => item.priority === 'high' && (item.status === 'active' || item.status === 'today')) || null;
    if (leadEvent) {
      alerts.push(buildAlert(
        '^NSEI',
        `${leadEvent.title} In Focus`,
        leadEvent.note,
        'medium',
        'regime',
        now,
        ideas,
        sectors,
        regime,
      ));
    }
  }

  for (const [symbol, intraday] of intradayStructures.entries()) {
    const quote = quoteFor(symbol, pulse);
    const structure = structures.get(symbol);
    const idea = ideas?.ideas.find((item) => item.symbols.includes(symbol));
    const display = quote?.display || symbol.replace(/\.NS$/, '');
    const sectorSuffix = idea?.sector ? ` and sector support from ${idea.sector}` : '';

    if (enableBreakout && intraday.openingRangeBreakout && intraday.aboveVwap && structure?.breakoutState !== 'breakdown') {
      alerts.push(buildAlert(
        symbol,
        `${display} ORB Breakout`,
        `${display} is above VWAP and pushing through the opening range${sectorSuffix}.`,
        'high',
        'breakout',
        now,
        ideas,
        sectors,
        regime,
      ));
    } else if (enableReclaim && intraday.reclaimedPriorHigh && intraday.aboveVwap) {
      alerts.push(buildAlert(
        symbol,
        `${display} Prior-Day High Reclaim`,
        `${display} reclaimed the prior-day high and is holding constructive session structure${sectorSuffix}.`,
        'medium',
        'reclaim',
        now,
        ideas,
        sectors,
        regime,
      ));
    } else if (enableRiskOff && (intraday.openingRangeBreakdown || intraday.lostPriorLow || structure?.breakoutState === 'breakdown')) {
      alerts.push(buildAlert(
        symbol,
        `${display} Risk-Off Trigger`,
        `${display} is losing key intraday support. Avoid forcing longs until structure repairs.`,
        'high',
        'risk-off',
        now,
        ideas,
        sectors,
        regime,
      ));
    }
  }

  const deduped = new Map<string, TradeAlert>();
  for (const alert of alerts) {
    const key = `${alert.sector || alert.symbol}:${alert.category}`;
    const existing = deduped.get(key);
    if (!existing || alert.priority > existing.priority || (alert.priority === existing.priority && alert.confidence > existing.confidence)) {
      deduped.set(key, alert);
    }
  }

  const filtered = selectAlerts([...deduped.values()], preferences);
  const strongCount = filtered.filter((alert) => alert.priority >= 7).length;

  return {
    generatedAt: now,
    summary: filtered.length > 0
      ? strongCount > 0
        ? `${strongCount} high-conviction trade alert${strongCount === 1 ? '' : 's'} need attention.`
        : `${filtered.length} live trade alert${filtered.length === 1 ? '' : 's'} need attention.`
      : calendar?.marketStatus === 'holiday'
        ? 'India market is closed for a holiday. Use the session to prep, not force action.'
        : 'No fresh trade alerts right now. Wait for cleaner confirmation.',
    alerts: filtered,
  };
}

export function dispatchTradeAlertToasts(snapshot: TradeAlertSnapshot): void {
  const dedupe = loadDedupe();
  const now = Date.now();
  for (const [key, entry] of Object.entries(dedupe)) {
    if (now - entry.ts > DEDUPE_WINDOW_MS) delete dedupe[key];
  }

  let changed = false;
  for (const alert of snapshot.alerts) {
    if (alert.severity !== 'high' && alert.priority < 6.2) continue;
    const key = alert.id;
    const nextFingerprint = fingerprint(alert);
    const existing = dedupe[key];
    if (existing && now - existing.ts <= DEDUPE_WINDOW_MS && existing.fingerprint === nextFingerprint) continue;
    dedupe[key] = { ts: now, fingerprint: nextFingerprint };
    changed = true;
    showToast(`${alert.title}: ${alert.message}`);
  }

  if (changed) saveDedupe(dedupe);
}
