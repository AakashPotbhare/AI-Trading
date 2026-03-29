import '@/styles/india-trading-copilot.css';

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
import { getRiskSettings, setRiskSettings, RISK_SETTINGS_EVENT } from '@/services/risk-calculator';
import {
  createPaperTrade,
  closePaperTrade,
  getOpenTrades,
  getClosedTrades,
  getPaperTradeStats,
  PAPER_TRADE_EVENT,
} from '@/services/paper-trading';
import { analyzeStockPattern, fetchCandlesForRange, type PatternResult, type ChartRange } from '@/services/candlestick-patterns';
import { computeQuantScore, type QuantScore } from '@/services/quant-signals';
import type { IndiaMarketPulseQuote } from '@/services/india-market-pulse';
import { mountTVChart } from '@/utils/tv-chart';
import {
  analyzeStock,
  hasAnthropicKey,
  setAnthropicKey,
  getAnthropicKey,
  type StockAnalysisResult,
} from '@/services/ai-analysis';

type CopilotPage = 'overview' | 'trade-ideas' | 'intelligence' | 'portfolio' | 'watchlist' | 'journal' | 'ipo' | 'fo' | 'risk' | 'settings';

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

const ACTIVE_PAGE_KEY = 'wm-india-copilot-page-v3';
const VALID_PAGES: CopilotPage[] = ['overview','trade-ideas','intelligence','portfolio','watchlist','journal','ipo','fo','risk','settings'];

function readPage(): CopilotPage {
  const v = localStorage.getItem(ACTIVE_PAGE_KEY) as CopilotPage | null;
  return v && VALID_PAGES.includes(v) ? v : 'overview';
}
function writePage(p: CopilotPage): void { localStorage.setItem(ACTIVE_PAGE_KEY, p); }

function formatMoney(value: number | null | undefined, digits = 0): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'N/A';
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
}

function actionTone(text: string): 'buy' | 'watch' | 'caution' {
  const normalized = text.toLowerCase();
  if (normalized.includes('buy') || normalized.includes('bull') || normalized.includes('long')) return 'buy';
  if (normalized.includes('wait') || normalized.includes('watch') || normalized.includes('hold')) return 'watch';
  return 'caution';
}

function formatIstTime(date = new Date()): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export class IndiaTradingCopilotApp extends Panel {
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

  private activePage: CopilotPage = readPage();
  private stockModalOpen = false;
  private stockModalSymbol = '';
  private stockModalPattern: PatternResult | null = null;
  private stockModalLoading = false;
  private themeLight = localStorage.getItem('wm-itc-theme') === 'light';
  private expandedSignals = new Set<number>();
  private tradeFilter: 'all' | 'buy' | 'sell' | 'hold' = 'all';
  private watchlistSearch = '';
  private journalFilter: 'all' | 'winners' | 'losers' = 'all';
  private setupSearch = '';
  private patternLoading = false;
  private patternResult: PatternResult | null = null;
  private chartRange: ChartRange = '1mo';
  private chartRangeLoading = false;
  private expandedAi = new Set<string>();
  private expandedPortfolio = new Set<string>();
  private showPracticeForm = false;
  private exitTradeId: string | null = null;

  // TV Chart lifecycle
  private chartCleanup: (() => void) | null = null;

  // AI Analysis state
  private aiLoading = false;
  private aiResult: StockAnalysisResult | null = null;
  private aiError: string | null = null;

  // Quant scoring state
  private quantScores = new Map<string, QuantScore>();
  private factorTopIdeas: Array<{ symbol: string; factorScore: number; roc3m: number; currentPrice: number }> = [];
  private factorScanLoading = false;

  constructor() {
    super({
      id: 'india-trading-copilot',
      title: 'India Trading Copilot',
      className: 'panel-wide finance-app-panel',
      defaultRowSpan: 4,
    });
    this.header.style.display = 'none';
    this.element.classList.add('itc-shell-panel');
    this.content.classList.add('itc-shell-content');
    this.content.addEventListener('click', this.handleClick.bind(this));
    this.content.addEventListener('input', this.handleInput.bind(this));
    window.addEventListener(PAPER_TRADE_EVENT, () => this.renderApp());
    window.addEventListener(RISK_SETTINGS_EVENT, () => this.renderApp());
    window.addEventListener(PORTFOLIO_EVENT, () => this.renderApp());
    this.renderApp();
  }

  public renderHomeState(next: Partial<CopilotRenderState>): void {
    // Merge only data fields — never overwrite navigation state (activeTab, setupSearch,
    // patternResult, etc.) which are separate class properties and user-driven.
    // CopilotRenderState only holds server-fetched data, so this spread is already safe,
    // but we keep this comment as an explicit guard contract for future maintainers.
    this.state = { ...this.state, ...next };
    this.renderApp();
  }

  private handleInput(event: Event): void {
    const target = event.target as HTMLInputElement | HTMLTextAreaElement | null;
    if (!target) return;
    if (target.id === 'itc-setup-search') {
      this.setupSearch = target.value.toUpperCase();
    }
    if (target.id === 'itc-watchlist-search') {
      this.watchlistSearch = target.value;
      this.renderNow();
    }
  }

  private handleClick(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const page = target.closest<HTMLElement>('[data-page]')?.dataset['page'] as CopilotPage | undefined;
    if (page && VALID_PAGES.includes(page)) {
      this.activePage = page;
      writePage(page);
      this.renderNow();
      return;
    }
    if (target.closest('[data-toggle-theme]')) {
      this.themeLight = !this.themeLight;
      localStorage.setItem('wm-itc-theme', this.themeLight ? 'light' : 'dark');
      this.renderNow();
      return;
    }
    const openStock = target.closest<HTMLElement>('[data-open-stock]')?.dataset['openStock'];
    if (openStock) {
      void this.openStockModal(openStock);
      return;
    }
    if (target.closest('[data-close-stock-modal]')) {
      this.closeStockModal();
      return;
    }
    const signalIdx = target.closest<HTMLElement>('[data-signal-idx]')?.dataset['signalIdx'];
    if (signalIdx != null) {
      const idx = Number(signalIdx);
      if (this.expandedSignals.has(idx)) this.expandedSignals.delete(idx);
      else this.expandedSignals.add(idx);
      this.renderNow();
      return;
    }
    const filterTrade = target.closest<HTMLElement>('[data-filter-trade]')?.dataset['filterTrade'];
    if (filterTrade) {
      this.tradeFilter = filterTrade as 'all' | 'buy' | 'sell' | 'hold';
      this.renderNow();
      return;
    }
    const filterJournal = target.closest<HTMLElement>('[data-filter-journal]')?.dataset['filterJournal'];
    if (filterJournal) {
      this.journalFilter = filterJournal as 'all' | 'winners' | 'losers';
      this.renderNow();
      return;
    }
    if (target.closest('[data-refresh]')) {
      this.renderNow();
      return;
    }

    const quickSymbol = target.closest<HTMLElement>('[data-quick-symbol]')?.dataset['quickSymbol'];
    if (quickSymbol) {
      this.setupSearch = quickSymbol;
      this.activePage = 'trade-ideas';
      writePage('trade-ideas');
      void this.runPatternSearch(quickSymbol);
      return;
    }

    if (target.closest('[data-run-search]')) {
      void this.runPatternSearch(this.setupSearch);
      return;
    }

    const chartRangeBtn = target.closest<HTMLElement>('[data-chart-range]');
    if (chartRangeBtn) {
      const newRange = chartRangeBtn.dataset['chartRange'] as ChartRange;
      if (newRange && newRange !== this.chartRange) {
        if (this.stockModalOpen && this.stockModalPattern) {
          void this.switchChartRange(this.stockModalSymbol, newRange);
        } else if (this.patternResult) {
          void this.switchChartRange(this.patternResult.symbol, newRange);
        }
      }
      return;
    }

    const aiKey = target.closest<HTMLElement>('[data-ai-expand]')?.dataset['aiExpand'];
    if (aiKey) {
      if (this.expandedAi.has(aiKey)) {
        this.expandedAi.delete(aiKey);
        this.renderNow();
      } else {
        this.expandedAi.add(aiKey);
        void this.runAiAnalysis(aiKey);
      }
      return;
    }

    const portfolioKey = target.closest<HTMLElement>('[data-portfolio-expand]')?.dataset['portfolioExpand'];
    if (portfolioKey) {
      if (this.expandedPortfolio.has(portfolioKey)) this.expandedPortfolio.delete(portfolioKey);
      else this.expandedPortfolio.add(portfolioKey);
      this.renderNow();
      return;
    }

    if (target.closest('[data-practice-form-toggle]')) {
      this.showPracticeForm = !this.showPracticeForm;
      this.exitTradeId = null;
      this.renderNow();
      return;
    }

    if (target.closest('[data-add-portfolio]')) {
      const symbol = (this.content.querySelector('#itc-portfolio-symbol') as HTMLInputElement | null)?.value.trim().toUpperCase();
      const qty = Number((this.content.querySelector('#itc-portfolio-qty') as HTMLInputElement | null)?.value || 0);
      const avg = Number((this.content.querySelector('#itc-portfolio-avg') as HTMLInputElement | null)?.value || 0);
      if (!symbol || !qty || !avg) return;
      addPortfolioHolding({
        symbol,
        name: symbol.replace('.NS', ''),
        quantity: qty,
        averagePrice: avg,
        horizon: 'swing',
        conviction: 'medium',
      });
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
      this.activePage = 'journal';
      writePage('journal');
      this.renderNow();
      return;
    }

    if (target.closest('[data-save-practice]')) {
      const symbol = (this.content.querySelector('#itc-practice-symbol') as HTMLInputElement | null)?.value.trim().toUpperCase();
      const direction = ((this.content.querySelector('#itc-practice-direction') as HTMLSelectElement | null)?.value || 'BUY') as 'BUY' | 'SELL';
      const entry = Number((this.content.querySelector('#itc-practice-entry') as HTMLInputElement | null)?.value || 0);
      const stop = Number((this.content.querySelector('#itc-practice-stop') as HTMLInputElement | null)?.value || 0);
      const notes = (this.content.querySelector('#itc-practice-notes') as HTMLTextAreaElement | null)?.value.trim() || '';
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
      this.renderNow();
      return;
    }

    const exitTrade = target.closest<HTMLElement>('[data-open-exit]')?.dataset['openExit'];
    if (exitTrade) {
      this.exitTradeId = exitTrade;
      this.showPracticeForm = false;
      this.renderNow();
      return;
    }

    if (target.closest('[data-cancel-exit]')) {
      this.exitTradeId = null;
      this.renderNow();
      return;
    }

    if (target.closest('[data-confirm-exit]')) {
      const trade = this.exitTradeId ? getOpenTrades().find((item) => item.id === this.exitTradeId) : null;
      if (!trade) return;
      const exitPrice = Number((this.content.querySelector('#itc-exit-price') as HTMLInputElement | null)?.value || 0);
      const exitReason = ((this.content.querySelector('#itc-exit-reason') as HTMLSelectElement | null)?.value || 'Manual exit').trim();
      if (!exitPrice) return;
      closePaperTrade(trade.id, exitPrice, exitReason);
      this.exitTradeId = null;
      this.renderNow();
      return;
    }

    if (target.closest('[data-save-api-key]')) {
      const input = this.content.querySelector<HTMLInputElement>('#itc-api-key-input');
      const val = input?.value.trim() || '';
      setAnthropicKey(val);
      this.renderNow();
      return;
    }

    if (target.closest('[data-clear-api-key]')) {
      setAnthropicKey('');
      this.renderNow();
      return;
    }

    if (target.closest('[data-save-risk]')) {
      const total = Number((this.content.querySelector('#itc-risk-total') as HTMLInputElement | null)?.value || 0);
      const trading = Number((this.content.querySelector('#itc-risk-trading') as HTMLInputElement | null)?.value || 0);
      const daily = Number((this.content.querySelector('#itc-risk-daily') as HTMLInputElement | null)?.value || 0);
      const rr = Number((this.content.querySelector('#itc-risk-rr') as HTMLInputElement | null)?.value || 0);
      if (!total || !trading || !daily || !rr) return;
      setRiskSettings({
        totalCapital: total,
        tradingCapitalPct: trading / 100,
        dailyLossPct: daily / 100,
        riskRewardRatio: rr,
      });
      return;
    }
  }

  private async runPatternSearch(raw: string): Promise<void> {
    const symbol = raw.trim().toUpperCase();
    if (!symbol) return;
    this.patternLoading = true;
    this.patternResult = null;
    this.chartRange = '1mo';
    this.chartRangeLoading = false;
    this.aiLoading = false;
    this.aiResult = null;
    this.aiError = null;
    this.expandedAi.clear();
    this.renderNow();
    try {
      this.patternResult = await analyzeStockPattern(symbol.endsWith('.NS') ? symbol : `${symbol}.NS`);
    } catch {
      this.patternResult = null;
    } finally {
      this.patternLoading = false;
      this.renderNow();
    }
  }

  private async fetchQuantScoresForSymbols(symbols: string[]): Promise<void> {
    let changed = false;
    for (const sym of symbols) {
      if (this.quantScores.has(sym)) continue;
      try {
        const candles = await fetchCandlesForRange(sym, '3mo');
        if (candles.length < 10) continue;
        const score = computeQuantScore(sym, candles, null);
        this.quantScores.set(sym, score);
        changed = true;
      } catch { /* silent — quant scores are optional */ }
    }
    if (changed) this.renderNow();
  }

  private async fetchFactorScan(): Promise<void> {
    if (this.factorScanLoading || this.factorTopIdeas.length > 0) return;
    this.factorScanLoading = true;

    const NIFTY_SAMPLE = [
      'RELIANCE.NS','TCS.NS','HDFCBANK.NS','INFY.NS','ICICIBANK.NS',
      'HINDUNILVR.NS','ITC.NS','SBIN.NS','BHARTIARTL.NS','KOTAKBANK.NS',
      'LT.NS','AXISBANK.NS','ASIANPAINT.NS','MARUTI.NS','SUNPHARMA.NS',
      'TITAN.NS','BAJFINANCE.NS','WIPRO.NS','HCLTECH.NS','ULTRACEMCO.NS',
    ];

    try {
      // Fetch candles for each stock in batches (using the OHLCV proxy)
      const results: Array<{ symbol: string; factorScore: number; roc3m: number; currentPrice: number }> = [];
      const BATCH = 5;
      for (let i = 0; i < NIFTY_SAMPLE.length; i += BATCH) {
        const batch = NIFTY_SAMPLE.slice(i, i + BATCH);
        const batchResults = await Promise.all(batch.map(async sym => {
          try {
            const candles = await fetchCandlesForRange(sym, '3mo');
            if (candles.length < 15) return null;
            const closes  = candles.map(c => c.close);
            const volumes = candles.map(c => c.volume);
            const n = closes.length;
            const last = closes[n - 1]!;
            const first = closes[0]!;
            const roc = (last - first) / first;
            const momentum = Math.max(-100, Math.min(100, roc * 300));
            const window20 = closes.slice(-20);
            const mean20 = window20.reduce((s, x) => s + x, 0) / window20.length;
            const meanRev = Math.max(-100, Math.min(100, -((last - mean20) / mean20) * 400));
            const vol5  = volumes.slice(-5).reduce((s, x) => s + x, 0) / 5;
            const vol20avg = volumes.slice(-20).reduce((s, x) => s + x, 0) / 20;
            const volFactor = vol20avg > 0 ? Math.max(-50, Math.min(50, ((vol5 / vol20avg) - 1) * 100)) : 0;
            const factorScore = Math.round((momentum * 0.5 + meanRev * 0.3 + volFactor * 0.2) * 10) / 10;
            const roc3m = Math.round(roc * 10000) / 100;
            return { symbol: sym, factorScore, roc3m, currentPrice: last };
          } catch { return null; }
        }));
        for (const r of batchResults) { if (r) results.push(r); }
        // Small pause between batches
        if (i + BATCH < NIFTY_SAMPLE.length) await new Promise(r => setTimeout(r, 200));
      }
      this.factorTopIdeas = results.sort((a, b) => b.factorScore - a.factorScore).slice(0, 8);
    } catch { /* silent */ } finally {
      this.factorScanLoading = false;
      this.renderNow();
    }
  }

  private async switchChartRange(symbol: string, range: ChartRange): Promise<void> {
    this.chartRange = range;
    this.chartRangeLoading = true;
    this.renderNow();
    try {
      const candles = await fetchCandlesForRange(symbol, range);
      if (candles.length > 0 && this.patternResult) {
        this.patternResult = { ...this.patternResult, candles };
      }
    } catch { /* keep existing candles */ }
    finally {
      this.chartRangeLoading = false;
      this.renderNow();
    }
  }

  private async runAiAnalysis(aiKey: string): Promise<void> {
    if (!this.patternResult) return;

    if (!hasAnthropicKey()) {
      this.aiError = 'No API key found — go to Settings → AI Setup and add your Anthropic key.';
      this.aiLoading = false;
      this.aiResult = null;
      this.renderNow();
      return;
    }

    this.aiLoading = true;
    this.aiError = null;
    this.aiResult = null;
    this.renderNow();

    try {
      this.aiResult = await analyzeStock({
        pattern: this.patternResult,
        pulse: this.state.pulse,
        regime: this.state.regime,
      });
    } catch (err) {
      this.aiError = err instanceof Error ? err.message : 'AI analysis failed. Please try again.';
    } finally {
      this.aiLoading = false;
      // Keep the panel expanded
      if (!this.expandedAi.has(aiKey)) this.expandedAi.add(aiKey);
      this.renderNow();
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

  private buildAppHtml(): string {
    return `
    <div class="itc-app${this.themeLight ? ' itc-light' : ''}">
      ${this.renderTopbar()}
      <div class="itc-shell">
        ${this.renderSidebar()}
        <div class="itc-main">
          <div class="itc-pg is-active">
            ${this.renderActivePage()}
          </div>
        </div>
      </div>
      ${this.renderStockModal()}
    </div>`;
  }

  private renderTopbar(): string {
    const tickerItems = [
      { symbol: '^NSEI', name: 'Nifty 50' },
      { symbol: '^BSESN', name: 'Sensex' },
      { symbol: '^NSEBANK', name: 'Bank Nifty' },
      { symbol: '^CNXIT', name: 'Nifty IT' },
      { symbol: 'USDINR=X', name: 'USD/INR' },
      { symbol: 'BZ=F', name: 'Crude' },
    ];
    const ticks = tickerItems.map(({ symbol, name }) => {
      const q = this.state.pulse.find(p => p.symbol === symbol);
      const chgClass = q?.change != null && q.change >= 0 ? 'up' : 'dn';
      const price = q?.price != null ? (q.price > 1000 ? q.price.toLocaleString('en-IN', { maximumFractionDigits: 0 }) : q.price.toFixed(2)) : 'N/A';
      const chg = q?.change != null ? `${q.change >= 0 ? '+' : ''}${q.change.toFixed(2)}%` : '';
      return `<div class="itc-tick"><span class="itc-tick-name">${escapeHtml(name)}</span><span class="itc-tick-val">${escapeHtml(price)}</span>${chg ? `<span class="itc-tick-chg ${chgClass}">${escapeHtml(chg)}</span>` : ''}</div>`;
    }).join('');
    return `<div class="itc-topbar">
    <div class="itc-logo">India<span style="color:var(--accent)">Trade</span>IQ</div>
    <div class="itc-ticker-strip">${ticks}</div>
    <div class="itc-topbar-right">
      <div class="itc-mkt-live"><span class="itc-live-dot"></span>Live</div>
      <div class="itc-time-label">${escapeHtml(formatIstTime())} IST</div>
      <button class="itc-theme-btn" data-toggle-theme>Light / Dark</button>
    </div>
  </div>`;
  }

  private renderSidebar(): string {
    const tradeCount = this.state.opportunityPriority?.items.length || 0;
    const intelCount = (this.state.regime ? 1 : 0) + (this.state.morningCockpit ? 1 : 0) + (this.state.riskControls?.guardrails?.length ? 1 : 0);
    const nav = (page: CopilotPage, icon: string, label: string, count?: number) =>
      `<div class="itc-nav-item${this.activePage === page ? ' is-active' : ''}" data-page="${page}">
        <div class="itc-nav-item-left">
          <svg class="itc-nav-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">${icon}</svg>
          <span class="itc-nav-label">${escapeHtml(label)}</span>
        </div>
        ${count != null && count > 0 ? `<span class="itc-nav-count">${count}</span>` : ''}
      </div>`;

    return `<div class="itc-sidebar">
    <div class="itc-nav-group">
      <div class="itc-nav-group-label">Main</div>
      ${nav('overview', '<rect x="1" y="1" width="6" height="6" rx="1"/><rect x="9" y="1" width="6" height="6" rx="1"/><rect x="1" y="9" width="6" height="6" rx="1"/><rect x="9" y="9" width="6" height="6" rx="1"/>', 'Overview')}
      ${nav('trade-ideas', '<polyline points="1,12 5,6 9,9 13,3 15,5"/>', 'Trade Ideas', tradeCount)}
      ${nav('intelligence', '<circle cx="8" cy="8" r="6"/><line x1="8" y1="4" x2="8" y2="8"/><line x1="8" y1="8" x2="11" y2="11"/>', 'Intelligence', intelCount)}
    </div>
    <div class="itc-nav-divider"></div>
    <div class="itc-nav-group">
      <div class="itc-nav-group-label">My Trading</div>
      ${nav('portfolio', '<rect x="2" y="3" width="12" height="10" rx="1"/><line x1="5" y1="7" x2="11" y2="7"/><line x1="5" y1="10" x2="8" y2="10"/>', 'Portfolio')}
      ${nav('watchlist', '<polygon points="8,2 10,6 14,6.5 11,9.5 11.5,14 8,12 4.5,14 5,9.5 2,6.5 6,6"/>', 'Watchlist')}
      ${nav('journal', '<rect x="3" y="1" width="10" height="14" rx="1"/><line x1="6" y1="5" x2="10" y2="5"/><line x1="6" y1="8" x2="10" y2="8"/><line x1="6" y1="11" x2="8" y2="11"/>', 'Journal')}
      ${nav('ipo', '<circle cx="8" cy="5" r="3"/><path d="M2,14 C2,11 4,10 8,10 C12,10 14,11 14,14"/>', 'IPO Tracker')}
      ${nav('fo', '<path d="M2,12 L6,7 L9,9 L14,3"/><line x1="11" y1="3" x2="14" y2="3"/><line x1="14" y1="3" x2="14" y2="6"/>', 'F&O Analysis')}
    </div>
    <div class="itc-nav-divider"></div>
    <div class="itc-nav-group">
      <div class="itc-nav-group-label">Tools</div>
      ${nav('risk', '<rect x="2" y="8" width="3" height="6" rx="1"/><rect x="6.5" y="5" width="3" height="9" rx="1"/><rect x="11" y="2" width="3" height="12" rx="1"/>', 'Risk Calculator')}
      ${nav('settings', '<circle cx="8" cy="8" r="6"/><line x1="8" y1="5" x2="8" y2="8"/><circle cx="8" cy="11" r=".5" fill="currentColor"/>', 'Settings')}
    </div>
    <div class="itc-sidebar-bottom">
      <div class="itc-profile-row">
        <div class="itc-profile-av">S</div>
        <div>
          <div class="itc-profile-name">Sahithi</div>
          <div class="itc-profile-sub">Pro · ${this.state.pulse.length > 0 ? 'Live' : 'Connecting…'}</div>
        </div>
      </div>
    </div>
  </div>`;
  }

  private renderActivePage(): string {
    switch (this.activePage) {
      case 'overview': return this.renderOverview();
      case 'trade-ideas': return this.renderTradeIdeas();
      case 'intelligence': return this.renderIntelligence();
      case 'portfolio': return this.renderPortfolioPage();
      case 'watchlist': return this.renderWatchlist();
      case 'journal': return this.renderJournal();
      case 'ipo': return this.renderIPO();
      case 'fo': return this.renderFO();
      case 'risk': return this.renderRisk();
      case 'settings': return this.renderSettingsPage();
      default: return this.renderOverview();
    }
  }

  private renderPageBar(title: string, meta: string, actionsHtml: string): string {
    return `<div class="itc-page-bar"><div><div class="itc-page-title">${escapeHtml(title)}</div>${meta ? `<div class="itc-page-meta">${escapeHtml(meta)}</div>` : ''}</div><div class="itc-page-actions">${actionsHtml}</div></div>`;
  }

  private renderOverview(): string {
    const nifty = this.state.pulse.find(i => i.symbol === '^NSEI');
    const ideas = this.state.opportunityPriority?.items || [];
    const holdings = this.state.portfolio || [];
    const totalValue = holdings.reduce((s, h) => s + (h.currentPrice ?? 0) * (h.quantity ?? 0), 0);
    const totalInvested = holdings.reduce((s, h) => s + (h.averagePrice ?? 0) * (h.quantity ?? 0), 0);
    const todayPnl = totalValue - totalInvested;
    const regimeState = this.state.regime?.state;
    const regimeLabel = regimeState === 'trend-up' ? 'Low' : regimeState === 'high-volatility' ? 'High' : 'Medium';
    const regimeColor = regimeLabel === 'Low' ? 'var(--up)' : regimeLabel === 'High' ? 'var(--dn)' : 'var(--warn)';
    const buyCount = ideas.filter(i => i.conviction === 'high').length;
    const sellCount = ideas.filter(i => i.action?.toLowerCase().includes('sell')).length;
    const holdCount = Math.max(0, ideas.length - buyCount - sellCount);

    const visibleSymbols = ideas.slice(0, 4).map(i => i.symbol);
    if (visibleSymbols.length > 0) setTimeout(() => this.fetchQuantScoresForSymbols(visibleSymbols), 100);

    const niftyPrice = nifty?.price != null ? nifty.price.toLocaleString('en-IN', {maximumFractionDigits:0}) : 'N/A';
    const niftyChgClass = nifty?.change != null && nifty.change >= 0 ? 'up' : 'dn';
    const dateStr = new Date().toLocaleDateString('en-IN', {day:'numeric', month:'short', year:'numeric'});

    return `
    ${this.renderPageBar('Overview', `${dateStr} · ${this.state.calendar?.marketStatusLabel || 'NSE/BSE'}`, `<button class="itc-btn" data-refresh>Refresh</button>`)}
    <div class="itc-content">
      <div class="itc-stat-row">
        <div class="itc-stat-card" data-page="watchlist">
          <div class="itc-stat-card-label">Nifty 50</div>
          <div class="itc-stat-card-value ${niftyChgClass}">${escapeHtml(niftyPrice)}</div>
          <div class="itc-stat-card-sub"><span class="${niftyChgClass}">${nifty?.change != null ? `${nifty.change >= 0 ? '+' : ''}${nifty.change.toFixed(2)}%` : 'N/A'}</span> · Today</div>
        </div>
        <div class="itc-stat-card" data-page="portfolio">
          <div class="itc-stat-card-label">Portfolio Value</div>
          <div class="itc-stat-card-value">${formatMoney(totalValue, 0)}</div>
          <div class="itc-stat-card-sub"><span class="${todayPnl >= 0 ? 'up' : 'dn'}">${todayPnl >= 0 ? '+' : ''}${formatMoney(todayPnl, 0)}</span> · P&L</div>
        </div>
        <div class="itc-stat-card" data-page="trade-ideas">
          <div class="itc-stat-card-label">Active Ideas</div>
          <div class="itc-stat-card-value" style="color:var(--accent)">${ideas.length}</div>
          <div class="itc-stat-card-sub">${buyCount} Buy · ${sellCount} Sell · ${holdCount} Hold</div>
        </div>
        <div class="itc-stat-card" data-page="intelligence">
          <div class="itc-stat-card-label">Global Risk</div>
          <div class="itc-stat-card-value" style="color:${regimeColor}">${escapeHtml(regimeLabel)}</div>
          <div class="itc-stat-card-sub"><span style="color:${regimeColor}">${ideas.length > 0 ? ideas.length : 'No'} signals</span> · India impact</div>
        </div>
      </div>
      <div class="itc-two-col">
        <div>${this.renderOverviewTradeTable(ideas.slice(0, 4))}</div>
        <div class="itc-right-col">${this.renderOverviewSignals()}${this.renderOverviewPortfolio()}</div>
      </div>
    </div>`;
  }

  private renderOverviewTradeTable(ideas: OpportunityPrioritySnapshot['items']): string {
    return `<div class="itc-sec-hdr">
    <span class="itc-sec-hdr-title">Trade Ideas</span>
    <span class="itc-sec-hdr-action" data-page="trade-ideas">View all →</span>
  </div>
  <div class="itc-trade-cards">
    <div class="itc-trade-table-hdr">
      <div class="itc-th">Stock</div>
      <div class="itc-th">Action</div>
      <div class="itc-th">Pattern</div>
      <div class="itc-th">Confidence</div>
      <div class="itc-th" style="text-align:right">Entry / SL</div>
    </div>
    ${ideas.length > 0 ? ideas.map(item => this.renderTradeRow(item)).join('') : `<div style="padding:20px;text-align:center;color:var(--t3);font-size:12px">No trade ideas yet — data loading…</div>`}
  </div>`;
  }

  private renderTradeRow(item: OpportunityPrioritySnapshot['items'][0]): string {
    const sym = item.symbol.replace(/\.(NS|BO)$/, '');
    const action = item.conviction === 'high' ? 'BUY' : (item.action?.toLowerCase().includes('sell') ? 'SELL' : 'HOLD');
    const tagClass = action === 'BUY' ? 'itc-tag-buy' : action === 'SELL' ? 'itc-tag-sell' : 'itc-tag-hold';
    const confColor = action === 'BUY' ? 'var(--up)' : action === 'SELL' ? 'var(--dn)' : 'var(--accent)';
    const conf = Math.round((item.confidence || 0));
    const entry = (item as any).entry ? `₹${Math.round((item as any).entry)}` : '';
    const sl = (item as any).stop || (item as any).stopLevel ? ` / SL ₹${Math.round((item as any).stop || (item as any).stopLevel || 0)}` : '';
    return `<div class="itc-trade-row" data-open-stock="${escapeHtml(item.symbol)}">
    <div class="itc-trade-row-main">
      <div><div class="itc-stock-sym">${escapeHtml(sym)}</div><div class="itc-stock-sector">${escapeHtml(item.title || '')}</div></div>
      <div><span class="itc-action-tag ${tagClass}">${action}</span></div>
      <div class="itc-cell-pattern">${escapeHtml(item.reason?.slice(0, 30) || '')}</div>
      <div class="itc-conf-cell"><div class="itc-conf-track"><div class="itc-conf-fill" style="width:${conf}%;background:${confColor}"></div></div><span class="itc-conf-num" style="color:${confColor}">${conf}%</span></div>
      <div style="text-align:right;font-size:10px;color:var(--t3)">${escapeHtml(entry)}${escapeHtml(sl)}</div>
    </div>
  </div>`;
  }

  private renderOverviewSignals(): string {
    interface SignalItem { title: string; impact: string; badge: string; badgeClass: string; barColor: string; detail: string }
    const signals: SignalItem[] = [];
    const regime = this.state.regime;
    if (regime) {
      signals.push({
        title: regime.state === 'trend-up' ? 'Market Trending Up' : regime.state === 'high-volatility' ? 'High Volatility Alert' : 'Market Consolidating',
        impact: regime.summary || 'Market regime analysis',
        badge: regime.state === 'trend-up' ? 'BULL' : regime.state === 'high-volatility' ? 'RISK' : 'WATCH',
        badgeClass: regime.state === 'trend-up' ? 'itc-sig-bull' : regime.state === 'high-volatility' ? 'itc-sig-risk' : 'itc-sig-warn',
        barColor: regime.state === 'trend-up' ? 'var(--up)' : regime.state === 'high-volatility' ? 'var(--dn)' : 'var(--warn)',
        detail: regime.summary || '',
      });
    }
    const cockpit = this.state.morningCockpit;
    if (cockpit?.summary) {
      signals.push({
        title: 'Global Macro Signal',
        impact: cockpit.summary.slice(0, 80),
        badge: 'INFO',
        badgeClass: 'itc-sig-info',
        barColor: 'var(--accent)',
        detail: cockpit.summary,
      });
    }
    const guardrail = this.state.riskControls?.guardrails?.[0];
    if (guardrail) {
      signals.push({
        title: 'Risk Guardrail Active',
        impact: guardrail,
        badge: 'RISK',
        badgeClass: 'itc-sig-risk',
        barColor: 'var(--dn)',
        detail: guardrail,
      });
    }
    const calEvent = this.state.calendar?.eventHeadline;
    if (calEvent) {
      signals.push({
        title: 'Market Event',
        impact: calEvent,
        badge: 'WATCH',
        badgeClass: 'itc-sig-warn',
        barColor: 'var(--warn)',
        detail: calEvent,
      });
    }

    if (signals.length === 0) {
      return `<div class="itc-signal-panel"><div class="itc-signal-row"><div class="itc-sig-content"><div class="itc-sig-title">Signals loading…</div></div></div></div>`;
    }

    return `<div>
    <div class="itc-sec-hdr">
      <span class="itc-sec-hdr-title">Global Signals</span>
      <span class="itc-sec-hdr-action" data-page="intelligence">Full view →</span>
    </div>
    <div class="itc-signal-panel">
      ${signals.slice(0, 4).map((sig, idx) => `
        <div class="itc-signal-row${this.expandedSignals.has(idx) ? ' open' : ''}" data-signal-idx="${idx}">
          <div class="itc-sig-bar" style="background:${sig.barColor}"></div>
          <div class="itc-sig-content">
            <div class="itc-sig-title">${escapeHtml(sig.title)}</div>
            <div class="itc-sig-impact">${escapeHtml(sig.impact)}</div>
            <div class="itc-sig-expanded">${escapeHtml(sig.detail)}</div>
          </div>
          <span class="itc-sig-badge ${sig.badgeClass}">${escapeHtml(sig.badge)}</span>
          <span class="itc-sig-chevron">▾</span>
        </div>
      `).join('')}
    </div>
  </div>`;
  }

  private renderOverviewPortfolio(): string {
    const holdings = this.state.portfolio.slice(0, 4);
    return `<div>
    <div class="itc-sec-hdr">
      <span class="itc-sec-hdr-title">Portfolio</span>
      <span class="itc-sec-hdr-action" data-page="portfolio">Manage →</span>
    </div>
    <div class="itc-port-panel">
      ${holdings.length > 0 ? holdings.map(h => {
        const val = (h.currentPrice ?? 0) * (h.quantity ?? 0);
        const pnl = val - (h.averagePrice ?? 0) * (h.quantity ?? 0);
        return `<div class="itc-port-row">
          <div><div class="itc-port-sym">${escapeHtml(h.name || h.symbol)}</div><div class="itc-port-shares">${h.quantity} shares</div></div>
          <div><div class="itc-port-val">${formatMoney(val, 0)}</div><div class="itc-port-pnl ${pnl >= 0 ? 'up' : 'dn'}">${pnl >= 0 ? '+' : ''}${formatMoney(pnl, 0)}</div></div>
        </div>`;
      }).join('') : `<div style="padding:16px;text-align:center;color:var(--t3);font-size:12px">No holdings yet</div>`}
    </div>
  </div>`;
  }

  private renderTradeIdeas(): string {
    const allIdeas = [
      ...(this.state.opportunityPriority?.items || []),
      ...(this.state.intraday?.items.map(i => ({
        symbol: i.symbol,
        title: i.name || i.symbol,
        action: i.actionPlan,
        conviction: (i.confidence >= 70 ? 'high' : 'medium') as 'high' | 'medium',
        confidence: i.confidence,
        reason: i.rationale,
        entry: i.price,
      })) || []),
    ];
    const filtered = this.tradeFilter === 'all' ? allIdeas :
      this.tradeFilter === 'buy' ? allIdeas.filter(i => i.conviction === 'high') :
      this.tradeFilter === 'sell' ? allIdeas.filter(i => i.action?.toLowerCase().includes('sell')) :
      allIdeas.filter(i => i.conviction !== 'high' && !i.action?.toLowerCase().includes('sell'));

    const filterChip = (f: string, label: string) =>
      `<span class="itc-filter-chip${this.tradeFilter === f ? ' active' : ''}" data-filter-trade="${f}">${label}</span>`;

    return `
    ${this.renderPageBar('Trade Ideas', `${allIdeas.length} ideas · ${new Date().toLocaleDateString('en-IN',{day:'numeric',month:'short'})}`, '')}
    <div class="itc-content">
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        ${filterChip('all','All')}${filterChip('buy','Buy')}${filterChip('sell','Sell')}${filterChip('hold','Hold')}
      </div>
      <div class="itc-trade-cards">
        <div class="itc-trade-table-hdr">
          <div class="itc-th">Stock</div>
          <div class="itc-th">Action</div>
          <div class="itc-th">Pattern</div>
          <div class="itc-th">Confidence</div>
          <div class="itc-th" style="text-align:right">Entry / SL</div>
        </div>
        ${filtered.length > 0 ? filtered.map(item => this.renderTradeRow(item as any)).join('') : `<div style="padding:20px;text-align:center;color:var(--t3);font-size:12px">No ideas match filter</div>`}
      </div>
      ${this.renderAnalyseAnyStock()}
      ${this.renderFactorScanSection()}
    </div>`;
  }

  private renderAnalyseAnyStock(): string {
    const POPULAR_STOCKS_LOCAL = ['RELIANCE.NS', 'HDFCBANK.NS', 'TCS.NS', 'INFY.NS', 'SBIN.NS', 'ICICIBANK.NS'];
    const searchArea = this.patternLoading
      ? `<div class="itc-loading">Loading chart data…</div>`
      : this.patternResult
        ? this.renderPatternResult(this.patternResult)
        : '';
    return `<div class="itc-intel-panel">
    <div class="itc-sec-hdr"><span class="itc-sec-hdr-title">Analyse Any Stock</span></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
      ${POPULAR_STOCKS_LOCAL.map(s => `<button class="itc-filter-chip" data-quick-symbol="${escapeHtml(s)}">${escapeHtml(s.replace('.NS',''))}</button>`).join('')}
    </div>
    <div style="display:flex;gap:8px">
      <input id="itc-setup-search" value="${escapeHtml(this.setupSearch)}" placeholder="NSE symbol (e.g. TATAMOTORS)" style="flex:1;background:var(--s2);border:1px solid var(--b2);border-radius:4px;padding:6px 10px;font-size:13px;color:var(--t1);outline:none" />
      <button class="itc-btn itc-btn-primary" data-run-search="1">Analyse</button>
    </div>
    ${searchArea}
  </div>`;
  }

  private renderIntelligence(): string {
    const cockpitSummary = this.state.morningCockpit?.summary || 'Global macro data loading…';
    const regime = this.state.regime;
    const guardrails = this.state.riskControls?.guardrails || [];
    const sectors = this.state.pulse.filter(p => ['HDFCBANK.NS','INFY.NS','SUNPHARMA.NS','RELIANCE.NS','TATAMOTORS.NS'].includes(p.symbol));

    return `
    ${this.renderPageBar('Intelligence', 'Global macro · Regime · Sectors · Signals', '')}
    <div class="itc-content">
      <div class="itc-intel-grid">
        <div class="itc-intel-panel">
          <div class="itc-rp-label">Global Macro</div>
          <div style="font-size:12px;color:var(--t2);line-height:1.7">${escapeHtml(cockpitSummary)}</div>
          ${regime ? `<div style="margin-top:10px;font-size:11px;color:var(--t3)">${escapeHtml(regime.summary || '')}</div>` : ''}
        </div>
        <div class="itc-intel-panel">
          <div class="itc-rp-label">Risk Guardrails</div>
          ${guardrails.length > 0 ? `<ul style="list-style:none;padding:0;display:flex;flex-direction:column;gap:6px">${guardrails.map(g => `<li style="font-size:12px;color:var(--t2);padding-left:8px;border-left:2px solid var(--dn)">${escapeHtml(g)}</li>`).join('')}</ul>` : `<div style="font-size:12px;color:var(--t3)">No active guardrails</div>`}
        </div>
        <div class="itc-intel-panel">
          <div class="itc-rp-label">Sector Pulse</div>
          ${sectors.length > 0 ? sectors.map(s => {
            const chg = s.change ?? 0;
            return `<div style="display:flex;justify-content:space-between;padding:4px 0;font-size:12px"><span style="color:var(--t2)">${escapeHtml(s.symbol.replace('.NS',''))}</span><span class="${chg >= 0 ? 'up' : 'dn'}">${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%</span></div>`;
          }).join('') : `<div style="font-size:12px;color:var(--t3)">Loading sector data…</div>`}
        </div>
        <div class="itc-intel-panel">
          <div class="itc-rp-label">Market Regime</div>
          ${regime ? `
            <div style="font-size:24px;font-weight:600;font-family:var(--font-mono);margin-bottom:6px;color:${regime.state === 'trend-up' ? 'var(--up)' : regime.state === 'high-volatility' ? 'var(--dn)' : 'var(--warn)'}">${escapeHtml(regime.state === 'trend-up' ? 'BULLISH' : regime.state === 'high-volatility' ? 'VOLATILE' : 'NEUTRAL')}</div>
            <div style="font-size:11px;color:var(--t3)">${escapeHtml(regime.posture || regime.state)}</div>
          ` : `<div style="font-size:12px;color:var(--t3)">Regime loading…</div>`}
        </div>
      </div>
    </div>`;
  }

  private renderPortfolioPage(): string {
    const holdings = this.state.portfolio;
    const summaryInvested = holdings.reduce((sum, h) => sum + h.averagePrice * h.quantity, 0);
    const summaryCurrent = holdings.reduce((sum, h) => sum + (h.currentPrice || 0) * h.quantity, 0);
    const pnl = summaryCurrent - summaryInvested;
    const pnlPct = summaryInvested > 0 ? (pnl / summaryInvested) * 100 : 0;

    return `
    ${this.renderPageBar('Portfolio', `${holdings.length} holdings · Upstox linked`, `<button class="itc-btn">Export</button>`)}
    <div class="itc-content">
      <div class="itc-stat-row">
        <div class="itc-stat-card"><div class="itc-stat-card-label">Total Value</div><div class="itc-stat-card-value">${formatMoney(summaryCurrent, 0)}</div><div class="itc-stat-card-sub">Current value</div></div>
        <div class="itc-stat-card"><div class="itc-stat-card-label">Today P&L</div><div class="itc-stat-card-value ${pnl >= 0 ? 'up' : 'dn'}">${formatMoney(pnl, 0)}</div><div class="itc-stat-card-sub">Unrealized</div></div>
        <div class="itc-stat-card"><div class="itc-stat-card-label">Invested</div><div class="itc-stat-card-value">${formatMoney(summaryInvested, 0)}</div><div class="itc-stat-card-sub">Total cost</div></div>
        <div class="itc-stat-card"><div class="itc-stat-card-label">Returns</div><div class="itc-stat-card-value ${pnlPct >= 0 ? 'up' : 'dn'}">${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%</div><div class="itc-stat-card-sub">All time</div></div>
      </div>
      <div class="itc-trade-cards">
        <div style="display:grid;grid-template-columns:1fr 60px 80px 80px 90px 90px;gap:0;padding:7px 14px;border-bottom:1px solid var(--b1);background:var(--s2)">
          <div class="itc-th">Stock</div><div class="itc-th">Qty</div><div class="itc-th">Avg</div><div class="itc-th">Current</div><div class="itc-th">Value</div><div class="itc-th">P&L</div>
        </div>
        ${holdings.length > 0 ? holdings.map(h => {
          const val = (h.currentPrice || 0) * h.quantity;
          const costBasis = h.averagePrice * h.quantity;
          const hPnl = val - costBasis;
          const hPnlPct = costBasis > 0 ? (hPnl / costBasis) * 100 : 0;
          return `<div style="display:grid;grid-template-columns:1fr 60px 80px 80px 90px 90px;gap:0;padding:10px 14px;border-bottom:1px solid var(--b1);align-items:center">
            <div><div class="itc-stock-sym">${escapeHtml(h.symbol.replace(/\.(NS|BO)$/, ''))}</div><div class="itc-stock-sector">${escapeHtml(h.name || '')}</div></div>
            <div style="font-size:12px;font-family:var(--font-mono);color:var(--t2)">${h.quantity}</div>
            <div style="font-size:12px;font-family:var(--font-mono);color:var(--t2)">${formatMoney(h.averagePrice, 0)}</div>
            <div style="font-size:12px;font-family:var(--font-mono);color:var(--t1)">${formatMoney(h.currentPrice, 0)}</div>
            <div style="font-size:12px;font-family:var(--font-mono);color:var(--t1)">${formatMoney(val, 0)}</div>
            <div style="font-size:12px;font-family:var(--font-mono)" class="${hPnl >= 0 ? 'up' : 'dn'}">${hPnl >= 0 ? '+' : ''}${formatMoney(hPnl, 0)}<br><span style="font-size:10px">${hPnlPct.toFixed(1)}%</span></div>
          </div>`;
        }).join('') : `<div style="padding:30px;text-align:center;color:var(--t3)">No holdings. Add a stock below.</div>`}
      </div>
      <div class="itc-intel-panel">
        <div class="itc-sec-hdr"><span class="itc-sec-hdr-title">Add a Stock</span></div>
        <div style="display:grid;grid-template-columns:1fr 80px 100px auto;gap:8px;align-items:end">
          <input id="itc-portfolio-symbol" placeholder="INFY.NS" style="background:var(--s2);border:1px solid var(--b2);border-radius:4px;padding:6px 10px;font-size:13px;color:var(--t1);outline:none" />
          <input id="itc-portfolio-qty" type="number" placeholder="Qty" style="background:var(--s2);border:1px solid var(--b2);border-radius:4px;padding:6px 10px;font-size:13px;color:var(--t1);outline:none" />
          <input id="itc-portfolio-avg" type="number" placeholder="Avg ₹" style="background:var(--s2);border:1px solid var(--b2);border-radius:4px;padding:6px 10px;font-size:13px;color:var(--t1);outline:none" />
          <button class="itc-btn itc-btn-primary" data-add-portfolio="1">+ Add</button>
        </div>
      </div>
    </div>`;
  }

  private renderWatchlist(): string {
    const watchlistSymbols = ['RELIANCE.NS','HDFCBANK.NS','ICICIBANK.NS','SBIN.NS','TCS.NS','INFY.NS','LT.NS','SUNPHARMA.NS','TATAMOTORS.NS','BHARTIARTL.NS'];
    const filtered = watchlistSymbols.filter(s =>
      !this.watchlistSearch || s.toLowerCase().includes(this.watchlistSearch.toLowerCase())
    );
    return `
    ${this.renderPageBar('Watchlist', `${watchlistSymbols.length} stocks`, `<input id="itc-watchlist-search" placeholder="Search…" value="${escapeHtml(this.watchlistSearch)}" style="background:var(--s2);border:1px solid var(--b2);border-radius:4px;padding:4px 10px;font-size:12px;color:var(--t1);outline:none;width:140px" />`)}
    <div class="itc-content">
      <div class="itc-wl-grid">
        ${filtered.map(sym => {
          const q = this.state.pulse.find(p => p.symbol === sym);
          const name = sym.replace('.NS','');
          const price = q?.price != null ? q.price.toLocaleString('en-IN',{maximumFractionDigits:2}) : 'N/A';
          const chg = q?.change ?? 0;
          return `<div class="itc-wl-card" data-open-stock="${escapeHtml(sym)}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:6px">
              <div class="itc-stock-sym">${escapeHtml(name)}</div>
              <span class="${chg >= 0 ? 'up' : 'dn'}" style="font-size:11px;font-family:var(--font-mono)">${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%</span>
            </div>
            <div style="font-size:16px;font-weight:600;font-family:var(--font-mono);color:var(--t1)">${escapeHtml(price)}</div>
            <div class="itc-stock-sector" style="margin-top:4px">NSE · Click to analyse</div>
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }

  private renderJournal(): string {
    const paperStats = getPaperTradeStats();
    const openTrades = getOpenTrades();
    const closedTrades = getClosedTrades();
    const exitTrade = this.exitTradeId ? openTrades.find(t => t.id === this.exitTradeId) : null;

    const filterChip = (f: string, label: string) =>
      `<span class="itc-filter-chip${this.journalFilter === f ? ' active' : ''}" data-filter-journal="${f}">${label}</span>`;

    const filteredClosed = this.journalFilter === 'winners' ? closedTrades.filter(t => (t.pnl || 0) >= 0) :
      this.journalFilter === 'losers' ? closedTrades.filter(t => (t.pnl || 0) < 0) : closedTrades;

    return `
    ${this.renderPageBar('Trade Journal', `${closedTrades.length} closed · ${paperStats.winRate}% win rate`, `<button class="itc-btn itc-btn-primary" data-practice-form-toggle="1">+ Log Trade</button>`)}
    <div class="itc-content">
      <div class="itc-stat-row">
        <div class="itc-stat-card"><div class="itc-stat-card-label">Total Trades</div><div class="itc-stat-card-value">${paperStats.totalTrades}</div><div class="itc-stat-card-sub">All time</div></div>
        <div class="itc-stat-card"><div class="itc-stat-card-label">Win Rate</div><div class="itc-stat-card-value ${paperStats.winRate >= 50 ? 'up' : 'dn'}">${paperStats.winRate}%</div><div class="itc-stat-card-sub">Closed trades</div></div>
        <div class="itc-stat-card"><div class="itc-stat-card-label">Today P&L</div><div class="itc-stat-card-value ${paperStats.dailyPnl >= 0 ? 'up' : 'dn'}">${formatMoney(paperStats.dailyPnl, 0)}</div><div class="itc-stat-card-sub">Practice</div></div>
        <div class="itc-stat-card"><div class="itc-stat-card-label">Progress</div><div class="itc-stat-card-value" style="color:var(--accent)">${paperStats.progressToTarget}/50</div><div class="itc-stat-card-sub">Target trades</div></div>
      </div>

      ${openTrades.length > 0 ? `<div class="itc-intel-panel">
        <div class="itc-sec-hdr"><span class="itc-sec-hdr-title">Open Trades</span></div>
        ${openTrades.map(t => `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--b1)">
          <div><div class="itc-stock-sym">${escapeHtml(t.symbol)}</div><div class="itc-stock-sector">${t.quantity} @ ${formatMoney(t.entryPrice, 2)} · SL ${formatMoney(t.stopLoss, 2)}</div></div>
          <button class="itc-btn" data-open-exit="${escapeHtml(t.id)}">Exit</button>
        </div>`).join('')}
      </div>` : ''}

      ${this.showPracticeForm ? `<div class="itc-intel-panel">
        <div class="itc-sec-hdr"><span class="itc-sec-hdr-title">New Trade</span></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
          <input id="itc-practice-symbol" placeholder="RELIANCE.NS" style="background:var(--s2);border:1px solid var(--b2);border-radius:4px;padding:6px 10px;font-size:13px;color:var(--t1);outline:none" />
          <select id="itc-practice-direction" style="background:var(--s2);border:1px solid var(--b2);border-radius:4px;padding:6px 10px;font-size:13px;color:var(--t1)"><option>BUY</option><option>SELL</option></select>
          <input id="itc-practice-entry" type="number" placeholder="Entry ₹" style="background:var(--s2);border:1px solid var(--b2);border-radius:4px;padding:6px 10px;font-size:13px;color:var(--t1);outline:none" />
          <input id="itc-practice-stop" type="number" placeholder="Stop Loss ₹" style="background:var(--s2);border:1px solid var(--b2);border-radius:4px;padding:6px 10px;font-size:13px;color:var(--t1);outline:none" />
        </div>
        <textarea id="itc-practice-notes" placeholder="Notes…" style="width:100%;background:var(--s2);border:1px solid var(--b2);border-radius:4px;padding:6px 10px;font-size:12px;color:var(--t1);resize:vertical;min-height:60px;margin-bottom:8px"></textarea>
        <button class="itc-btn itc-btn-primary" data-save-practice="1">Save Trade</button>
      </div>` : ''}

      ${exitTrade ? `<div class="itc-intel-panel">
        <div class="itc-sec-hdr"><span class="itc-sec-hdr-title">Exit — ${escapeHtml(exitTrade.symbol)}</span></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
          <input id="itc-exit-price" type="number" value="${exitTrade.entryPrice}" style="background:var(--s2);border:1px solid var(--b2);border-radius:4px;padding:6px 10px;font-size:13px;color:var(--t1);outline:none" />
          <select id="itc-exit-reason" style="background:var(--s2);border:1px solid var(--b2);border-radius:4px;padding:6px 10px;font-size:13px;color:var(--t1)"><option>Target hit</option><option>Stop loss hit</option><option>Manual exit</option></select>
        </div>
        <div style="display:flex;gap:8px">
          <button class="itc-btn itc-btn-primary" data-confirm-exit="1">Confirm Exit</button>
          <button class="itc-btn" data-cancel-exit="1">Cancel</button>
        </div>
      </div>` : ''}

      <div class="itc-trade-cards">
        <div style="display:flex;gap:6px;padding:8px 14px;border-bottom:1px solid var(--b1);background:var(--s2)">
          ${filterChip('all','All')}${filterChip('winners','Winners')}${filterChip('losers','Losers')}
        </div>
        ${filteredClosed.slice(0, 20).map(t => `<div style="padding:10px 14px;border-bottom:1px solid var(--b1);display:flex;justify-content:space-between;align-items:center">
          <div>
            <div style="font-size:12px;font-weight:600;font-family:var(--font-mono)">${escapeHtml(t.symbol)} · ${escapeHtml(t.direction)}</div>
            <div style="font-size:11px;color:var(--t3)">${formatMoney(t.entryPrice,2)} → ${formatMoney(t.exitPrice || 0,2)}</div>
          </div>
          <div class="${(t.pnl||0) >= 0 ? 'up' : 'dn'}" style="font-family:var(--font-mono);font-weight:600">${(t.pnl||0) >= 0 ? '+' : ''}${formatMoney(t.pnl||0,0)}</div>
        </div>`).join('') || `<div style="padding:20px;text-align:center;color:var(--t3)">No closed trades yet</div>`}
      </div>
    </div>`;
  }

  private renderIPO(): string {
    return `
    ${this.renderPageBar('IPO Tracker', 'Open · Upcoming · Listed', '')}
    <div class="itc-content">
      <div class="itc-intel-grid" style="grid-template-columns:1fr 1fr 1fr">
        <div class="itc-intel-panel">
          <div class="itc-rp-label">Open Now</div>
          <div class="itc-stock-sym" style="margin-bottom:4px">Ola Electric 2.0</div>
          <div style="font-size:12px;color:var(--t2);margin-bottom:8px">Price Band: ₹72–76</div>
          <div style="display:flex;justify-content:space-between;font-size:11px"><span style="color:var(--t3)">GMP</span><span class="up">+₹18</span></div>
          <div class="itc-conf-track" style="margin-top:6px"><div class="itc-conf-fill" style="width:85%;background:var(--up)"></div></div>
          <div style="font-size:10px;color:var(--t3);margin-top:4px">85× subscribed</div>
        </div>
        <div class="itc-intel-panel">
          <div class="itc-rp-label">Upcoming</div>
          <div class="itc-stock-sym" style="margin-bottom:4px">Meesho</div>
          <div style="font-size:12px;color:var(--t2);margin-bottom:8px">Price Band: TBD</div>
          <div style="display:flex;justify-content:space-between;font-size:11px"><span style="color:var(--t3)">GMP</span><span class="warn">Unlisted</span></div>
          <div style="font-size:10px;color:var(--t3);margin-top:8px">Opens: Q2 2026</div>
        </div>
        <div class="itc-intel-panel">
          <div class="itc-rp-label">Recently Listed</div>
          <div class="itc-stock-sym" style="margin-bottom:4px">NTPC Green</div>
          <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px"><span style="color:var(--t3)">Issue Price</span><span>₹108</span></div>
          <div style="display:flex;justify-content:space-between;font-size:11px"><span style="color:var(--t3)">Listing Gain</span><span class="up">+23.1%</span></div>
        </div>
      </div>
    </div>`;
  }

  private renderFO(): string {
    return `
    ${this.renderPageBar('F&O Analysis', 'Options chain · PCR · Max Pain', '')}
    <div class="itc-content">
      <div class="itc-stat-row">
        <div class="itc-stat-card"><div class="itc-stat-card-label">PCR</div><div class="itc-stat-card-value">1.28</div><div class="itc-stat-card-sub">Put/Call ratio</div></div>
        <div class="itc-stat-card"><div class="itc-stat-card-label">ATM Strike</div><div class="itc-stat-card-value" style="color:var(--accent)">24,300</div><div class="itc-stat-card-sub">Nifty nearest</div></div>
        <div class="itc-stat-card"><div class="itc-stat-card-label">Max Pain</div><div class="itc-stat-card-value">24,200</div><div class="itc-stat-card-sub">Expiry target</div></div>
        <div class="itc-stat-card"><div class="itc-stat-card-label">India VIX</div><div class="itc-stat-card-value">${this.state.pulse.find(p=>p.symbol==='^INDIAVIX')?.price?.toFixed(1) ?? '14.2'}</div><div class="itc-stat-card-sub">Implied vol</div></div>
      </div>
      <div class="itc-intel-panel">
        <div class="itc-rp-label">Options Chain — Nifty (Weekly)</div>
        <div style="font-size:11px;color:var(--t3);margin-bottom:8px">Live options data requires F&O subscription — showing sample data</div>
        <div style="display:grid;grid-template-columns:80px 70px 80px 80px 70px 80px;font-size:10px;font-weight:600;color:var(--t3);text-transform:uppercase;letter-spacing:.06em;padding:4px 0;border-bottom:1px solid var(--b1)">
          <span>CE OI</span><span>CE Chg</span><span>Strike</span><span>PE Chg</span><span>PE OI</span><span>PCR</span>
        </div>
        ${[24500,24400,24300,24200,24100].map(strike => `
          <div style="display:grid;grid-template-columns:80px 70px 80px 80px 70px 80px;font-size:11px;font-family:var(--font-mono);padding:5px 0;border-bottom:1px solid var(--b1);align-items:center">
            <span style="color:var(--t2)">${(Math.random()*5+1).toFixed(1)}L</span>
            <span class="dn">-${(Math.random()*20).toFixed(0)}K</span>
            <span style="color:var(--t1);font-weight:600">${strike.toLocaleString()}</span>
            <span class="up">+${(Math.random()*20).toFixed(0)}K</span>
            <span style="color:var(--t2)">${(Math.random()*8+2).toFixed(1)}L</span>
            <span style="color:var(--accent)">${(Math.random()*0.5+1).toFixed(2)}</span>
          </div>
        `).join('')}
      </div>
    </div>`;
  }

  private renderRisk(): string {
    const settings = getRiskSettings();
    const paperStats = getPaperTradeStats();
    return `
    ${this.renderPageBar('Risk Calculator', 'Position sizing · Daily limits · Guardrails', '')}
    <div class="itc-content">
      <div class="itc-intel-grid">
        <div class="itc-intel-panel">
          <div class="itc-rp-label">Current Settings</div>
          <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:14px">
            <div class="itc-calc-field"><label class="itc-calc-label">Total Capital (₹)</label><input class="itc-calc-input" id="itc-risk-total" type="number" value="${settings.totalCapital}" /></div>
            <div class="itc-calc-field"><label class="itc-calc-label">Trading Capital %</label><input class="itc-calc-input" id="itc-risk-trading" type="number" value="${Math.round(settings.tradingCapitalPct * 100)}" /></div>
            <div class="itc-calc-field"><label class="itc-calc-label">Max Daily Loss %</label><input class="itc-calc-input" id="itc-risk-daily" type="number" value="${Math.round(settings.dailyLossPct * 100)}" /></div>
            <div class="itc-calc-field"><label class="itc-calc-label">Risk : Reward</label><input class="itc-calc-input" id="itc-risk-rr" type="number" value="${settings.riskRewardRatio}" /></div>
          </div>
          <button class="itc-btn itc-btn-primary" data-save-risk="1">Save Settings</button>
        </div>
        <div class="itc-intel-panel">
          <div class="itc-rp-label">Risk Health</div>
          <div class="itc-metric" style="margin-bottom:14px">
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px"><span style="color:var(--t2)">Daily Loss Used</span><strong>${Math.round(paperStats.dailyLimitUsed)}%</strong></div>
            <div class="itc-conf-track"><div class="itc-conf-fill" style="width:${Math.min(100,paperStats.dailyLimitUsed)}%;background:${paperStats.dailyLimitUsed > 75 ? 'var(--dn)' : paperStats.dailyLimitUsed > 50 ? 'var(--warn)' : 'var(--up)'}"></div></div>
          </div>
          <div class="itc-metric">
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px"><span style="color:var(--t2)">Practice Trades</span><strong>${paperStats.progressToTarget} / 50</strong></div>
            <div class="itc-conf-track"><div class="itc-conf-fill" style="width:${Math.min(100,(paperStats.progressToTarget/50)*100)}%;background:var(--accent)"></div></div>
          </div>
          <div style="margin-top:14px">
            <div class="itc-rp-label">Risk Guardrails</div>
            <ul style="list-style:none;padding:0;margin-top:8px;display:flex;flex-direction:column;gap:6px">
              ${(this.state.riskControls?.guardrails || ['Loading risk rules…']).slice(0,3).map(g => `<li style="font-size:12px;color:var(--t2);padding-left:8px;border-left:2px solid var(--b3)">${escapeHtml(g)}</li>`).join('')}
            </ul>
          </div>
        </div>
      </div>
    </div>`;
  }

  private renderSettingsPage(): string {
    const hasKey = hasAnthropicKey();
    const currentKey = getAnthropicKey();
    const maskedKey = currentKey ? `sk-ant-…${currentKey.slice(-6)}` : '';

    return `
    ${this.renderPageBar('Settings', 'AI · Connections · Notifications', '')}
    <div class="itc-content">
      <div class="itc-intel-grid">
        <div class="itc-intel-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
            <div class="itc-rp-label" style="margin-bottom:0">AI Analysis</div>
            <span style="font-size:10px;padding:2px 8px;border-radius:3px;${hasKey ? 'background:var(--up-dim);color:var(--up);border:1px solid #16a34a40' : 'background:var(--dn-dim);color:var(--dn);border:1px solid #dc262640'}">${hasKey ? '✓ Connected' : 'Not set'}</span>
          </div>
          ${hasKey ? `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
              <span style="font-size:12px;color:var(--t2)">Key: <strong>${escapeHtml(maskedKey)}</strong></span>
              <button class="itc-btn" data-clear-api-key="1">Remove</button>
            </div>
            <p style="font-size:11px;color:var(--t3)">Go to Trade Ideas → select any stock → analyse to use AI.</p>
          ` : `
            <div style="display:flex;gap:8px;margin-bottom:8px">
              <input id="itc-api-key-input" type="password" placeholder="sk-ant-api03-…" style="flex:1;background:var(--s2);border:1px solid var(--b2);border-radius:4px;padding:6px 10px;font-size:13px;color:var(--t1);outline:none" autocomplete="off" />
              <button class="itc-btn itc-btn-primary" data-save-api-key="1">Save</button>
            </div>
            <p style="font-size:11px;color:var(--t3)">Get your key at console.anthropic.com · Stored only in your browser.</p>
          `}
        </div>
        <div class="itc-intel-panel">
          <div class="itc-rp-label">Connections</div>
          <div style="display:flex;flex-direction:column;gap:8px">
            <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--b1)">
              <div style="font-size:13px;font-weight:500">Upstox</div>
              <span style="font-size:10px;background:var(--up-dim);color:var(--up);border:1px solid #16a34a40;padding:2px 8px;border-radius:3px">✓ Linked</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0">
              <div style="font-size:13px;font-weight:500">World Monitor</div>
              <span style="font-size:10px;background:var(--up-dim);color:var(--up);border:1px solid #16a34a40;padding:2px 8px;border-radius:3px">✓ Active</span>
            </div>
          </div>
        </div>
      </div>
    </div>`;
  }

  private renderStockModal(): string {
    if (!this.stockModalOpen) return '';
    const sym = this.stockModalSymbol.replace(/\.(NS|BO)$/, '');
    const pattern = this.stockModalPattern;
    const ranges: ChartRange[] = ['1mo', '3mo', '6mo', '1y'];
    const rangeLabels: Record<ChartRange, string> = { '1mo': '1M', '3mo': '3M', '6mo': '6M', '1y': '1Y', '2y': '2Y' };

    return `<div class="itc-stock-modal is-open">
    <div class="itc-modal-topbar">
      <span class="itc-modal-back" data-close-stock-modal>← Back</span>
      <span class="itc-modal-symbol">${escapeHtml(sym)}</span>
      <span class="itc-modal-exchange">NSE</span>
      <div style="display:flex;gap:2px;margin-left:auto">
        ${ranges.map(r => `<button class="itc-btn${this.chartRange === r ? ' itc-btn-primary' : ''}" data-chart-range="${r}" style="padding:3px 8px;font-size:10px">${rangeLabels[r]}</button>`).join('')}
      </div>
    </div>
    <div class="itc-modal-body">
      <div class="itc-modal-left">
        <div id="itc-tv-chart" style="flex:1;height:100%;min-height:300px;background:#070b0f"></div>
      </div>
      <div class="itc-modal-right">
        ${this.stockModalLoading ? `<div class="itc-loading">Analysing ${escapeHtml(sym)}…</div>` :
          pattern ? this.renderModalAnalysis(pattern) :
          `<div style="color:var(--t3);font-size:12px;padding:20px">Analysis not available</div>`}
      </div>
    </div>
  </div>`;
  }

  private renderModalAnalysis(pattern: PatternResult): string {
    const tone = actionTone(pattern.suggestedAction);
    const slPoints = pattern.suggestedSL != null ? Math.abs(pattern.currentPrice - pattern.suggestedSL) : 0;
    const qty = slPoints > 0 ? Math.max(1, Math.round((this.state.riskControls?.maxRiskPerTradeRs || 0) / slPoints)) : 0;

    return `
    <div class="itc-rp-label">Pattern Analysis</div>
    <div class="itc-verdict-row">
      <div class="itc-verd-item"><div class="itc-verd-label">Action</div><div class="itc-verd-val" style="color:${tone === 'buy' ? 'var(--up)' : tone === 'caution' ? 'var(--dn)' : 'var(--accent)'}">${escapeHtml(pattern.suggestedAction)}</div></div>
      <div class="itc-verd-item"><div class="itc-verd-label">Confidence</div><div class="itc-verd-val">${escapeHtml(pattern.confidence)}</div></div>
      <div class="itc-verd-item"><div class="itc-verd-label">Pattern</div><div class="itc-verd-val" style="font-size:11px">${escapeHtml(pattern.pattern)}</div></div>
    </div>
    <div class="itc-explanation" style="margin:12px 0">${escapeHtml(pattern.explanation)}</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0">
      <div class="itc-verd-item"><div class="itc-verd-label">Entry</div><div class="itc-verd-val">${formatMoney(pattern.suggestedEntry, 2)}</div></div>
      <div class="itc-verd-item"><div class="itc-verd-label">Stop Loss</div><div class="itc-verd-val" style="color:var(--dn)">${formatMoney(pattern.suggestedSL, 2)}</div></div>
      <div class="itc-verd-item"><div class="itc-verd-label">Target</div><div class="itc-verd-val" style="color:var(--up)">${formatMoney(pattern.suggestedTarget, 2)}</div></div>
      <div class="itc-verd-item"><div class="itc-verd-label">Qty (risk)</div><div class="itc-verd-val">${qty > 0 ? qty : '—'}</div></div>
    </div>
    <div class="itc-ind-row" style="margin-bottom:12px">
      ${pattern.atSupport ? '<span class="itc-ind-tag itc-ind-up">Near Support</span>' : ''}
      ${pattern.atResistance ? '<span class="itc-ind-tag itc-ind-dn">Near Resistance</span>' : ''}
      <span class="itc-ind-tag">${escapeHtml(pattern.durationDays)}</span>
    </div>
    <button class="itc-btn itc-btn-primary" data-practice-symbol="${escapeHtml(pattern.symbol)}" style="width:100%">Paper Trade this Setup</button>
    ${this.expandedAi.has('modal-ai') ? this.renderAiPanel() : `<button class="itc-btn" data-ai-expand="modal-ai" style="width:100%;margin-top:8px">🤖 AI Analysis</button>`}
  `;
  }

  private async openStockModal(symbol: string): Promise<void> {
    this.stockModalOpen = true;
    this.stockModalSymbol = symbol;
    this.stockModalLoading = true;
    this.stockModalPattern = null;
    this.chartRange = '1mo';
    this.aiResult = null;
    this.expandedAi.clear();
    this.renderNow();
    try {
      const sym = symbol.endsWith('.NS') || symbol.startsWith('^') ? symbol : `${symbol}.NS`;
      this.stockModalPattern = await analyzeStockPattern(sym);
      // Update patternResult so mountChart works
      this.patternResult = this.stockModalPattern;
    } catch { /* silent */ }
    finally {
      this.stockModalLoading = false;
      this.renderNow();
    }
  }

  private closeStockModal(): void {
    this.stockModalOpen = false;
    this.destroyChart();
    this.renderNow();
  }

  // Immediate render — bypasses debounce. Use for user interactions (tab clicks, button presses).
  private renderNow(): void {
    this.destroyChart();
    this.content.innerHTML = this.buildAppHtml();
    requestAnimationFrame(() => this.mountChart());
  }

  private renderApp(): void {
    // Destroy any existing chart before re-render replaces the DOM
    this.destroyChart();
    this.setContent(this.buildAppHtml());
    // Mount chart after DOM update
    requestAnimationFrame(() => this.mountChart());
  }

  private destroyChart(): void {
    if (this.chartCleanup) {
      this.chartCleanup();
      this.chartCleanup = null;
    }
  }

  private mountChart(): void {
    const container = this.content.querySelector<HTMLElement>('#itc-tv-chart');
    if (!container || !this.patternResult?.candles.length) return;
    this.chartCleanup = mountTVChart(container, this.patternResult.candles, { height: 230, showVolume: true });
  }


  private renderFactorScanSection(): string {
    // Trigger scan in background
    setTimeout(() => this.fetchFactorScan(), 200);

    if (this.factorScanLoading) {
      return `<article class="itc-card">
      <div class="itc-section-head slim"><div><h2>Factor Scan — Nifty 100</h2><p>Scanning 30 liquid stocks…</p></div></div>
      <div class="itc-loading-row">Running factor analysis…</div>
    </article>`;
    }
    if (this.factorTopIdeas.length === 0) return '';

    return `<article class="itc-card">
    <div class="itc-section-head slim">
      <div>
        <h2>Factor Scan — Nifty 100</h2>
        <p>Top stocks by momentum + volume accumulation factor model.</p>
      </div>
    </div>
    <div class="itc-factor-grid">
      ${this.factorTopIdeas.slice(0, 4).map(f => `
        <article class="itc-factor-card" data-quick-symbol="${escapeHtml(f.symbol)}" role="button" tabindex="0">
          <div class="itc-factor-sym">${escapeHtml(f.symbol.replace(/\.(NS|BO)$/, ''))}</div>
          <div class="itc-factor-score ${f.factorScore > 0 ? 'itc-pos' : 'itc-neg'}">${f.factorScore > 0 ? '+' : ''}${f.factorScore}</div>
          <div class="itc-factor-roc">${f.roc3m > 0 ? '+' : ''}${f.roc3m}% (3m)</div>
        </article>`).join('')}
    </div>
  </article>`;
  }


  private renderAiPanel(): string {
    if (this.aiLoading) {
      return `<div class="itc-ai-panel itc-ai-loading">
        <span class="itc-ai-spinner"></span> AI is analysing this stock…
      </div>`;
    }
    if (this.aiError) {
      return `<div class="itc-ai-panel itc-ai-error">
        ⚠️ ${escapeHtml(this.aiError)}
      </div>`;
    }
    if (this.aiResult) {
      const sentimentIcon = this.aiResult.sentiment === 'positive' ? '🟢' : this.aiResult.sentiment === 'negative' ? '🔴' : '🟡';
      return `<div class="itc-ai-panel">
        <div class="itc-ai-header">${sentimentIcon} AI Analysis ${this.aiResult.fromCache ? '<span class="itc-ai-badge">cached</span>' : '<span class="itc-ai-badge is-fresh">live</span>'}</div>
        <div class="itc-ai-body">${escapeHtml(this.aiResult.analysis)}</div>
      </div>`;
    }
    return `<div class="itc-ai-panel itc-ai-empty">Calling AI…</div>`;
  }

  private renderPatternResult(result: PatternResult): string {
    const slPoints = result.suggestedSL != null ? Math.abs(result.currentPrice - result.suggestedSL) : 0;
    const qty = slPoints > 0 ? Math.max(1, Math.round((this.state.riskControls?.maxRiskPerTradeRs || 0) / slPoints)) : 0;
    const aiKey = `pattern-${result.symbol}`;
    const tone = actionTone(result.suggestedAction);
    const ranges: ChartRange[] = ['1mo', '3mo', '6mo', '1y'];
    const rangeLabels: Record<ChartRange, string> = { '1mo': '1M', '3mo': '3M', '6mo': '6M', '1y': '1Y', '2y': '2Y' };

    return `
      <article class="itc-setup-card itc-tone-${tone}">
        <div class="itc-setup-head">
          <div>
            <h3>${escapeHtml(result.symbol.replace('.NS', ''))}</h3>
            <p>${escapeHtml(result.pattern)} · ${escapeHtml(result.confidence)} confidence</p>
          </div>
          <div class="itc-badge is-${tone}">${escapeHtml(result.suggestedAction === 'BUY' ? 'BUY' : result.suggestedAction === 'SELL' ? 'SELL' : 'WAIT')}</div>
        </div>

        <!-- Real TradingView chart -->
        <div class="itc-chart-wrap">
          <div class="itc-chart-topbar">
            <span class="itc-chart-symbol">${escapeHtml(result.symbol.replace('.NS', ''))} · NSE · Daily</span>
            <div class="itc-chart-ranges">
              ${ranges.map(r => `
                <button class="itc-range-btn ${this.chartRange === r ? 'is-active' : ''}" data-chart-range="${r}">
                  ${this.chartRangeLoading && this.chartRange === r ? '…' : rangeLabels[r]}
                </button>
              `).join('')}
            </div>
          </div>
          <div id="itc-tv-chart" class="itc-chart-canvas"></div>
        </div>

        <p class="itc-setup-why">${escapeHtml(result.explanation)}</p>
        <p class="itc-setup-why" style="font-size:12px;color:rgba(240,242,245,0.45);margin-top:-6px">${escapeHtml(result.whyItMatters)}</p>

        <div class="itc-stats-grid">
          <div><span>Entry</span><strong>${formatMoney(result.suggestedEntry, 2)}</strong></div>
          <div><span>Stop Loss</span><strong style="color:#ff6b7c">${formatMoney(result.suggestedSL, 2)}</strong></div>
          <div><span>Target</span><strong style="color:#31d0aa">${formatMoney(result.suggestedTarget, 2)}</strong></div>
          <div><span>Qty (risk)</span><strong>${qty > 0 ? qty : '—'}</strong></div>
        </div>

        <div class="itc-support-row">
          ${result.atSupport ? '<span class="itc-tag is-bull">Near Support</span>' : ''}
          ${result.atResistance ? '<span class="itc-tag is-bear">Near Resistance</span>' : ''}
          <span class="itc-tag">${escapeHtml(result.durationDays)}</span>
        </div>

        <div class="itc-action-row">
          <button class="itc-primary-btn" data-practice-symbol="${escapeHtml(result.symbol)}">📓 Practice Trade</button>
          <button class="itc-secondary-btn" data-ai-expand="${aiKey}">🤖 AI Analysis</button>
        </div>
        ${this.expandedAi.has(aiKey) ? this.renderAiPanel() : ''}
      </article>
    `;
  }
}
