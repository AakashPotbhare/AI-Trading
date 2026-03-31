import { Panel } from './Panel';
import { escapeHtml } from '@/utils/sanitize';
import type { FinanceMorningCockpitSnapshot } from '@/services/finance-morning-cockpit';
import type { IndiaMarketCalendarSnapshot } from '@/services/india-market-calendar';
import type { MarketRegimeSnapshot } from '@/services/market-regime';
import type { RiskControlsSnapshot } from '@/services/risk-controls';
import type { OpportunityPrioritySnapshot } from '@/services/opportunity-priority';
import type { IntradayOpportunitySnapshot } from '@/services/intraday-opportunities';
import type { PortfolioGuidanceItem } from '@/services/portfolio-advisor';
import { addPortfolioHolding, removePortfolioHolding, PORTFOLIO_EVENT } from '@/services/portfolio-advisor';
import type { TradingPreferencesSnapshot } from '@/services/trading-preferences';
import { getRiskSettings, setRiskSettings, RISK_SETTINGS_EVENT, formatRs } from '@/services/risk-calculator';
import {
  createPaperTrade,
  closePaperTrade,
  getOpenTrades,
  getClosedTrades,
  getPaperTradeStats,
  PAPER_TRADE_EVENT,
} from '@/services/paper-trading';
import { analyzeStockPattern, type PatternResult } from '@/services/candlestick-patterns';
import type { IndiaMarketPulseQuote } from '@/services/india-market-pulse';

type CopilotTab = 'aaj' | 'setups' | 'portfolio' | 'practice' | 'settings';

interface CopilotRenderState {
  morningCockpit: FinanceMorningCockpitSnapshot | null;
  calendar: IndiaMarketCalendarSnapshot | null;
  regime: MarketRegimeSnapshot | null;
  riskControls: RiskControlsSnapshot | null;
  opportunityPriority: OpportunityPrioritySnapshot | null;
  intraday: IntradayOpportunitySnapshot | null;
  portfolio: PortfolioGuidanceItem[];
  preferences: TradingPreferencesSnapshot | null;
  pulse: IndiaMarketPulseQuote[];
}

const ACTIVE_TAB_KEY = 'wm-india-copilot-active-tab-v1';
const POPULAR_STOCKS = ['RELIANCE.NS', 'HDFCBANK.NS', 'TCS.NS', 'INFY.NS', 'SBIN.NS', 'ICICIBANK.NS'];

function readTab(): CopilotTab {
  const raw = localStorage.getItem(ACTIVE_TAB_KEY);
  return raw === 'setups' || raw === 'portfolio' || raw === 'practice' || raw === 'settings' ? raw : 'aaj';
}

function writeTab(tab: CopilotTab): void {
  localStorage.setItem(ACTIVE_TAB_KEY, tab);
}

function formatMoney(value: number | null | undefined, digits = 0): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'N/A';
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
}

function formatSigned(value: number | null | undefined, digits = 1): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'N/A';
  return `${value >= 0 ? '+' : ''}${value.toFixed(digits)}%`;
}

function fuelTone(used: number): string {
  if (used >= 100) return '#ff4757';
  if (used >= 75) return '#ff7f50';
  if (used >= 50) return '#ffa502';
  return '#00c48c';
}

function signalTone(text: string): string {
  const normalized = text.toLowerCase();
  if (normalized.includes('buy') || normalized.includes('bull')) return '#00c48c';
  if (normalized.includes('watch') || normalized.includes('wait') || normalized.includes('hold')) return '#ffa502';
  return '#ff4757';
}

function agreementDots(confidence: number, filledTone = '#00c48c'): string {
  const count = confidence >= 70 ? 3 : confidence >= 50 ? 2 : confidence >= 30 ? 1 : 0;
  return `<span style="display:inline-flex;gap:4px;align-items:center">${[0, 1, 2].map((idx) => `<span style="width:8px;height:8px;border-radius:999px;background:${idx < count ? filledTone : 'rgba(255,255,255,0.14)'}"></span>`).join('')}</span>`;
}

function scoreDots(score: number): string {
  const normalized = Math.max(0, Math.min(10, Math.round(score / 10)));
  return `<div style="display:flex;gap:4px">${Array.from({ length: 10 }, (_, idx) => `<span style="width:8px;height:8px;border-radius:999px;background:${idx < normalized ? '#00c48c' : 'rgba(255,255,255,0.12)'}"></span>`).join('')}</div>`;
}

function tvSymbol(raw: string): string {
  if (raw === '^NSEI') return 'NSE:NIFTY';
  if (raw === '^NSEBANK') return 'NSE:BANKNIFTY';
  if (raw.endsWith('.NS')) return `NSE:${raw.slice(0, -3)}`;
  return raw;
}

function tvUrl(raw: string): string {
  return `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(tvSymbol(raw))}`;
}

export class IndiaTradingCopilotPanel extends Panel {
  private state: CopilotRenderState = {
    morningCockpit: null,
    calendar: null,
    regime: null,
    riskControls: null,
    opportunityPriority: null,
    intraday: null,
    portfolio: [],
    preferences: null,
    pulse: [],
  };
  private activeTab: CopilotTab = readTab();
  private setupSearch = '';
  private patternLoading = false;
  private patternResult: PatternResult | null = null;
  private aiExpanded = new Set<string>();
  private expandedPortfolio = new Set<string>();
  private showPracticeForm = false;

  constructor() {
    super({ id: 'india-trading-copilot', title: 'India Trading Copilot', defaultRowSpan: 4, className: 'panel-wide' });
    this.header.style.display = 'none';
    this.element.style.padding = '0';
    this.content.addEventListener('click', this.handleClick.bind(this));
    this.content.addEventListener('input', this.handleInput.bind(this));
    window.addEventListener(PAPER_TRADE_EVENT, () => this.renderApp());
    window.addEventListener(RISK_SETTINGS_EVENT, () => this.renderApp());
    window.addEventListener(PORTFOLIO_EVENT, () => this.renderApp());
    this.renderApp();
  }

  public renderHomeState(next: Partial<CopilotRenderState>): void {
    this.state = { ...this.state, ...next };
    this.renderApp();
  }

  private handleInput(event: Event): void {
    const target = event.target as HTMLInputElement | HTMLTextAreaElement | null;
    if (!target) return;
    if (target.id === 'copilot-setup-search') {
      this.setupSearch = target.value.toUpperCase();
    }
  }

  private handleClick(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const tab = target.closest<HTMLElement>('[data-tab]')?.dataset['tab'] as CopilotTab | undefined;
    if (tab) {
      this.activeTab = tab;
      writeTab(tab);
      this.renderApp();
      return;
    }

    const quickSymbol = target.closest<HTMLElement>('[data-quick-symbol]')?.dataset['quickSymbol'];
    if (quickSymbol) {
      this.setupSearch = quickSymbol;
      void this.runPatternSearch(quickSymbol);
      return;
    }

    if (target.closest('[data-run-search]')) {
      void this.runPatternSearch(this.setupSearch);
      return;
    }

    const aiKey = target.closest<HTMLElement>('[data-ai-expand]')?.dataset['aiExpand'];
    if (aiKey) {
      if (this.aiExpanded.has(aiKey)) this.aiExpanded.delete(aiKey);
      else this.aiExpanded.add(aiKey);
      this.renderApp();
      return;
    }

    const portfolioKey = target.closest<HTMLElement>('[data-portfolio-expand]')?.dataset['portfolioExpand'];
    if (portfolioKey) {
      if (this.expandedPortfolio.has(portfolioKey)) this.expandedPortfolio.delete(portfolioKey);
      else this.expandedPortfolio.add(portfolioKey);
      this.renderApp();
      return;
    }

    if (target.closest('[data-practice-form-toggle]')) {
      this.showPracticeForm = !this.showPracticeForm;
      this.renderApp();
      return;
    }

    if (target.closest('[data-add-portfolio]')) {
      const symbol = (this.content.querySelector('#copilot-portfolio-symbol') as HTMLInputElement | null)?.value.trim().toUpperCase();
      const qty = Number((this.content.querySelector('#copilot-portfolio-qty') as HTMLInputElement | null)?.value || 0);
      const avg = Number((this.content.querySelector('#copilot-portfolio-avg') as HTMLInputElement | null)?.value || 0);
      if (!symbol || !qty || !avg) return;
      addPortfolioHolding({ symbol, name: symbol.replace('.NS', ''), quantity: qty, averagePrice: avg, horizon: 'swing', conviction: 'medium' });
      return;
    }

    const removeSymbol = target.closest<HTMLElement>('[data-remove-portfolio]')?.dataset['removePortfolio'];
    if (removeSymbol) {
      removePortfolioHolding(removeSymbol);
      return;
    }

    const practiceSymbol = target.closest<HTMLElement>('[data-practice-symbol]')?.dataset['practiceSymbol'];
    if (practiceSymbol) {
      const item = this.findTradeCandidate(practiceSymbol);
      if (!item) return;
      createPaperTrade({
        symbol: item.symbol,
        name: item.title || item.name || item.symbol,
        direction: 'BUY',
        entryPrice: item.entry ?? item.price ?? 0,
        slPoints: Math.max(1, Math.abs((item.entry ?? item.price ?? 0) - (item.stop ?? item.stopLevel ?? 0))),
        notes: item.note,
      });
      return;
    }

    if (target.closest('[data-save-practice]')) {
      const symbol = (this.content.querySelector('#copilot-practice-symbol') as HTMLInputElement | null)?.value.trim().toUpperCase();
      const direction = ((this.content.querySelector('#copilot-practice-direction') as HTMLSelectElement | null)?.value || 'BUY') as 'BUY' | 'SELL';
      const entry = Number((this.content.querySelector('#copilot-practice-entry') as HTMLInputElement | null)?.value || 0);
      const stop = Number((this.content.querySelector('#copilot-practice-stop') as HTMLInputElement | null)?.value || 0);
      const notes = (this.content.querySelector('#copilot-practice-notes') as HTMLTextAreaElement | null)?.value.trim() || '';
      if (!symbol || !entry || !stop || Math.abs(entry - stop) <= 0) return;
      createPaperTrade({
        symbol,
        name: symbol.replace('.NS', ''),
        direction,
        entryPrice: entry,
        slPoints: Math.abs(entry - stop),
        notes,
      });
      this.showPracticeForm = false;
      this.renderApp();
      return;
    }

    if (target.closest('[data-save-risk]')) {
      const total = Number((this.content.querySelector('#copilot-risk-total') as HTMLInputElement | null)?.value || 0);
      const trading = Number((this.content.querySelector('#copilot-risk-trading') as HTMLInputElement | null)?.value || 0);
      const daily = Number((this.content.querySelector('#copilot-risk-daily') as HTMLInputElement | null)?.value || 0);
      const rr = Number((this.content.querySelector('#copilot-risk-rr') as HTMLInputElement | null)?.value || 0);
      if (!total || !trading || !daily || !rr) return;
      setRiskSettings({
        totalCapital: total,
        tradingCapitalPct: trading / 100,
        dailyLossPct: daily / 100,
        riskRewardRatio: rr,
      });
      return;
    }

    const exitTrade = target.closest<HTMLElement>('[data-exit-trade]')?.dataset['exitTrade'];
    if (exitTrade) {
      const trade = getOpenTrades().find((item) => item.id === exitTrade);
      if (!trade) return;
      const exitPrice = window.prompt(`Exit price for ${trade.symbol}`, String(trade.entryPrice));
      if (!exitPrice) return;
      const parsed = Number(exitPrice);
      if (!Number.isFinite(parsed)) return;
      closePaperTrade(trade.id, parsed, 'Manual exit');
    }
  }

  private async runPatternSearch(raw: string): Promise<void> {
    const symbol = raw.trim().toUpperCase();
    if (!symbol) return;
    this.patternLoading = true;
    this.patternResult = null;
    this.renderApp();
    try {
      this.patternResult = await analyzeStockPattern(symbol.endsWith('.NS') ? symbol : `${symbol}.NS`);
    } catch {
      this.patternResult = null;
    } finally {
      this.patternLoading = false;
      this.renderApp();
    }
  }

  private findTradeCandidate(symbol: string): { symbol: string; title?: string; name?: string; entry?: number | null; stop?: number | null; stopLevel?: number | null; price?: number | null; note: string } | null {
    const setup = this.state.opportunityPriority?.items.find((item) => item.symbol === symbol);
    if (setup) return { symbol, title: setup.title, entry: null, stop: null, note: setup.reason };
    const intraday = this.state.intraday?.items.find((item) => item.symbol === symbol);
    if (intraday) return { symbol, name: intraday.name, entry: intraday.price, stopLevel: intraday.stopLevel, price: intraday.price, note: intraday.rationale };
    const portfolio = this.state.portfolio.find((item) => item.symbol === symbol);
    if (portfolio) return { symbol, name: portfolio.name, entry: portfolio.currentPrice, stopLevel: portfolio.stopLevel, price: portfolio.currentPrice, note: portfolio.rationale };
    return null;
  }

  private renderApp(): void {
    const paperStats = getPaperTradeStats();
    const ticker = this.renderTicker(paperStats.dailyLimitUsed);
    const tabContent = this.activeTab === 'aaj'
      ? this.renderAaj(paperStats)
      : this.activeTab === 'setups'
        ? this.renderSetups()
        : this.activeTab === 'portfolio'
          ? this.renderPortfolio()
          : this.activeTab === 'practice'
            ? this.renderPractice(paperStats)
            : this.renderSettings();

    this.setContent(`
      <div style="min-height:100%;background:#080808;color:#fff;display:flex;flex-direction:column;font-family:'IBM Plex Sans','Segoe UI',sans-serif">
        ${ticker}
        <div style="padding:14px 14px 96px 14px;display:grid;gap:14px;max-width:900px;width:100%;margin:0 auto">
          ${tabContent}
        </div>
        ${this.renderBottomNav()}
      </div>
    `);
  }

  private renderTicker(fuelUsed: number): string {
    const nifty = this.state.pulse.find((item) => item.symbol === '^NSEI');
    const vix = this.state.pulse.find((item) => item.symbol === '^INDIAVIX');
    const usdinr = this.state.pulse.find((item) => item.symbol === 'USDINR=X');
    return `
      <div style="position:sticky;top:0;z-index:20;background:#0a0a0a;border-bottom:1px solid #1a1a1a;padding:10px 14px">
        <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;align-items:center;font-size:11px;max-width:900px;margin:0 auto">
          <a href="${escapeHtml(tvUrl('^NSEI'))}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
            N${formatMoney(nifty?.price, 0).replace('₹', '')} <span style="color:${(nifty?.change ?? 0) >= 0 ? '#00c48c' : '#ff4757'}">${escapeHtml(formatSigned(nifty?.change, 1))}</span>
          </a>
          <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">VIX ${vix?.price?.toFixed(1) ?? 'N/A'} <span style="color:${(vix?.price ?? 0) < 15 ? '#00c48c' : (vix?.price ?? 0) < 20 ? '#ffa502' : '#ff4757'}">●</span></div>
          <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">₹${usdinr?.price?.toFixed(1) ?? 'N/A'}/$</div>
          <div style="display:flex;align-items:center;justify-content:flex-end;gap:6px;color:${fuelTone(fuelUsed)}"><span>⛽</span><span>${Math.round(fuelUsed)}%</span></div>
        </div>
      </div>
    `;
  }

  private renderBottomNav(): string {
    const items: Array<{ id: CopilotTab; icon: string; label: string }> = [
      { id: 'aaj', icon: '🌅', label: 'Aaj' },
      { id: 'setups', icon: '📊', label: 'Setups' },
      { id: 'portfolio', icon: '💼', label: 'Portfolio' },
      { id: 'practice', icon: '📓', label: 'Practice' },
      { id: 'settings', icon: '⚙️', label: 'Settings' },
    ];
    return `
      <div style="position:sticky;bottom:0;z-index:20;background:#0b0b0b;border-top:1px solid #1a1a1a">
        <div style="display:grid;grid-template-columns:repeat(5,1fr);max-width:900px;margin:0 auto">
          ${items.map((item) => `
            <button data-tab="${item.id}" style="background:${this.activeTab === item.id ? 'rgba(61,127,255,0.14)' : 'transparent'};color:${this.activeTab === item.id ? '#fff' : '#888'};border:none;padding:10px 4px;display:grid;gap:4px;justify-items:center;cursor:pointer">
              <span style="font-size:16px">${item.icon}</span>
              <span style="font-size:10px;font-weight:700">${escapeHtml(item.label)}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  private renderCard(title: string, body: string, accent = '#1a1a1a'): string {
    return `<section style="background:#0f0f0f;border:1px solid ${accent};border-radius:18px;padding:16px;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.02)"><div style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#666;margin-bottom:8px">${escapeHtml(title)}</div>${body}</section>`;
  }

  private renderAaj(paperStats: ReturnType<typeof getPaperTradeStats>): string {
    const verdict = this.state.regime?.state === 'trend-up'
      ? '🟢 BULLISH DIN HAI'
      : this.state.regime?.state === 'trend-down' || this.state.regime?.state === 'high-volatility'
        ? '🔴 AAJ RISK ZYADA HAI'
        : '🟡 PEHLE CONFIRMATION DEKHO';
    const verdictTone = signalTone(verdict);
    const topSetups = this.state.opportunityPriority?.items.slice(0, 3) || [];
    return `
      ${this.renderCard('Aaj Ka Verdict', `
        <div style="display:grid;gap:10px">
          <div style="font-size:26px;font-weight:800;color:${verdictTone};letter-spacing:-0.03em">${escapeHtml(verdict)}</div>
          <div style="font-size:13px;line-height:1.6;color:#d0d0d0">${escapeHtml(this.state.morningCockpit?.summary || this.state.regime?.summary || 'Aaj ka tape abhi build ho raha hai. Pehle strong names aur regime dekhte hain.')}</div>
          <div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:8px;font-size:12px;color:#aaa">
              ${agreementDots(this.state.opportunityPriority?.items[0]?.confidence || 0)}
              <span>3 signals agree: Pattern + News + Market</span>
            </div>
            <div style="font-size:12px;color:#888">${escapeHtml(this.state.calendar?.eventHeadline || '')}</div>
          </div>
        </div>
      `, `${verdictTone}55`)}

      <section style="display:grid;gap:10px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div style="font-size:14px;font-weight:800">Aaj Ke Top Setups</div>
          <button data-tab="setups" style="background:none;border:none;color:#3d7fff;cursor:pointer;font-size:12px">Sab dekho →</button>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px">
          ${topSetups.length > 0 ? topSetups.map((item) => `
            <div style="background:#0f0f0f;border:1px solid rgba(255,255,255,0.06);border-radius:16px;padding:14px;display:grid;gap:10px">
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">
                <div>
                  <div style="font-size:16px;font-weight:800">${escapeHtml(item.symbol.replace('.NS', ''))}</div>
                  <div style="font-size:11px;color:#888">${escapeHtml(item.title)}</div>
                </div>
                <div style="display:grid;gap:6px;justify-items:end">
                  ${scoreDots(item.confidence)}
                  <div style="font-size:11px;color:#888">${escapeHtml(String(item.confidence))}/100</div>
                </div>
              </div>
              <div style="font-size:12px;padding:6px 10px;border-radius:999px;background:${signalTone(item.action)}22;color:${signalTone(item.action)};font-weight:800;display:inline-flex;justify-self:start">${escapeHtml(item.conviction === 'high' ? 'BUY KARO' : item.conviction === 'medium' ? 'WATCH' : 'WAIT')}</div>
              <div style="font-size:12px;color:#bbb;line-height:1.5">${escapeHtml(item.reason)}</div>
              <button data-practice-symbol="${escapeHtml(item.symbol)}" style="width:100%;background:none;border:1px solid rgba(61,127,255,0.4);color:#3d7fff;border-radius:12px;padding:10px;font-weight:700;cursor:pointer">📓 Practice</button>
            </div>
          `).join('') : `<div style="grid-column:1/-1;background:#0f0f0f;border:1px solid rgba(255,255,255,0.06);border-radius:16px;padding:20px;text-align:center;color:#888">Koi strong setup nahi aaj — market rest kar rahi hai.</div>`}
        </div>
      </section>

      ${this.renderCard('Meri Health', `
        <div style="display:grid;gap:14px">
          <div>
            <div style="display:flex;justify-content:space-between;gap:8px;font-size:12px"><strong>Daily Loss</strong><span>${Math.round(paperStats.dailyLimitUsed)}% used</span></div>
            <div style="height:10px;border-radius:999px;background:#161616;overflow:hidden;margin-top:8px"><div style="height:100%;width:${Math.min(100, paperStats.dailyLimitUsed)}%;background:${fuelTone(paperStats.dailyLimitUsed)}"></div></div>
            <div style="font-size:11px;color:#888;margin-top:6px">${formatRs(Math.abs(Math.min(0, paperStats.dailyPnl)))} of ${formatRs(Math.abs(this.state.riskControls?.maxDailyLossRs || 0))}</div>
          </div>
          <div>
            <div style="display:flex;justify-content:space-between;gap:8px;font-size:12px"><strong>Practice</strong><span>${paperStats.progressToTarget}/50 trades</span></div>
            <div style="height:10px;border-radius:999px;background:#161616;overflow:hidden;margin-top:8px"><div style="height:100%;width:${Math.min(100, (paperStats.progressToTarget / 50) * 100)}%;background:#3d7fff"></div></div>
            <div style="font-size:11px;color:#888;margin-top:6px">${Math.max(0, 50 - paperStats.progressToTarget)} aur trades to real trading confidence</div>
          </div>
        </div>
      `)}
    `;
  }

  private renderSetups(): string {
    const items = this.state.intraday?.items.slice(0, 8) || [];
    const searchArea = this.patternLoading
      ? `<div style="padding:18px;text-align:center;color:#888">Chart padh raha hoon...</div>`
      : this.patternResult
        ? this.renderPatternResult(this.patternResult)
        : '';
    return `
      <div style="display:grid;gap:12px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
          <div>
            <div style="font-size:18px;font-weight:800">📊 Setups</div>
            <div style="font-size:12px;color:#888">Aaj ke best opportunities aur quick stock check</div>
          </div>
        </div>
        ${items.length > 0 ? items.map((item) => `
          <section style="background:#0f0f0f;border-left:3px solid ${signalTone(item.actionPlan)};border-radius:14px;padding:16px;display:grid;gap:12px">
            <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
              <div>
                <div style="font-size:16px;font-weight:800">${escapeHtml(item.symbol.replace('.NS', ''))}</div>
                <div style="font-size:12px;color:#bbb;margin-top:4px">${escapeHtml(item.setup.replace(/-/g, ' '))} · ●${escapeHtml(item.confidence >= 70 ? 'High' : item.confidence >= 50 ? 'Med' : 'Low')}</div>
              </div>
              <div style="font-size:13px;font-weight:800;padding:6px 10px;border-radius:999px;background:${signalTone(item.actionPlan)}22;color:${signalTone(item.actionPlan)}">${escapeHtml(String(item.confidence))}/100</div>
            </div>
            <div style="font-size:12px;color:#cfcfcf;line-height:1.6">${escapeHtml(item.rationale)}</div>
            <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">
              <div style="background:#141414;border-radius:12px;padding:10px"><div style="font-size:10px;color:#666;text-transform:uppercase">Entry</div><div style="font-size:14px;font-weight:700">${escapeHtml(item.entryZone)}</div></div>
              <div style="background:#141414;border-radius:12px;padding:10px"><div style="font-size:10px;color:#666;text-transform:uppercase">SL</div><div style="font-size:14px;font-weight:700">${formatMoney(item.stopLevel, 2)}</div></div>
              <div style="background:#141414;border-radius:12px;padding:10px"><div style="font-size:10px;color:#666;text-transform:uppercase">TGT</div><div style="font-size:14px;font-weight:700">${formatMoney(item.targetOne, 2)}</div></div>
              <div style="background:#141414;border-radius:12px;padding:10px"><div style="font-size:10px;color:#666;text-transform:uppercase">Qty</div><div style="font-size:14px;font-weight:700">${Math.max(1, Math.round((this.state.riskControls?.maxRiskPerTradeRs || 0) / Math.max(1, Math.abs((item.price || 0) - (item.stopLevel || 0)))))} </div></div>
            </div>
            <div style="display:flex;gap:10px;flex-wrap:wrap">
              <button data-practice-symbol="${escapeHtml(item.symbol)}" style="flex:1;min-width:160px;background:none;border:1px solid rgba(61,127,255,0.4);color:#3d7fff;border-radius:12px;padding:11px;font-weight:700;cursor:pointer">📓 Paper Trade Karo</button>
              <button data-ai-expand="setup-${escapeHtml(item.symbol)}" style="flex:1;min-width:160px;background:none;border:1px solid rgba(255,255,255,0.12);color:#fff;border-radius:12px;padding:11px;font-weight:700;cursor:pointer">🤖 AI Se Poochho</button>
            </div>
            ${this.aiExpanded.has(`setup-${item.symbol}`) ? `<div style="background:#111;border:1px solid rgba(139,92,246,0.35);border-radius:12px;padding:14px;color:#d7d0ff;font-size:12px;line-height:1.65">Bhai, ${escapeHtml(item.name)} mein setup clean lag raha hai. ${escapeHtml(item.rationale)} Entry zone ${escapeHtml(item.entryZone)} hai, SL ${formatMoney(item.stopLevel, 2)} rakho aur target ${formatMoney(item.targetOne, 2)} dekh sakte ho. Miss ho gaya toh chase mat karo.</div>` : ''}
          </section>
        `).join('') : this.renderCard('Setups', `<div style="text-align:center;color:#888;padding:18px">Aaj koi strong setup nahi mila. Wait karo.</div>`)}
        ${this.renderCard('Koi Bhi Stock Check Karo', `
          <div style="display:grid;gap:12px">
            <div style="display:flex;flex-wrap:wrap;gap:8px">${POPULAR_STOCKS.map((symbol) => `<button data-quick-symbol="${escapeHtml(symbol)}" style="background:#141414;border:1px solid rgba(255,255,255,0.08);color:#ddd;border-radius:999px;padding:8px 12px;cursor:pointer">${escapeHtml(symbol.replace('.NS', ''))}</button>`).join('')}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <input id="copilot-setup-search" value="${escapeHtml(this.setupSearch)}" placeholder="Type NSE symbol..." style="flex:1;min-width:220px;background:#141414;border:1px solid rgba(255,255,255,0.08);color:#fff;border-radius:12px;padding:12px" />
              <button data-run-search="1" style="background:#3d7fff;border:none;color:#fff;border-radius:12px;padding:12px 16px;font-weight:700;cursor:pointer">Analyse →</button>
            </div>
            ${searchArea}
          </div>
        `)}
      </div>
    `;
  }

  private renderPatternResult(result: PatternResult): string {
    const slPoints = result.suggestedSL != null ? Math.abs(result.currentPrice - result.suggestedSL) : 0;
    const qty = slPoints > 0 ? Math.max(1, Math.round((this.state.riskControls?.maxRiskPerTradeRs || 0) / slPoints)) : 0;
    const aiKey = `pattern-${result.symbol}`;
    return `
      <div style="display:grid;gap:10px">
        <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
          <div>
            <div style="font-size:16px;font-weight:800">${escapeHtml(result.symbol.replace('.NS', ''))}</div>
            <div style="font-size:12px;color:#bbb">${escapeHtml(result.pattern)} · ●${escapeHtml(result.confidence)}</div>
          </div>
          <div style="font-size:13px;font-weight:800;padding:6px 10px;border-radius:999px;background:${signalTone(result.suggestedAction)}22;color:${signalTone(result.suggestedAction)}">${escapeHtml(result.suggestedAction === 'BUY' ? 'BUY KARO' : result.suggestedAction === 'SELL' ? 'BECHO' : 'WAIT')}</div>
        </div>
        <div style="font-size:12px;color:#cfcfcf;line-height:1.6">${escapeHtml(result.explanation)}</div>
        <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">
          <div style="background:#141414;border-radius:12px;padding:10px"><div style="font-size:10px;color:#666">Entry</div><div style="font-size:14px;font-weight:700">${formatMoney(result.suggestedEntry, 2)}</div></div>
          <div style="background:#141414;border-radius:12px;padding:10px"><div style="font-size:10px;color:#666">SL</div><div style="font-size:14px;font-weight:700">${formatMoney(result.suggestedSL, 2)}</div></div>
          <div style="background:#141414;border-radius:12px;padding:10px"><div style="font-size:10px;color:#666">Target</div><div style="font-size:14px;font-weight:700">${formatMoney(result.suggestedTarget, 2)}</div></div>
          <div style="background:#141414;border-radius:12px;padding:10px"><div style="font-size:10px;color:#666">Qty</div><div style="font-size:14px;font-weight:700">${qty}</div></div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button data-practice-symbol="${escapeHtml(result.symbol)}" style="flex:1;min-width:160px;background:none;border:1px solid rgba(61,127,255,0.4);color:#3d7fff;border-radius:12px;padding:11px;font-weight:700;cursor:pointer">📓 Paper Trade Karo</button>
          <button data-ai-expand="${aiKey}" style="flex:1;min-width:160px;background:none;border:1px solid rgba(255,255,255,0.12);color:#fff;border-radius:12px;padding:11px;font-weight:700;cursor:pointer">🤖 AI Se Poochho</button>
        </div>
        ${this.aiExpanded.has(aiKey) ? `<div style="background:#111;border:1px solid rgba(139,92,246,0.35);border-radius:12px;padding:14px;color:#d7d0ff;font-size:12px;line-height:1.65">Bhai, ${escapeHtml(result.symbol.replace('.NS', ''))} mein ${escapeHtml(result.pattern)} bana hai. ${escapeHtml(result.whyItMatters)} Entry ${formatMoney(result.suggestedEntry, 2)} ke paas dekh sakte ho, SL ${formatMoney(result.suggestedSL, 2)} aur target ${formatMoney(result.suggestedTarget, 2)} rakho. Pattern fail hua toh jaldi exit karo.</div>` : ''}
      </div>
    `;
  }

  private renderPortfolio(): string {
    return `
      <div style="display:grid;gap:12px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
          <div>
            <div style="font-size:18px;font-weight:800">💼 Portfolio</div>
            <div style="font-size:12px;color:#888">Mere stocks aur live signals</div>
          </div>
        </div>
        <section style="display:grid;gap:10px">
          ${(this.state.portfolio.length > 0 ? this.state.portfolio : []).map((item) => {
            const key = item.symbol;
            const expanded = this.expandedPortfolio.has(key);
            const tone = signalTone(item.action);
            return `
              <div style="background:#0f0f0f;border:1px solid rgba(255,255,255,0.06);border-radius:16px;padding:14px;display:grid;gap:10px">
                <div data-portfolio-expand="${escapeHtml(key)}" style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;cursor:pointer">
                  <div>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                      <span style="width:10px;height:10px;border-radius:999px;background:${tone}"></span>
                      <strong>${escapeHtml(item.name)}</strong>
                      <span style="font-size:11px;padding:4px 8px;border-radius:999px;background:${tone}22;color:${tone};font-weight:700">${escapeHtml(item.action === 'add-on-strength' ? 'BUY KARO' : item.action === 'reduce-risk' || item.action === 'trim' ? 'CAUTION' : item.action === 'wait' ? 'WAIT' : 'HOLD')}</span>
                    </div>
                    <div style="margin-top:4px;font-size:12px;color:#bbb">Avg ${formatMoney(item.averagePrice, 2)} · Unrealized ${formatSigned(item.pnlPercent, 2)}</div>
                  </div>
                  <div style="font-size:12px;color:#888">${expanded ? '▲' : '▼'}</div>
                </div>
                ${expanded ? `
                  <div style="display:grid;gap:10px;border-top:1px solid rgba(255,255,255,0.06);padding-top:10px">
                    <div style="font-size:12px;color:#bbb">🕯 Pattern / Setup: ${escapeHtml(item.setup)} (${escapeHtml(String(item.confidence))}% confidence)</div>
                    <div style="display:flex;align-items:center;gap:8px;font-size:12px;color:#aaa">${agreementDots(item.confidence)} <span>${item.confidence >= 70 ? '3 signals agree — Strong setup' : item.confidence >= 50 ? '2 signals agree — Watch' : 'Abhi weak hai — Hold/Wait'}</span></div>
                    <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">
                      <div style="background:#141414;border-radius:12px;padding:10px"><div style="font-size:10px;color:#666">Entry</div><div style="font-size:14px;font-weight:700">${formatMoney(item.currentPrice, 2)}</div></div>
                      <div style="background:#141414;border-radius:12px;padding:10px"><div style="font-size:10px;color:#666">SL</div><div style="font-size:14px;font-weight:700">${formatMoney(item.stopLevel, 2)}</div></div>
                      <div style="background:#141414;border-radius:12px;padding:10px"><div style="font-size:10px;color:#666">TGT</div><div style="font-size:14px;font-weight:700">${formatMoney(item.targetOne, 2)}</div></div>
                      <div style="background:#141414;border-radius:12px;padding:10px"><div style="font-size:10px;color:#666">Qty</div><div style="font-size:14px;font-weight:700">${escapeHtml(String(item.quantity))}</div></div>
                    </div>
                    <div style="font-size:12px;line-height:1.6;color:#d2d2d2">🤖 AI: ${escapeHtml(item.rationale)}</div>
                    <div style="display:flex;gap:10px;flex-wrap:wrap">
                      <button data-practice-symbol="${escapeHtml(item.symbol)}" style="flex:1;min-width:160px;background:none;border:1px solid rgba(61,127,255,0.4);color:#3d7fff;border-radius:12px;padding:11px;font-weight:700;cursor:pointer">📓 Practice Trade Log Karo</button>
                      <a href="${escapeHtml(tvUrl(item.symbol))}" target="_blank" rel="noopener noreferrer" style="flex:1;min-width:160px;background:none;border:1px solid rgba(255,255,255,0.12);color:#fff;border-radius:12px;padding:11px;font-weight:700;text-align:center;text-decoration:none">📈 Chart</a>
                      <button data-remove-portfolio="${escapeHtml(item.symbol)}" style="flex-basis:100%;background:none;border:1px solid rgba(255,71,87,0.3);color:#ff4757;border-radius:12px;padding:11px;font-weight:700;cursor:pointer">✕ Portfolio Se Remove</button>
                    </div>
                  </div>
                ` : ''}
              </div>
            `;
          }).join('') || `<div style="background:#0f0f0f;border:1px solid rgba(255,255,255,0.06);border-radius:16px;padding:20px;text-align:center;color:#888">Abhi portfolio empty hai. Neeche se stock add karo.</div>`}
        </section>
        ${this.renderCard('Stock Jodo', `
          <div style="display:grid;grid-template-columns:minmax(0,1.3fr) 0.8fr 1fr auto;gap:8px">
            <input id="copilot-portfolio-symbol" placeholder="INFY.NS" style="background:#141414;border:1px solid rgba(255,255,255,0.08);color:#fff;border-radius:12px;padding:12px" />
            <input id="copilot-portfolio-qty" placeholder="Qty" type="number" style="background:#141414;border:1px solid rgba(255,255,255,0.08);color:#fff;border-radius:12px;padding:12px" />
            <input id="copilot-portfolio-avg" placeholder="Avg Price" type="number" style="background:#141414;border:1px solid rgba(255,255,255,0.08);color:#fff;border-radius:12px;padding:12px" />
            <button data-add-portfolio="1" style="background:#3d7fff;border:none;color:#fff;border-radius:12px;padding:12px 14px;font-weight:700;cursor:pointer">+ Add</button>
          </div>
        `)}
      </div>
    `;
  }

  private renderPractice(paperStats: ReturnType<typeof getPaperTradeStats>): string {
    const openTrades = getOpenTrades();
    const closedTrades = getClosedTrades().slice(0, 5);
    return `
      <div style="display:grid;gap:12px">
        <div>
          <div style="font-size:18px;font-weight:800">📓 Practice</div>
          <div style="font-size:12px;color:#888">Risk-free practice aur learning loop</div>
        </div>
        ${this.renderCard('Aaj Ki Performance', `
          <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">
            <div style="background:#141414;border-radius:12px;padding:12px"><div style="font-size:10px;color:#666">Trades</div><div style="font-size:18px;font-weight:800">${paperStats.totalTrades}</div></div>
            <div style="background:#141414;border-radius:12px;padding:12px"><div style="font-size:10px;color:#666">Jeet %</div><div style="font-size:18px;font-weight:800">${paperStats.winRate}%</div></div>
            <div style="background:#141414;border-radius:12px;padding:12px"><div style="font-size:10px;color:#666">Aaj P&L</div><div style="font-size:18px;font-weight:800;color:${paperStats.dailyPnl >= 0 ? '#00c48c' : '#ff4757'}">${formatMoney(paperStats.dailyPnl, 0)}</div></div>
            <div style="background:#141414;border-radius:12px;padding:12px"><div style="font-size:10px;color:#666">Progress</div><div style="font-size:18px;font-weight:800">${paperStats.progressToTarget}/50</div></div>
          </div>
        `)}
        ${this.renderCard('Open Trades', `
          <div style="display:grid;gap:8px">
            ${openTrades.length > 0 ? openTrades.map((trade) => `
              <div style="background:#141414;border-radius:12px;padding:12px;display:grid;gap:8px">
                <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">
                  <div style="font-size:12px;line-height:1.5"><strong>${escapeHtml(trade.direction)}</strong> · ${escapeHtml(trade.symbol)} · ${trade.quantity} @ ${formatMoney(trade.entryPrice, 2)}</div>
                  <button data-exit-trade="${escapeHtml(trade.id)}" style="background:none;border:1px solid rgba(255,255,255,0.12);color:#fff;border-radius:10px;padding:8px 12px;cursor:pointer">Exit Karo</button>
                </div>
                <div style="font-size:12px;color:#bbb">SL ${formatMoney(trade.stopLoss, 2)} · Tgt ${formatMoney(trade.target, 2)} · Max Loss ${formatMoney(trade.maxLoss, 0)}</div>
              </div>
            `).join('') : `<div style="color:#888;text-align:center;padding:10px">Abhi koi open practice trade nahi hai.</div>`}
          </div>
        `)}
        <div>
          <button data-practice-form-toggle="1" style="background:none;border:1px dashed rgba(255,255,255,0.18);color:#fff;border-radius:14px;padding:14px;width:100%;cursor:pointer;font-weight:700">+ Nayi Practice Trade Add Karo</button>
        </div>
        ${this.showPracticeForm ? this.renderCard('Nayi Practice Trade', `
          <div style="display:grid;gap:10px">
            <div style="display:grid;grid-template-columns:1.1fr 0.8fr;gap:8px">
              <input id="copilot-practice-symbol" placeholder="RELIANCE.NS" style="background:#141414;border:1px solid rgba(255,255,255,0.08);color:#fff;border-radius:12px;padding:12px" />
              <select id="copilot-practice-direction" style="background:#141414;border:1px solid rgba(255,255,255,0.08);color:#fff;border-radius:12px;padding:12px"><option>BUY</option><option>SELL</option></select>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <input id="copilot-practice-entry" type="number" placeholder="Entry Price" style="background:#141414;border:1px solid rgba(255,255,255,0.08);color:#fff;border-radius:12px;padding:12px" />
              <input id="copilot-practice-stop" type="number" placeholder="Stop Loss" style="background:#141414;border:1px solid rgba(255,255,255,0.08);color:#fff;border-radius:12px;padding:12px" />
            </div>
            <textarea id="copilot-practice-notes" placeholder="Optional setup notes" style="min-height:90px;background:#141414;border:1px solid rgba(255,255,255,0.08);color:#fff;border-radius:12px;padding:12px"></textarea>
            <button data-save-practice="1" style="background:#00c48c;border:none;color:#07110d;border-radius:12px;padding:12px;font-weight:800;cursor:pointer">✅ Trade Log Karo</button>
          </div>
        `) : ''}
        ${this.renderCard('Closed Trades', `
          <div style="display:grid;gap:8px">
            ${closedTrades.length > 0 ? closedTrades.map((trade) => `
              <div style="background:#141414;border-radius:12px;padding:12px;display:grid;gap:6px">
                <div style="font-size:12px;font-weight:700;color:${(trade.pnl || 0) >= 0 ? '#00c48c' : '#ff4757'}">${(trade.pnl || 0) >= 0 ? '✅' : '❌'} ${escapeHtml(trade.symbol)} ${escapeHtml(trade.direction)} ${formatMoney(trade.entryPrice, 2)} → ${formatMoney(trade.exitPrice, 2)} ${formatMoney(trade.pnl || 0, 0)}</div>
                <div style="font-size:12px;color:#bbb">🤖 ${(trade.pnl || 0) >= 0 ? 'Target ya pattern ka follow-through kaam kiya. Discipline isi tarah rakho.' : 'SL hit hua. Next time resistance/support ke upar confirmation ka wait karo.'}</div>
              </div>
            `).join('') : `<div style="color:#888;text-align:center;padding:10px">Closed trades yahan dikhenge.</div>`}
          </div>
        `)}
      </div>
    `;
  }

  private renderSettings(): string {
    const settings = getRiskSettings();
    const aiActive = this.state.preferences != null;
    return `
      <div style="display:grid;gap:12px">
        <div>
          <div style="font-size:18px;font-weight:800">⚙️ Settings</div>
          <div style="font-size:12px;color:#888">Risk formula aur AI defaults</div>
        </div>
        ${this.renderCard('Mera Risk Formula', `
          <div style="display:grid;gap:8px;font-size:12px">
            <div style="display:flex;justify-content:space-between;gap:8px"><span>Total Capital</span><strong>${formatMoney(settings.totalCapital, 0)}</strong></div>
            <div style="display:flex;justify-content:space-between;gap:8px"><span>Trading Capital</span><strong>${Math.round(settings.tradingCapitalPct * 100)}% = ${formatMoney(settings.totalCapital * settings.tradingCapitalPct, 0)}</strong></div>
            <div style="display:flex;justify-content:space-between;gap:8px"><span>Daily Loss Max</span><strong>${Math.round(settings.dailyLossPct * 100)}% = ${formatMoney(settings.totalCapital * settings.tradingCapitalPct * settings.dailyLossPct, 0)}</strong></div>
            <div style="display:flex;justify-content:space-between;gap:8px"><span>Risk:Reward</span><strong>1 : ${settings.riskRewardRatio}</strong></div>
            <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:8px">
              <input id="copilot-risk-total" type="number" value="${settings.totalCapital}" style="background:#141414;border:1px solid rgba(255,255,255,0.08);color:#fff;border-radius:12px;padding:10px" />
              <input id="copilot-risk-trading" type="number" value="${Math.round(settings.tradingCapitalPct * 100)}" style="background:#141414;border:1px solid rgba(255,255,255,0.08);color:#fff;border-radius:12px;padding:10px" />
              <input id="copilot-risk-daily" type="number" value="${Math.round(settings.dailyLossPct * 100)}" style="background:#141414;border:1px solid rgba(255,255,255,0.08);color:#fff;border-radius:12px;padding:10px" />
              <input id="copilot-risk-rr" type="number" value="${settings.riskRewardRatio}" style="background:#141414;border:1px solid rgba(255,255,255,0.08);color:#fff;border-radius:12px;padding:10px" />
            </div>
            <button data-save-risk="1" style="background:#3d7fff;border:none;color:#fff;border-radius:12px;padding:12px;font-weight:700;cursor:pointer">💾 Save Karo</button>
          </div>
        `)}
        ${this.renderCard('AI Setup', `
          <div style="display:grid;gap:8px;font-size:12px">
            <div style="display:flex;justify-content:space-between;gap:8px"><span>AI Analysis Status</span><strong style="color:${aiActive ? '#00c48c' : '#ffa502'}">${aiActive ? '🟢 Active' : '🟡 Basic Mode'}</strong></div>
            <div style="display:flex;justify-content:space-between;gap:8px"><span>Morning briefing</span><strong>${aiActive ? '🟢 ON' : '🟡 Basic'}</strong></div>
            <div style="display:flex;justify-content:space-between;gap:8px"><span>Stock analysis</span><strong>🟢 ON</strong></div>
            <div style="display:flex;justify-content:space-between;gap:8px"><span>Trade review</span><strong>🟢 ON</strong></div>
            <div style="font-size:11px;color:#888">Note: current build device-pe stored analysis settings use karta hai. API secret yahan expose nahi ki ja rahi.</div>
          </div>
        `)}
        ${this.renderCard('About', `
          <div style="display:grid;gap:6px;font-size:12px;color:#bbb">
            <div>Version 2.0 · Data from Yahoo Finance</div>
            <div>India Trading Copilot · For NSE / BSE decision support</div>
            <div>${escapeHtml(this.state.calendar?.standardsNote || 'India-first market defaults active')}</div>
          </div>
        `)}
      </div>
    `;
  }
}
