/**
 * StockInsightPanel — "Aaj ka Intelligence"
 * The user's main trading dashboard:
 *  - Search any NSE stock and get full AI-style analysis
 *  - Today's top opportunities with BUY/SELL/WAIT signal
 *  - Entry price, Stop Loss, Target, Duration
 *  - Plain Hinglish tips
 */

import { Panel } from './Panel';
import { escapeHtml, sanitizeUrl } from '@/utils/sanitize';
import { analyzeStockPattern, type PatternResult } from '@/services/candlestick-patterns';
import { getRiskSettings, calculatePosition, formatRs } from '@/services/risk-calculator';
import { createPaperTrade, isDailyLimitHit, getTodaysPnl, getDailyLossLimit, formatRs as formatPaperRs } from '@/services/paper-trading';
import { getPortfolioHoldings, PORTFOLIO_EVENT } from '@/services/portfolio-advisor';

// ─── Popular India stocks for quick-access chips ─────────────────────────────
const POPULAR_STOCKS: Array<{ symbol: string; name: string }> = [
  { symbol: 'RELIANCE.NS', name: 'Reliance' },
  { symbol: 'HDFCBANK.NS', name: 'HDFC Bank' },
  { symbol: 'TCS.NS', name: 'TCS' },
  { symbol: 'INFY.NS', name: 'Infosys' },
  { symbol: 'WIPRO.NS', name: 'Wipro' },
  { symbol: 'SBIN.NS', name: 'SBI' },
  { symbol: 'ICICIBANK.NS', name: 'ICICI Bank' },
  { symbol: 'ADANIENT.NS', name: 'Adani Ent.' },
  { symbol: 'BAJFINANCE.NS', name: 'Bajaj Finance' },
  { symbol: 'TATAMOTORS.NS', name: 'Tata Motors' },
  { symbol: 'AXISBANK.NS', name: 'Axis Bank' },
  { symbol: 'MARUTI.NS', name: 'Maruti' },
];

// ─── Helper functions ─────────────────────────────────────────────────────────

function tvSymbol(raw: string): string {
  if (raw === '^NSEI') return 'NSE:NIFTY';
  if (raw.endsWith('.NS')) return `NSE:${raw.slice(0, -3)}`;
  if (raw.endsWith('.BO')) return `BSE:${raw.slice(0, -3)}`;
  return raw;
}

function tvUrl(symbol: string): string {
  return sanitizeUrl(`https://www.tradingview.com/chart/?symbol=${tvSymbol(symbol)}`);
}

function signalColor(signal: PatternResult['signal']): string {
  if (signal === 'bullish') return '#00c48c';
  if (signal === 'bearish') return '#ff4757';
  return '#ffa502';
}

function signalBg(signal: PatternResult['signal']): string {
  if (signal === 'bullish') return 'rgba(0,196,140,0.12)';
  if (signal === 'bearish') return 'rgba(255,71,87,0.12)';
  return 'rgba(255,165,2,0.12)';
}

function confBadge(conf: PatternResult['confidence']): string {
  const colors: Record<string, string> = { High: '#00c48c', Medium: '#ffa502', Low: '#666' };
  return `<span style="font-size:10px;background:${colors[conf]}22;color:${colors[conf]};padding:1px 5px;border-radius:3px;font-weight:600">${conf}</span>`;
}

function actionBadge(action: PatternResult['suggestedAction'], signal: PatternResult['signal']): string {
  const color = signalColor(signal);
  const icons: Record<string, string> = { BUY: '↑', SELL: '↓', WAIT: '⏳' };
  return `<span style="font-size:13px;font-weight:700;background:${signalBg(signal)};color:${color};padding:3px 10px;border-radius:5px;letter-spacing:.5px">${icons[action] || ''} ${action}</span>`;
}

function fmtPrice(p: number | null): string {
  if (p == null || p <= 0) return '—';
  return `₹${p.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function tradeSetupHtml(result: PatternResult): string {
  const settings = getRiskSettings();
  const slPoints = result.suggestedSL != null && result.currentPrice > 0
    ? Math.abs(result.currentPrice - result.suggestedSL)
    : 0;
  const pos = slPoints > 0 ? calculatePosition(settings, slPoints) : null;

  if (!pos || result.suggestedSL == null) {
    return `<div style="color:#666;font-size:11px">Pattern mila lekin SL calculate nahi hua. Price data check karo.</div>`;
  }

  return `
    <div style="background:#111;border-radius:6px;padding:10px;margin-top:8px">
      <div style="font-size:10px;font-weight:700;color:#888;letter-spacing:1px;margin-bottom:8px">TRADE SETUP (Auto-calculated)</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
        <div style="background:#1a1a1a;border-radius:4px;padding:6px;text-align:center">
          <div style="font-size:9px;color:#666;margin-bottom:2px">ENTRY</div>
          <div style="font-size:14px;font-weight:700;color:#fff">${fmtPrice(result.suggestedEntry)}</div>
        </div>
        <div style="background:#1a1a1a;border-radius:4px;padding:6px;text-align:center">
          <div style="font-size:9px;color:#666;margin-bottom:2px">QTY (auto)</div>
          <div style="font-size:14px;font-weight:700;color:#fff">${pos.quantity} shares</div>
        </div>
        <div style="background:rgba(255,71,87,0.1);border-radius:4px;padding:6px;text-align:center">
          <div style="font-size:9px;color:#ff4757;margin-bottom:2px">STOP LOSS</div>
          <div style="font-size:14px;font-weight:700;color:#ff4757">${fmtPrice(result.suggestedSL)}</div>
          <div style="font-size:9px;color:#666">Max loss: ${formatRs(pos.maxLossRs)}</div>
        </div>
        <div style="background:rgba(0,196,140,0.1);border-radius:4px;padding:6px;text-align:center">
          <div style="font-size:9px;color:#00c48c;margin-bottom:2px">TARGET (1:3)</div>
          <div style="font-size:14px;font-weight:700;color:#00c48c">${fmtPrice(result.suggestedTarget)}</div>
          <div style="font-size:9px;color:#666">Max profit: ${formatRs(pos.maxProfitRs)}</div>
        </div>
      </div>
      <div style="margin-top:6px;font-size:10px;color:#888">⏱ Hold duration: <strong style="color:#fff">${escapeHtml(result.durationDays)}</strong></div>
    </div>`;
}

function patternCardHtml(result: PatternResult, expanded = false): string {
  const color = signalColor(result.signal);
  const supportInfo = result.atSupport ? ' 🎯 <strong>Support pe hai!</strong>' : result.atResistance ? ' ⚠️ <strong>Resistance ke paas hai</strong>' : '';

  return `
    <div class="si-pattern-card" data-symbol="${escapeHtml(result.symbol)}" style="
      border:1px solid ${color}44;
      border-radius:8px;
      margin-bottom:10px;
      overflow:hidden;
      background:#0f0f0f
    ">
      <!-- Card Header -->
      <div style="padding:10px 12px;display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <a href="${tvUrl(result.symbol)}" target="_blank" rel="noopener"
               style="font-size:14px;font-weight:700;color:#fff;text-decoration:none;border-bottom:1px solid #333">
              ${escapeHtml(result.symbol.replace('.NS', '').replace('.BO', ''))}
            </a>
            ${actionBadge(result.suggestedAction, result.signal)}
            ${confBadge(result.confidence)}
          </div>
          <div style="margin-top:3px;font-size:11px;color:#aaa">
            ${fmtPrice(result.currentPrice)}
            ${supportInfo}
          </div>
        </div>
        <button class="si-toggle-btn" data-symbol="${escapeHtml(result.symbol)}"
          style="background:#1a1a1a;border:1px solid #333;color:#888;border-radius:4px;padding:3px 8px;cursor:pointer;font-size:11px;white-space:nowrap">
          ${expanded ? '▲ Kam karo' : '▼ Details dekho'}
        </button>
      </div>

      <!-- Pattern Badge -->
      <div style="padding:4px 12px 8px;display:flex;align-items:center;gap:8px">
        <span style="font-size:11px;font-weight:600;background:${signalBg(result.signal)};color:${color};padding:3px 8px;border-radius:4px">
          🕯️ ${escapeHtml(result.pattern)}
        </span>
      </div>

      <!-- Quick explanation (always visible) -->
      <div style="padding:0 12px 10px;font-size:12px;color:#bbb;line-height:1.5">
        ${escapeHtml(result.explanation)}
      </div>

      <!-- Expanded Details -->
      ${expanded ? `
        <div class="si-expanded" style="border-top:1px solid #1a1a1a;padding:12px">
          <div style="font-size:11px;color:#888;margin-bottom:6px;font-style:italic">
            ${escapeHtml(result.whyItMatters)}
          </div>
          ${tradeSetupHtml(result)}
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
            <button class="si-paper-trade-btn" data-symbol="${escapeHtml(result.symbol)}"
              style="background:${color};color:#000;border:none;border-radius:5px;padding:6px 12px;cursor:pointer;font-size:11px;font-weight:700;flex:1;min-width:120px">
              📝 Paper Trade Karo
            </button>
            <a href="${tvUrl(result.symbol)}" target="_blank" rel="noopener"
               style="background:#1a1a1a;color:#aaa;border:1px solid #333;border-radius:5px;padding:6px 12px;text-decoration:none;font-size:11px;flex:1;min-width:100px;text-align:center">
              📈 TradingView
            </a>
          </div>
        </div>
      ` : ''}
    </div>`;
}

// ─── Panel class ──────────────────────────────────────────────────────────────

export class StockInsightPanel extends Panel {
  private analysisCache = new Map<string, PatternResult>();
  private expandedSymbols = new Set<string>();
  private searchQuery = '';
  private portfolioSymbols: string[] = [];

  constructor() {
    super({
      id: 'stock-insight',
      title: '🎯 Stock Intelligence',
      defaultRowSpan: 3,
      infoTooltip: 'Koi bhi NSE stock search karo — pattern detection, entry/SL/target, aur plain Hinglish tips.',
    });

    this.content.addEventListener('click', this.handleClick.bind(this));
    this.content.addEventListener('keydown', this.handleKeydown.bind(this));
    this.content.addEventListener('input', this.handleInput.bind(this));
    window.addEventListener(PORTFOLIO_EVENT, this.onPortfolioChanged.bind(this));

    this.loadPortfolioAndRender();
  }

  private onPortfolioChanged(): void {
    this.loadPortfolioAndRender();
  }

  private loadPortfolioAndRender(): void {
    const holdings = getPortfolioHoldings();
    this.portfolioSymbols = holdings.map(h => h.symbol);
    this.render();
  }

  private handleClick(e: Event): void {
    const target = e.target as HTMLElement;

    // Toggle expanded card
    const toggleBtn = target.closest<HTMLElement>('.si-toggle-btn');
    if (toggleBtn) {
      const sym = toggleBtn.dataset['symbol'] ?? '';
      if (this.expandedSymbols.has(sym)) {
        this.expandedSymbols.delete(sym);
      } else {
        this.expandedSymbols.add(sym);
        // If we don't have analysis yet, fetch it
        if (!this.analysisCache.has(sym)) {
          this.fetchAndRenderSymbol(sym);
          return;
        }
      }
      this.render();
      return;
    }

    // Paper trade button
    const paperBtn = target.closest<HTMLElement>('.si-paper-trade-btn');
    if (paperBtn) {
      const sym = paperBtn.dataset['symbol'] ?? '';
      const result = this.analysisCache.get(sym);
      if (!result || !result.suggestedSL) return;
      if (isDailyLimitHit()) {
        alert('Aaj ki loss limit puri ho gayi! Kal new trades enter karo.');
        return;
      }
      const slPoints = Math.abs(result.currentPrice - result.suggestedSL);
      const trade = createPaperTrade({
        symbol: sym,
        name: sym.replace('.NS', '').replace('.BO', ''),
        direction: result.suggestedAction === 'SELL' ? 'SELL' : 'BUY',
        entryPrice: result.currentPrice,
        slPoints,
        patternName: result.pattern,
        patternSignal: result.signal,
      });
      alert(`✅ Paper trade add hua!\n${trade.symbol} ${trade.direction} @ ₹${trade.entryPrice}\nQty: ${trade.quantity} | SL: ₹${trade.stopLoss} | Target: ₹${trade.target}`);
      return;
    }

    // Stock chip quick-search
    const chip = target.closest<HTMLElement>('.si-stock-chip');
    if (chip) {
      const sym = chip.dataset['symbol'] ?? '';
      this.searchQuery = sym;
      this.fetchAndRenderSymbol(sym);
      return;
    }

    // Search button
    if (target.id === 'si-search-btn' || target.closest('#si-search-btn')) {
      this.triggerSearch();
    }
  }

  private handleKeydown(e: Event): void {
    const ke = e as KeyboardEvent;
    if (ke.key === 'Enter') {
      const input = this.content.querySelector<HTMLInputElement>('#si-search-input');
      if (input && document.activeElement === input) {
        this.triggerSearch();
      }
    }
  }

  private handleInput(e: Event): void {
    const input = e.target as HTMLInputElement;
    if (input.id === 'si-search-input') {
      this.searchQuery = input.value.trim();
    }
  }

  private triggerSearch(): void {
    const input = this.content.querySelector<HTMLInputElement>('#si-search-input');
    const query = (input?.value ?? this.searchQuery).trim().toUpperCase();
    if (!query) return;
    const symbol = query.includes('.') ? query : `${query}.NS`;
    this.searchQuery = symbol;
    this.fetchAndRenderSymbol(symbol);
  }

  private async fetchAndRenderSymbol(symbol: string): Promise<void> {
    this.renderLoading(symbol);
    try {
      const result = await analyzeStockPattern(symbol);
      this.analysisCache.set(symbol, result);
      this.expandedSymbols.add(symbol);
      this.render();
    } catch {
      this.render();
    }
  }

  private renderLoading(symbol: string): void {
    const existing = this.content.querySelector(`#si-loading-${symbol.replace(/[^a-z0-9]/gi, '_')}`);
    if (!existing) {
      const loadDiv = document.createElement('div');
      loadDiv.id = `si-loading-${symbol.replace(/[^a-z0-9]/gi, '_')}`;
      loadDiv.style.cssText = 'padding:10px;font-size:12px;color:#888;text-align:center';
      loadDiv.textContent = `⏳ ${symbol} ka data fetch ho raha hai...`;
      const container = this.content.querySelector('#si-results-container');
      if (container) container.prepend(loadDiv);
    }
  }

  private buildDailyStatusBar(): string {
    const pnl = getTodaysPnl();
    const limit = getDailyLossLimit();
    const used = limit > 0 ? Math.min(100, Math.round((-Math.min(pnl, 0) / limit) * 100)) : 0;
    const blocked = isDailyLimitHit();

    const barColor = used >= 100 ? '#ff4757' : used >= 80 ? '#ffa502' : '#00c48c';

    return `
      <div style="background:#111;border-radius:6px;padding:8px 10px;margin-bottom:10px;display:flex;align-items:center;gap:10px">
        <div style="flex:1">
          <div style="font-size:10px;color:#666;margin-bottom:3px">Aaj ka P&L • Daily Limit: ${formatRs(limit)}</div>
          <div style="height:5px;background:#1a1a1a;border-radius:3px">
            <div style="height:100%;width:${used}%;background:${barColor};border-radius:3px;transition:width .3s"></div>
          </div>
        </div>
        <div style="text-align:right">
          <div style="font-size:13px;font-weight:700;color:${pnl >= 0 ? '#00c48c' : '#ff4757'}">${pnl >= 0 ? '+' : ''}${formatPaperRs(pnl)}</div>
          <div style="font-size:9px;color:#666">${used}% limit used</div>
        </div>
        ${blocked ? `<div style="font-size:11px;font-weight:700;color:#ff4757;background:rgba(255,71,87,.1);padding:4px 8px;border-radius:4px">🚫 BLOCKED</div>` : ''}
      </div>`;
  }

  private buildSearchBar(): string {
    return `
      <div style="display:flex;gap:6px;margin-bottom:10px">
        <input
          id="si-search-input"
          type="text"
          placeholder="Stock search karo... (e.g. RELIANCE, TCS, HDFC)"
          value="${escapeHtml(this.searchQuery)}"
          style="flex:1;background:#111;border:1px solid #2a2a2a;border-radius:6px;padding:8px 12px;color:#fff;font-size:12px;outline:none"
        />
        <button id="si-search-btn" style="
          background:#3d7fff;color:#fff;border:none;border-radius:6px;
          padding:8px 14px;cursor:pointer;font-size:12px;font-weight:600;white-space:nowrap
        ">🔍 Analyse</button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px">
        ${POPULAR_STOCKS.map(s => `
          <button class="si-stock-chip" data-symbol="${s.symbol}" style="
            background:#1a1a1a;border:1px solid #2a2a2a;color:#aaa;
            border-radius:4px;padding:3px 8px;cursor:pointer;font-size:10px;
            transition:all .15s
          ">${s.name}</button>
        `).join('')}
      </div>`;
  }

  private buildPortfolioSection(): string {
    if (this.portfolioSymbols.length === 0) return '';

    const analyzed = this.portfolioSymbols
      .map(s => this.analysisCache.get(s))
      .filter((r): r is PatternResult => r != null);

    if (analyzed.length === 0) {
      return `
        <div style="margin-bottom:12px">
          <div style="font-size:11px;font-weight:700;color:#888;letter-spacing:1px;margin-bottom:6px">MERA PORTFOLIO</div>
          <div style="text-align:center;padding:12px;color:#666;font-size:11px">
            ⏳ Portfolio stocks load ho rahe hain...
            <div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:5px">
              ${this.portfolioSymbols.map(s => `
                <button class="si-stock-chip" data-symbol="${s}" style="
                  background:#1a1a1a;border:1px solid #2a2a2a;color:#aaa;
                  border-radius:4px;padding:3px 8px;cursor:pointer;font-size:10px
                ">${s.replace('.NS', '').replace('.BO', '')}</button>
              `).join('')}
            </div>
          </div>
        </div>`;
    }

    return `
      <div style="margin-bottom:12px">
        <div style="font-size:11px;font-weight:700;color:#888;letter-spacing:1px;margin-bottom:6px">MERA PORTFOLIO (${analyzed.length} stocks)</div>
        ${analyzed.map(r => patternCardHtml(r, this.expandedSymbols.has(r.symbol))).join('')}
      </div>`;
  }

  private buildSearchResults(): string {
    const searchResult = this.analysisCache.get(this.searchQuery);
    if (!this.searchQuery || !searchResult) return '';

    return `
      <div style="margin-bottom:12px">
        <div style="font-size:11px;font-weight:700;color:#888;letter-spacing:1px;margin-bottom:6px">SEARCH RESULT</div>
        ${patternCardHtml(searchResult, this.expandedSymbols.has(searchResult.symbol))}
      </div>`;
  }

  private buildEmptyState(): string {
    return `
      <div style="text-align:center;padding:20px 10px;color:#666">
        <div style="font-size:24px;margin-bottom:8px">🔍</div>
        <div style="font-size:13px;font-weight:600;color:#aaa;margin-bottom:4px">Stock kya kar raha hai?</div>
        <div style="font-size:11px;line-height:1.6">
          Upar diye gaye box mein stock ka naam type karo<br>
          (e.g. <strong>RELIANCE</strong>, <strong>TCS</strong>, <strong>INFY</strong>)<br>
          Ya portfolio mein add karo aur live insights pao.
        </div>
      </div>`;
  }

  private render(): void {
    const hasPortfolio = this.portfolioSymbols.length > 0;
    const hasSearch = this.searchQuery && this.analysisCache.has(this.searchQuery);

    this.setContent(`
      <div style="padding:10px;font-family:inherit">
        ${this.buildDailyStatusBar()}
        ${this.buildSearchBar()}

        <div id="si-results-container">
          ${this.buildSearchResults()}
          ${hasPortfolio ? this.buildPortfolioSection() : ''}
          ${!hasSearch && !hasPortfolio ? this.buildEmptyState() : ''}
        </div>

        <!-- Tip Banner -->
        <div style="margin-top:10px;background:linear-gradient(135deg,#1a1a2e,#16213e);border:1px solid #2a2a4a;border-radius:6px;padding:10px">
          <div style="font-size:10px;font-weight:700;color:#3d7fff;letter-spacing:1px;margin-bottom:4px">💡 HOW TO USE</div>
          <div style="font-size:11px;color:#888;line-height:1.6">
            1. Stock search karo ya portfolio mein add karo<br>
            2. Pattern + BUY/SELL signal dekho<br>
            3. SL aur Target auto-calculate hota hai<br>
            4. "Paper Trade Karo" dabao — practice karo real money se pehle<br>
            5. <strong style="color:#aaa">50% capital, 2% daily risk, 1:3 reward rule follow karo</strong>
          </div>
        </div>
      </div>
    `);

    // Auto-analyze portfolio stocks in background
    if (hasPortfolio) {
      const unananalyzed = this.portfolioSymbols.filter(s => !this.analysisCache.has(s));
      if (unananalyzed.length > 0) {
        this.analyzePortfolioInBackground(unananalyzed);
      }
    }
  }

  private analyzePortfolioInBackground(symbols: string[]): void {
    let index = 0;
    const analyzeNext = async () => {
      if (index >= symbols.length) return;
      const sym = symbols[index++] ?? '';
      if (!sym) { setTimeout(analyzeNext, 800); return; }
      try {
        const result = await analyzeStockPattern(sym);
        this.analysisCache.set(sym, result);
        this.render();
      } catch {
        // ignore failures
      }
      setTimeout(analyzeNext, 800); // stagger requests
    };
    analyzeNext();
  }

  override destroy(): void {
    this.content.removeEventListener('click', this.handleClick.bind(this));
    this.content.removeEventListener('keydown', this.handleKeydown.bind(this));
    this.content.removeEventListener('input', this.handleInput.bind(this));
    window.removeEventListener(PORTFOLIO_EVENT, this.onPortfolioChanged.bind(this));
    super.destroy();
  }
}
