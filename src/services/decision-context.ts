import type { MarketRegimeState } from '@/services/market-regime';
import { getIndiaSessionBucket, type IndiaSessionBucket } from '@/config/india-trading';

export interface DecisionContextSnapshot {
  generatedAt: string;
  sessionBucket: IndiaSessionBucket;
  regimeTag: MarketRegimeState | 'unknown';
}

const STORAGE_KEY = 'wm-india-decision-context-v1';

function safeParse(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function coerce(value: unknown): DecisionContextSnapshot {
  if (!value || typeof value !== 'object') {
    return {
      generatedAt: new Date().toISOString(),
      sessionBucket: getIndiaSessionBucket(),
      regimeTag: 'unknown',
    };
  }
  const obj = value as Record<string, unknown>;
  const sessionBucket = obj.sessionBucket === 'pre-open' || obj.sessionBucket === 'opening-drive' || obj.sessionBucket === 'midday' || obj.sessionBucket === 'close' || obj.sessionBucket === 'after-hours'
    ? obj.sessionBucket
    : getIndiaSessionBucket();
  const regimeTag = obj.regimeTag === 'trend-up' || obj.regimeTag === 'trend-down' || obj.regimeTag === 'range' || obj.regimeTag === 'rotation' || obj.regimeTag === 'high-volatility'
    ? obj.regimeTag
    : 'unknown';
  const generatedAt = typeof obj.generatedAt === 'string' && obj.generatedAt ? obj.generatedAt : new Date().toISOString();
  return { generatedAt, sessionBucket, regimeTag };
}

export function getDecisionContextSnapshot(): DecisionContextSnapshot {
  return coerce(safeParse(localStorage.getItem(STORAGE_KEY)));
}

export function setDecisionContextSnapshot(next: Partial<DecisionContextSnapshot>): DecisionContextSnapshot {
  const current = getDecisionContextSnapshot();
  const merged = coerce({
    ...current,
    ...next,
    generatedAt: new Date().toISOString(),
  });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  return merged;
}
