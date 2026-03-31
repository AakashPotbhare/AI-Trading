export interface RiskSettings {
  totalCapital: number;       // e.g. 100000
  tradingCapitalPct: number;  // e.g. 0.5  (50%)
  dailyLossPct: number;       // e.g. 0.02 (2%)
  riskRewardRatio: number;    // e.g. 3    (1:3)
}

export interface PositionSizeResult {
  tradingCapital: number;
  backupCapital: number;
  dailyMaxLoss: number;
  quantity: number;
  slPoints: number;
  targetPoints: number;
  maxLossRs: number;
  maxProfitRs: number;
  monthlyProjection: {
    winDays: number;
    lossDays: number;
    totalDays: number;
    grossProfit: number;
    grossLoss: number;
    netProfit: number;
    returnPct: number;
  };
}

export const RISK_SETTINGS_KEY = 'wm-risk-settings-v1';
export const RISK_SETTINGS_EVENT = 'wm-risk-settings-changed';

const DEFAULTS: RiskSettings = {
  totalCapital: 100000,
  tradingCapitalPct: 0.5,
  dailyLossPct: 0.02,
  riskRewardRatio: 3,
};

export function getRiskSettings(): RiskSettings {
  try {
    const raw = localStorage.getItem(RISK_SETTINGS_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<RiskSettings>;
    return {
      totalCapital: Number(parsed.totalCapital) > 0 ? Number(parsed.totalCapital) : DEFAULTS.totalCapital,
      tradingCapitalPct: Number(parsed.tradingCapitalPct) > 0 ? Number(parsed.tradingCapitalPct) : DEFAULTS.tradingCapitalPct,
      dailyLossPct: Number(parsed.dailyLossPct) > 0 ? Number(parsed.dailyLossPct) : DEFAULTS.dailyLossPct,
      riskRewardRatio: Number(parsed.riskRewardRatio) > 0 ? Number(parsed.riskRewardRatio) : DEFAULTS.riskRewardRatio,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function setRiskSettings(settings: RiskSettings): void {
  localStorage.setItem(RISK_SETTINGS_KEY, JSON.stringify(settings));
  window.dispatchEvent(new CustomEvent(RISK_SETTINGS_EVENT, { detail: settings }));
}

export function calculatePosition(settings: RiskSettings, slPoints: number): PositionSizeResult {
  const tradingCapital = settings.totalCapital * settings.tradingCapitalPct;
  const backupCapital = settings.totalCapital - tradingCapital;
  const dailyMaxLoss = tradingCapital * settings.dailyLossPct;
  const quantity = slPoints > 0 ? Math.floor(dailyMaxLoss / slPoints) : 0;
  const targetPoints = slPoints * settings.riskRewardRatio;
  const maxLossRs = quantity * slPoints;
  const maxProfitRs = quantity * targetPoints;

  // Monthly projection assuming 50% win rate (15 win, 15 loss days in 30)
  const winDays = 15;
  const lossDays = 15;
  const totalDays = 30;
  const grossProfit = winDays * maxProfitRs;
  const grossLoss = lossDays * maxLossRs;
  const netProfit = grossProfit - grossLoss;
  const returnPct = settings.totalCapital > 0 ? (netProfit / settings.totalCapital) * 100 : 0;

  return {
    tradingCapital,
    backupCapital,
    dailyMaxLoss,
    quantity,
    slPoints,
    targetPoints,
    maxLossRs,
    maxProfitRs,
    monthlyProjection: { winDays, lossDays, totalDays, grossProfit, grossLoss, netProfit, returnPct },
  };
}

export function formatRs(value: number): string {
  if (value >= 100000) return `\u20B9${(value / 100000).toFixed(2)} lakh`;
  if (value >= 1000) return `\u20B9${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  return `\u20B9${value.toFixed(2)}`;
}
