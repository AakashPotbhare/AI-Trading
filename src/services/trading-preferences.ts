export type TradingRiskMode = 'conservative' | 'balanced' | 'aggressive';
export type AlertSensitivity = 'high-only' | 'balanced' | 'all';

export interface TradingPreferences {
  riskMode: TradingRiskMode;
  alertSensitivity: AlertSensitivity;
  enableBreakoutAlerts: boolean;
  enableReclaimAlerts: boolean;
  enableRiskOffAlerts: boolean;
  preferWatchlistNames: boolean;
}

export interface TradingPreferencesSnapshot {
  generatedAt: string;
  summary: string;
  preferences: TradingPreferences;
}

const STORAGE_KEY = 'wm-india-trading-preferences-v1';
export const TRADING_PREFERENCES_EVENT = 'wm-india-trading-preferences-changed';

const DEFAULTS: TradingPreferences = {
  riskMode: 'balanced',
  alertSensitivity: 'balanced',
  enableBreakoutAlerts: true,
  enableReclaimAlerts: true,
  enableRiskOffAlerts: true,
  preferWatchlistNames: true,
};

function safeParse(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function coerce(value: unknown): TradingPreferences {
  if (!value || typeof value !== 'object') return DEFAULTS;
  const obj = value as Record<string, unknown>;
  return {
    riskMode: obj.riskMode === 'conservative' || obj.riskMode === 'aggressive' ? obj.riskMode : 'balanced',
    alertSensitivity: obj.alertSensitivity === 'high-only' || obj.alertSensitivity === 'all' ? obj.alertSensitivity : 'balanced',
    enableBreakoutAlerts: obj.enableBreakoutAlerts !== false,
    enableReclaimAlerts: obj.enableReclaimAlerts !== false,
    enableRiskOffAlerts: obj.enableRiskOffAlerts !== false,
    preferWatchlistNames: obj.preferWatchlistNames !== false,
  };
}

export function getTradingPreferences(): TradingPreferences {
  return coerce(safeParse(localStorage.getItem(STORAGE_KEY)));
}

export function setTradingPreferences(next: TradingPreferences): void {
  const cleaned = coerce(next);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
  window.dispatchEvent(new CustomEvent(TRADING_PREFERENCES_EVENT, { detail: { preferences: cleaned } }));
}

export function buildTradingPreferencesSnapshot(): TradingPreferencesSnapshot {
  const preferences = getTradingPreferences();
  return {
    generatedAt: new Date().toISOString(),
    preferences,
    summary: `${preferences.riskMode} risk mode with ${preferences.alertSensitivity} alert sensitivity${preferences.preferWatchlistNames ? ' and watchlist preference boost enabled' : ''}.`,
  };
}
