/**
 * CandlestickPatternPanel
 * Shows detected candlestick patterns for all portfolio + watchlist stocks.
 * Each stock shows: pattern name, signal badge, explanation, SL/Target.
 */

import { Panel } from './Panel';
import { escapeHtml, sanitizeUrl } from '@/utils/sanitize';
import { analyzeMultipleStocks, type PatternResult } from '@/services/candlestick-patterns';
import { getPortfolioHoldings, PORTFOLIO_EVENT } from '@/services/portfolio-advisor';
import { createPaperTrade, isDailyLimitHit, formatRs } from '@/services/paper-trading';
import { getRiskSettings, calculatePosition } from '@/services/risk-calculator';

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
  if (signal === 'bullish') return 'rgba(0,196,140,0.1)';
  if (signal === 'bearish') return 'rgba(255,71,87,0.1)';
  return 'rgba(255,165,2,0.1)';
}

function fmtPrice(p: number | null): string {
  if (p == null || p <= 0) return '—';
  return `₹${p.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function buildPatternCard(result: PatternResult, expanded: boolean): string {
  const color = signalColor(result.signal);
  const bg = signalBg(result.signal);
  const symbolClean = result.symbol.replace('.NS', '').replace('.BO', '');

  const settings = getRiskSettings();
  const slPoints = result.suggestedSL != null ? Math.abs(result.currentPrice - result.suggestedSL) : 0;
  const pos = slPoints > 0 ? calculatePosition(settings, slPoints) : null;

  return `
    <div class="cp-card" data-symbol="${escapeHtml(result.symbol)}" style="
      border:1px solid ${color}33;
      border-radius:7px;
      margin-bottom:8px;
      overflow:hidden;
      background:#0f0f0f
    ">
      <!-- Header -->
      <div style="padding:8px 10px;display:flex;align-items:center;gap:8px">
        <a href="${tvUrl(result.symbol)}" target="_blank" rel="noopener"
           style="font-size:13px;font-weight:700;color:#fff;text-decoration:none;min-width:80px">
          ${escapeHtml(symbolClean)}
        </a>
        <span style="font-size:10px;font-weight:700;background:${bg};color:${color};padding:2px 8px;border-radius:4px">
          ${result.suggestedAction === 'BUY' ? '↑' : result.suggestedAction === 'SELL' ? '↓' : '⏳'} ${result.suggestedAction}
        </span>
        <span style="font-size:10px;font-weight:600;background:#1a1a1a;color:#888;padding:2px 6px;border-radius:3px">
          ${escapeHtml(result.pattern)}
        </span>
        ${result.atSupport ? `<span style="font-size:9px;color:#00c48c">🎯 Support</span>` : ''}
        ${result.atResistance ? `<span style="font-size:9px;color:#ff4757">⛔ Resistance</span>` : ''}
        <span style="flex:1"></span>
        <span style="font-size:11px;color:#888">${fmtPrice(result.currentPrice)}</span>
        <button class="cp-toggle-btn" data-symbol="${escapeHtml(result.symbol)}"
          style="background:transparent;border:1px solid #2a2a2a;color:#666;border-radius:3px;padding:2px 6px;cursor:pointer;font-size:10px">
          ${expanded ? '▲' : '▼'}
        </button>
      </div>

      <!-- Explanation (always visible) -->
      <div style="padding:0 10px 8px;font-size:11px;color:#aaa;line-height:1.5">
        ${escapeHtml(result.explanation)}
        <span style="font-size:9px;color:#555;margin-left:6px">${result.confidence} confidence</span>
      </div>

      <!-- Expanded Details -->
      ${expanded ? `
        <div style="border-top:1px solid #1a1a1a;padding:10px">
          <div style="font-size:10px;color:#666;margin-bottom:8px;font-style:italic">${escapeHtml(result.whyItMatters)}</div>
          ${pos && result.suggestedSL ? `
            <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-bottom:8px">
              <div style="text-align:center;background:#111;border-radius:4px;padding:5px">
                <div style="font-size:9px;color:#666">Entry</div>
                <div style="font-size:11px;font-weight:600;color:#fff">${fmtPrice(result.suggestedEntry)}</div>
              </div>
              <div style="text-align:center;background:#111;border-radius:4px;padding:5px">
                <div style="font-size:9px;color:#ff4757">SL</div>
                <div style="font-size:11px;font-weight:600;color:#ff4757">${fmtPrice(result.suggestedSL)}</div>
              </div>
              <div style="text-align:center;background:#111;border-radius:4px;padding:5px">
                <div style="font-size:9px;color:#00c48c">Target</div>
                <div style="font-size:11px;font-weight:600;color:#00c48c">${fmtPrice(result.suggestedTarget)}</div>
              </div>
              <div style="text-align:center;background:#111;border-radius:4px;padding:5px">
                <div style="font-size:9px;color:#666">Qty</div>
                <div style="font-size:11px;font-weight:600;color:#fff">${pos.quantity}</div>
              </div>
            </div>
            <div style="font-size:10px;color:#666;margin-bottom:8px">
              Duration: <strong style="color:#aaa">${escapeHtml(result.durationDays)}</strong>
              &nbsp;|&nbsp;Max Loss: <strong style="color:#ff4757">${formatRs(pos.maxLossRs)}</strong>
              &nbsp;|&nbsp;Max Profit: <strong style="color:#00c48c">${formatRs(pos.maxProfitRs)}</strong>
            </div>
          ` : `<div style="font-size:10px;color:#555;margin-bottom:8px">SL calculate nahi ho saka — price data incomplete.</div>`}
          <div style="display:flex;gap:6px">
            ${pos && result.suggestedSL ? `
              <button class="cp-paper-trade-btn" data-symbol="${escapeHtml(result.symbol)}"
                style="background:${color};color:#000;border:none;border-radius:4px;padding:5px 10px;cursor:pointer;font-size:10px;font-weight:700;flex:1">
                📝 Paper Trade
              </button>
            ` : ''}
            <a href="${tvUrl(result.symbol)}" target="_blank" rel="noopener"
               style="background:#1a1a1a;color:#888;border:1px solid #2a2a2a;border-radius:4px;padding:5px 10px;text-decoration:none;font-size:10px;flex:1;text-align:center">
              📈 Chart
            </a>
          </div>
        </div>
      ` : ''}
    </div>`;
}

export class CandlestickPatternPanel extends Panel {
  private results: PatternResult[] = [];
  private expandedSymbols = new Set<string>();
  private isLoading = false;
  private lastSymbols: string[] = [];

  constructor() {
    super({
      id: 'candlestick-patterns',
      title: '🕯️ Pattern Detector',
      defaultRowSpan: 2,
      infoTooltip: 'Portfolio stocks ke candlestick patterns automatically detect hote hain.',
    });

    this.content.addEventListener('click', this.handleClick.bind(this));
    window.addEventListener(PORTFOLIO_EVENT, this.onPortfolioChanged.bind(this));

    this.loadPatterns();
  }

  private onPortfolioChanged(): void {
    this.loadPatterns();
  }

  private handleClick(e: Event): void {
    const target = e.target as HTMLElement;

    const toggleBtn = target.closest<HTMLElement>('.cp-toggle-btn');
    if (toggleBtn) {
      const sym = toggleBtn.dataset['symbol'] ?? '';
      if (this.expandedSymbols.has(sym)) {
        this.expandedSymbols.delete(sym);
      } else {
        this.expandedSymbols.add(sym);
      }
      this.render();
      return;
    }

    const paperBtn = target.closest<HTMLElement>('.cp-paper-trade-btn');
    if (paperBtn) {
      const sym = paperBtn.dataset['symbol'] ?? '';
      const result = this.results.find(r => r.symbol === sym);
      if (!result?.suggestedSL) return;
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

    if (target.id === 'cp-refresh-btn') {
      this.loadPatterns(true);
    }
  }

  private async loadPatterns(forceRefresh = false): Promise<void> {
    const holdings = getPortfolioHoldings();
    const symbols = holdings.map(h => h.symbol);

    if (symbols.length === 0) {
      this.results = [];
      this.render();
      return;
    }

    // Don't reload if same symbols and not forced
    if (!forceRefresh && JSON.stringify(symbols) === JSON.stringify(this.lastSymbols) && this.results.length > 0) {
      return;
    }

    this.lastSymbols = symbols;
    this.isLoading = true;
    this.render();

    try {
      this.results = await analyzeMultipleStocks(symbols);
    } catch {
      this.results = [];
    }

    this.isLoading = false;
    this.render();
  }

  private render(): void {
    if (this.isLoading) {
      this.setContent(`
        <div style="padding:16px;text-align:center;color:#666">
          <div style="font-size:20px;margin-bottom:8px">⏳</div>
          <div style="font-size:12px">Portfolio stocks ke patterns detect ho rahe hain...</div>
          <div style="font-size:10px;margin-top:4px;color:#444">Yahoo Finance se data fetch ho raha hai</div>
        </div>
      `);
      return;
    }

    if (this.results.length === 0) {
      const holdings = getPortfolioHoldings();
      if (holdings.length === 0) {
        this.setContent(`
          <div style="padding:16px;text-align:center;color:#666">
            <div style="font-size:20px;margin-bottom:8px">📂</div>
            <div style="font-size:12px;font-weight:600;color:#888;margin-bottom:4px">Portfolio empty hai</div>
            <div style="font-size:11px;line-height:1.5">
              "My Portfolio" panel mein stocks add karo.<br>
              Patterns automatically detect honge.
            </div>
          </div>
        `);
      } else {
        this.setContent(`
          <div style="padding:12px">
            <div style="font-size:11px;color:#888;margin-bottom:8px;text-align:center">
              Pattern data fetch nahi hua. CORS issue ho sakta hai.
            </div>
            <button id="cp-refresh-btn" style="display:block;width:100%;background:#1a1a1a;border:1px solid #2a2a2a;color:#aaa;padding:8px;border-radius:5px;cursor:pointer;font-size:11px">
              🔄 Phir se try karo
            </button>
          </div>
        `);
      }
      return;
    }

    // Summary line
    const bullish = this.results.filter(r => r.signal === 'bullish').length;
    const bearish = this.results.filter(r => r.signal === 'bearish').length;
    const highConf = this.results.filter(r => r.confidence === 'High').length;

    this.setContent(`
      <div style="padding:10px;font-family:inherit">
        <!-- Summary Bar -->
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:6px">
          <div style="display:flex;gap:8px">
            <span style="font-size:11px;color:#00c48c">↑ ${bullish} Bullish</span>
            <span style="font-size:11px;color:#ff4757">↓ ${bearish} Bearish</span>
            <span style="font-size:11px;color:#888">⭐ ${highConf} High conf.</span>
          </div>
          <button id="cp-refresh-btn" style="background:#1a1a1a;border:1px solid #2a2a2a;color:#666;border-radius:4px;padding:3px 8px;cursor:pointer;font-size:10px">
            🔄 Refresh
          </button>
        </div>

        <!-- Pattern Cards -->
        ${this.results.map(r => buildPatternCard(r, this.expandedSymbols.has(r.symbol))).join('')}
      </div>
    `);
  }

  override destroy(): void {
    this.content.removeEventListener('click', this.handleClick.bind(this));
    window.removeEventListener(PORTFOLIO_EVENT, this.onPortfolioChanged.bind(this));
    super.destroy();
  }
}
