/**
 * PaperTradingPanel — Practice Trading Journal
 * Risk-free practice with auto position sizing.
 * Monthly stats + P&L tracking.
 */

import { Panel } from './Panel';
import { escapeHtml } from '@/utils/sanitize';
import {
  getPaperTrades,
  getOpenTrades,
  createPaperTrade,
  closePaperTrade,
  deletePaperTrade,
  getPaperTradeStats,
  getMonthlyStats,
  isDailyLimitHit,
  getDailyLossLimit,
  getTodaysPnl,
  formatRs,
  PAPER_TRADE_EVENT,
  type PaperTrade,
} from '@/services/paper-trading';
import { getRiskSettings, calculatePosition } from '@/services/risk-calculator';
import { RISK_SETTINGS_EVENT } from '@/services/risk-calculator';

function fmtDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

function pnlColor(pnl: number | undefined): string {
  if (pnl == null) return '#888';
  return pnl >= 0 ? '#00c48c' : '#ff4757';
}

function buildTradeRow(trade: PaperTrade): string {
  const isOpen = trade.status === 'open';
  const pnl = trade.pnl;
  const dirColor = trade.direction === 'BUY' ? '#00c48c' : '#ff4757';

  return `
    <div class="pt-trade-row" data-id="${escapeHtml(trade.id)}" style="
      background:#0f0f0f;
      border:1px solid #1a1a1a;
      border-radius:6px;
      padding:8px 10px;
      margin-bottom:6px;
    ">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span style="font-weight:700;font-size:13px;color:#fff;min-width:80px">
          ${escapeHtml(trade.symbol.replace('.NS', '').replace('.BO', ''))}
        </span>
        <span style="font-size:10px;font-weight:700;background:${dirColor}22;color:${dirColor};padding:2px 6px;border-radius:3px">
          ${trade.direction}
        </span>
        ${trade.patternName ? `<span style="font-size:9px;color:#666;background:#1a1a1a;padding:1px 5px;border-radius:3px">${escapeHtml(trade.patternName)}</span>` : ''}
        <span style="flex:1"></span>
        ${isOpen ? `
          <span style="font-size:10px;color:#ffa502;background:rgba(255,165,2,.1);padding:2px 6px;border-radius:3px">OPEN</span>
        ` : `
          <span style="font-size:12px;font-weight:700;color:${pnlColor(pnl)}">${pnl != null ? (pnl >= 0 ? '+' : '') + formatRs(pnl) : '—'}</span>
        `}
      </div>

      <div style="margin-top:5px;display:grid;grid-template-columns:repeat(4,1fr);gap:4px">
        <div style="font-size:9px;color:#666">Entry<br><strong style="color:#aaa;font-size:10px">₹${trade.entryPrice.toLocaleString('en-IN')}</strong></div>
        <div style="font-size:9px;color:#ff4757">SL<br><strong style="font-size:10px">₹${trade.stopLoss.toLocaleString('en-IN')}</strong></div>
        <div style="font-size:9px;color:#00c48c">Target<br><strong style="font-size:10px">₹${trade.target.toLocaleString('en-IN')}</strong></div>
        <div style="font-size:9px;color:#666">Qty<br><strong style="color:#aaa;font-size:10px">${trade.quantity}</strong></div>
      </div>

      <div style="margin-top:5px;display:flex;align-items:center;gap:8px">
        <span style="font-size:9px;color:#555">${fmtDate(trade.entryDate)}</span>
        ${trade.exitDate ? `<span style="font-size:9px;color:#555">→ ${fmtDate(trade.exitDate)}</span>` : ''}
        ${trade.exitReason ? `<span style="font-size:9px;color:#555;font-style:italic">${escapeHtml(trade.exitReason)}</span>` : ''}
        <span style="flex:1"></span>
        ${isOpen ? `
          <button class="pt-close-btn" data-id="${escapeHtml(trade.id)}"
            style="background:#1a1a1a;border:1px solid #2a2a2a;color:#aaa;border-radius:3px;padding:2px 7px;cursor:pointer;font-size:9px">
            Exit karo
          </button>
        ` : ''}
        <button class="pt-delete-btn" data-id="${escapeHtml(trade.id)}"
          style="background:transparent;border:none;color:#333;cursor:pointer;font-size:10px;padding:2px 5px" title="Delete">
          ✕
        </button>
      </div>
    </div>`;
}

function buildCloseModal(trade: PaperTrade): string {
  return `
    <div id="pt-close-modal" style="
      background:#111;border:1px solid #2a2a2a;border-radius:8px;padding:14px;margin-bottom:10px
    ">
      <div style="font-size:12px;font-weight:700;color:#fff;margin-bottom:10px">
        Trade Band Karo: ${escapeHtml(trade.symbol.replace('.NS', ''))} ${trade.direction}
      </div>
      <div style="margin-bottom:8px">
        <label style="font-size:10px;color:#666;display:block;margin-bottom:3px">Exit Price (₹)</label>
        <input id="pt-exit-price" type="number" step="0.01" placeholder="e.g. 2950"
          style="width:100%;background:#0a0a0a;border:1px solid #2a2a2a;border-radius:4px;padding:6px 8px;color:#fff;font-size:12px;box-sizing:border-box;outline:none" />
      </div>
      <div style="margin-bottom:10px">
        <label style="font-size:10px;color:#666;display:block;margin-bottom:3px">Exit Reason</label>
        <select id="pt-exit-reason"
          style="width:100%;background:#0a0a0a;border:1px solid #2a2a2a;border-radius:4px;padding:6px 8px;color:#fff;font-size:11px;box-sizing:border-box">
          <option value="Target hit">🎯 Target hit ho gaya</option>
          <option value="Stop Loss hit">🛑 Stop Loss hit</option>
          <option value="Profit booking">💰 Profit book kiya</option>
          <option value="Manual exit">📤 Manual exit</option>
          <option value="Pattern failed">❌ Pattern fail hua</option>
        </select>
      </div>
      <div id="pt-exit-pnl-preview" style="font-size:11px;color:#888;margin-bottom:8px"></div>
      <div style="display:flex;gap:6px">
        <button id="pt-confirm-close" data-id="${escapeHtml(trade.id)}"
          style="background:#00c48c;color:#000;border:none;border-radius:4px;padding:6px 12px;cursor:pointer;font-size:11px;font-weight:700;flex:1">
          ✅ Confirm Exit
        </button>
        <button id="pt-cancel-close"
          style="background:#1a1a1a;color:#888;border:1px solid #2a2a2a;border-radius:4px;padding:6px 12px;cursor:pointer;font-size:11px">
          Cancel
        </button>
      </div>
    </div>`;
}

export class PaperTradingPanel extends Panel {
  private activeCloseId: string | null = null;

  constructor() {
    super({
      id: 'paper-trading-journal',
      title: '📓 Paper Trading Journal',
      defaultRowSpan: 3,
      infoTooltip: 'Practice trading without real money. Risk calculator formula auto-applied.',
    });

    this.content.addEventListener('click', this.handleClick.bind(this));
    this.content.addEventListener('input', this.handleInput.bind(this));
    window.addEventListener(PAPER_TRADE_EVENT, this.render.bind(this));
    window.addEventListener(RISK_SETTINGS_EVENT, this.render.bind(this));

    this.render();
  }

  private handleClick(e: Event): void {
    const target = e.target as HTMLElement;

    // Close trade button
    const closeBtn = target.closest<HTMLElement>('.pt-close-btn');
    if (closeBtn) {
      this.activeCloseId = closeBtn.dataset['id'] ?? null;
      this.render();
      return;
    }

    // Confirm close
    const confirmBtn = target.closest<HTMLElement>('#pt-confirm-close');
    if (confirmBtn) {
      const id = confirmBtn.dataset['id'] ?? '';
      const exitPriceInput = this.content.querySelector<HTMLInputElement>('#pt-exit-price');
      const exitReasonSelect = this.content.querySelector<HTMLSelectElement>('#pt-exit-reason');
      const exitPrice = parseFloat(exitPriceInput?.value ?? '0');
      if (!exitPrice || exitPrice <= 0) {
        alert('Exit price daalo pehle!');
        return;
      }
      closePaperTrade(id, exitPrice, exitReasonSelect?.value);
      this.activeCloseId = null;
      this.render();
      return;
    }

    // Cancel close
    if (target.id === 'pt-cancel-close') {
      this.activeCloseId = null;
      this.render();
      return;
    }

    // Delete trade
    const deleteBtn = target.closest<HTMLElement>('.pt-delete-btn');
    if (deleteBtn) {
      const id = deleteBtn.dataset['id'] ?? '';
      if (confirm('Is trade ko delete karo?')) {
        deletePaperTrade(id);
        if (this.activeCloseId === id) this.activeCloseId = null;
        this.render();
      }
      return;
    }

    // New trade form submit
    if (target.id === 'pt-new-trade-btn') {
      this.submitNewTrade();
      return;
    }

    // Toggle tabs
    const tabBtn = target.closest<HTMLElement>('.pt-tab-btn');
    if (tabBtn) {
      document.querySelectorAll('.pt-tab-content').forEach(el => (el as HTMLElement).style.display = 'none');
      document.querySelectorAll('.pt-tab-btn').forEach(el => (el as HTMLElement).style.borderBottom = '2px solid transparent');
      const tabId = tabBtn.dataset['tab'];
      const tabContent = this.content.querySelector<HTMLElement>(`#pt-tab-${tabId}`);
      if (tabContent) tabContent.style.display = 'block';
      tabBtn.style.borderBottom = '2px solid #3d7fff';
      return;
    }
  }

  private handleInput(e: Event): void {
    const target = e.target as HTMLInputElement;
    // Live SL preview in new trade form
    if (target.id === 'pt-sl-points' || target.id === 'pt-entry-price') {
      this.updateNewTradePreview();
    }
    // Live exit P&L preview
    if (target.id === 'pt-exit-price') {
      this.updateExitPreview();
    }
  }

  private updateNewTradePreview(): void {
    const slInput = this.content.querySelector<HTMLInputElement>('#pt-sl-points');
    const entryInput = this.content.querySelector<HTMLInputElement>('#pt-entry-price');
    const preview = this.content.querySelector<HTMLElement>('#pt-new-trade-preview');
    if (!slInput || !entryInput || !preview) return;

    const slPoints = parseFloat(slInput.value);
    const entryPrice = parseFloat(entryInput.value);
    const dirSelect = this.content.querySelector<HTMLSelectElement>('#pt-direction');
    const dir = dirSelect?.value ?? 'BUY';

    if (!slPoints || slPoints <= 0 || !entryPrice || entryPrice <= 0) {
      preview.innerHTML = '';
      return;
    }

    const settings = getRiskSettings();
    const pos = calculatePosition(settings, slPoints);
    const sl = dir === 'BUY' ? entryPrice - slPoints : entryPrice + slPoints;
    const target = dir === 'BUY' ? entryPrice + pos.targetPoints : entryPrice - pos.targetPoints;

    preview.innerHTML = `
      <div style="background:#111;border-radius:5px;padding:8px;margin-top:8px">
        <div style="font-size:9px;color:#888;margin-bottom:5px;text-align:center">AUTO-CALCULATED</div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:5px;text-align:center">
          <div><div style="font-size:9px;color:#666">Qty</div><div style="font-size:13px;font-weight:700;color:#fff">${pos.quantity}</div></div>
          <div><div style="font-size:9px;color:#ff4757">SL</div><div style="font-size:12px;font-weight:700;color:#ff4757">₹${sl.toFixed(1)}</div></div>
          <div><div style="font-size:9px;color:#00c48c">Target</div><div style="font-size:12px;font-weight:700;color:#00c48c">₹${target.toFixed(1)}</div></div>
        </div>
        <div style="margin-top:6px;font-size:10px;text-align:center;color:#666">
          Max loss: <span style="color:#ff4757">${formatRs(pos.maxLossRs)}</span> &nbsp;|&nbsp; Max profit: <span style="color:#00c48c">${formatRs(pos.maxProfitRs)}</span>
        </div>
      </div>`;
  }

  private updateExitPreview(): void {
    if (!this.activeCloseId) return;
    const trade = getPaperTrades().find(t => t.id === this.activeCloseId);
    if (!trade) return;
    const exitInput = this.content.querySelector<HTMLInputElement>('#pt-exit-price');
    const preview = this.content.querySelector<HTMLElement>('#pt-exit-pnl-preview');
    if (!exitInput || !preview) return;

    const exitPrice = parseFloat(exitInput.value);
    if (!exitPrice || exitPrice <= 0) { preview.innerHTML = ''; return; }

    const pnlPerShare = trade.direction === 'BUY' ? exitPrice - trade.entryPrice : trade.entryPrice - exitPrice;
    const pnl = pnlPerShare * trade.quantity;
    const color = pnl >= 0 ? '#00c48c' : '#ff4757';
    preview.innerHTML = `Estimated P&L: <strong style="color:${color}">${pnl >= 0 ? '+' : ''}${formatRs(pnl)}</strong>`;
  }

  private submitNewTrade(): void {
    if (isDailyLimitHit()) {
      alert('🚫 Aaj ki daily loss limit puri ho gayi! Kal new trades enter karo.\n\nYeh aapke risk management ke liye important hai.');
      return;
    }

    const symbol = (this.content.querySelector<HTMLInputElement>('#pt-symbol')?.value ?? '').trim().toUpperCase();
    const dir = (this.content.querySelector<HTMLSelectElement>('#pt-direction')?.value ?? 'BUY') as 'BUY' | 'SELL';
    const entryPrice = parseFloat(this.content.querySelector<HTMLInputElement>('#pt-entry-price')?.value ?? '0');
    const slPoints = parseFloat(this.content.querySelector<HTMLInputElement>('#pt-sl-points')?.value ?? '0');
    const patternName = (this.content.querySelector<HTMLInputElement>('#pt-pattern-name')?.value ?? '').trim();

    if (!symbol) { alert('Stock symbol daalo (e.g. RELIANCE.NS)'); return; }
    if (!entryPrice || entryPrice <= 0) { alert('Entry price daalo'); return; }
    if (!slPoints || slPoints <= 0) { alert('Stop Loss points daalo'); return; }

    const fullSymbol = symbol.includes('.') ? symbol : `${symbol}.NS`;
    const trade = createPaperTrade({
      symbol: fullSymbol,
      direction: dir,
      entryPrice,
      slPoints,
      patternName: patternName || undefined,
    });

    alert(`✅ Paper trade add hua!\n\n${trade.symbol} ${trade.direction}\nEntry: ₹${trade.entryPrice}\nQty: ${trade.quantity} shares\nSL: ₹${trade.stopLoss}\nTarget: ₹${trade.target}\nMax Loss: ${formatRs(trade.maxLoss)}\nMax Profit: ${formatRs(trade.maxProfit)}`);
    this.render();
  }

  private render(): void {
    const stats = getPaperTradeStats();
    const monthly = getMonthlyStats();
    const openTrades = getOpenTrades();
    const allClosed = getPaperTrades().filter(t => t.status === 'closed').slice(0, 20);
    const todayPnl = getTodaysPnl();
    const dailyLimit = getDailyLossLimit();

    // Active close modal
    const closeTrade = this.activeCloseId
      ? getPaperTrades().find(t => t.id === this.activeCloseId)
      : null;

    this.setContent(`
      <div style="padding:10px;font-family:inherit">

        <!-- Stats Bar -->
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-bottom:10px">
          <div style="background:#0f0f0f;border-radius:5px;padding:6px;text-align:center">
            <div style="font-size:9px;color:#666">Win Rate</div>
            <div style="font-size:16px;font-weight:700;color:${stats.winRate >= 50 ? '#00c48c' : '#ffa502'}">${stats.winRate}%</div>
          </div>
          <div style="background:#0f0f0f;border-radius:5px;padding:6px;text-align:center">
            <div style="font-size:9px;color:#666">Total Trades</div>
            <div style="font-size:16px;font-weight:700;color:#fff">${stats.totalTrades}</div>
          </div>
          <div style="background:#0f0f0f;border-radius:5px;padding:6px;text-align:center">
            <div style="font-size:9px;color:#666">Aaj P&L</div>
            <div style="font-size:14px;font-weight:700;color:${todayPnl >= 0 ? '#00c48c' : '#ff4757'}">${todayPnl >= 0 ? '+' : ''}${formatRs(todayPnl)}</div>
          </div>
          <div style="background:#0f0f0f;border-radius:5px;padding:6px;text-align:center">
            <div style="font-size:9px;color:#666">Daily Limit</div>
            <div style="font-size:12px;font-weight:700;color:${stats.isBlocked ? '#ff4757' : '#888'}">${stats.isBlocked ? '🚫 BLOCKED' : formatRs(dailyLimit)}</div>
          </div>
        </div>

        ${stats.isBlocked ? `
          <div style="background:rgba(255,71,87,.1);border:1px solid #ff4757;border-radius:5px;padding:8px;margin-bottom:10px;font-size:11px;color:#ff4757;text-align:center">
            🚫 Aaj ki daily loss limit hit ho gayi. New trades allowed nahi. Kal phir aao.
          </div>
        ` : ''}

        <!-- Close Modal -->
        ${closeTrade ? buildCloseModal(closeTrade) : ''}

        <!-- Tabs -->
        <div style="display:flex;gap:0;border-bottom:1px solid #1a1a1a;margin-bottom:10px">
          <button class="pt-tab-btn" data-tab="new" style="background:transparent;border:none;color:#aaa;padding:6px 12px;cursor:pointer;font-size:11px;border-bottom:2px solid #3d7fff">
            + New Trade
          </button>
          <button class="pt-tab-btn" data-tab="open" style="background:transparent;border:none;color:#666;padding:6px 12px;cursor:pointer;font-size:11px;border-bottom:2px solid transparent">
            Open (${openTrades.length})
          </button>
          <button class="pt-tab-btn" data-tab="history" style="background:transparent;border:none;color:#666;padding:6px 12px;cursor:pointer;font-size:11px;border-bottom:2px solid transparent">
            History
          </button>
          <button class="pt-tab-btn" data-tab="report" style="background:transparent;border:none;color:#666;padding:6px 12px;cursor:pointer;font-size:11px;border-bottom:2px solid transparent">
            Report
          </button>
        </div>

        <!-- NEW TRADE TAB -->
        <div id="pt-tab-new" class="pt-tab-content" style="display:block">
          ${stats.isBlocked ? `<div style="color:#ff4757;font-size:11px;text-align:center;padding:10px">Aaj ki daily limit puri ho gayi. Kal trade karo.</div>` : `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
              <div>
                <label style="font-size:10px;color:#666;display:block;margin-bottom:3px">Stock Symbol</label>
                <input id="pt-symbol" type="text" placeholder="e.g. RELIANCE.NS"
                  style="width:100%;background:#0a0a0a;border:1px solid #2a2a2a;border-radius:4px;padding:6px 8px;color:#fff;font-size:11px;box-sizing:border-box;outline:none" />
              </div>
              <div>
                <label style="font-size:10px;color:#666;display:block;margin-bottom:3px">Direction</label>
                <select id="pt-direction"
                  style="width:100%;background:#0a0a0a;border:1px solid #2a2a2a;border-radius:4px;padding:6px 8px;color:#fff;font-size:11px;box-sizing:border-box">
                  <option value="BUY">BUY (Long)</option>
                  <option value="SELL">SELL (Short)</option>
                </select>
              </div>
              <div>
                <label style="font-size:10px;color:#666;display:block;margin-bottom:3px">Entry Price (₹)</label>
                <input id="pt-entry-price" type="number" step="0.01" placeholder="e.g. 2900"
                  style="width:100%;background:#0a0a0a;border:1px solid #2a2a2a;border-radius:4px;padding:6px 8px;color:#fff;font-size:11px;box-sizing:border-box;outline:none" />
              </div>
              <div>
                <label style="font-size:10px;color:#666;display:block;margin-bottom:3px">SL Points (kitne points ka SL?)</label>
                <input id="pt-sl-points" type="number" step="0.5" placeholder="e.g. 15"
                  style="width:100%;background:#0a0a0a;border:1px solid #2a2a2a;border-radius:4px;padding:6px 8px;color:#fff;font-size:11px;box-sizing:border-box;outline:none" />
              </div>
            </div>
            <div>
              <label style="font-size:10px;color:#666;display:block;margin-bottom:3px">Pattern Name (optional)</label>
              <input id="pt-pattern-name" type="text" placeholder="e.g. Bullish Hammer"
                style="width:100%;background:#0a0a0a;border:1px solid #2a2a2a;border-radius:4px;padding:6px 8px;color:#fff;font-size:11px;box-sizing:border-box;outline:none;margin-bottom:6px" />
            </div>
            <div id="pt-new-trade-preview"></div>
            <button id="pt-new-trade-btn" style="
              width:100%;background:#3d7fff;color:#fff;border:none;border-radius:5px;
              padding:8px;cursor:pointer;font-size:12px;font-weight:700;margin-top:8px
            ">
              ✅ Paper Trade Enter Karo
            </button>
            <div style="font-size:9px;color:#444;margin-top:5px;text-align:center">
              Quantity auto-calculated: ${formatRs(getRiskSettings().totalCapital * getRiskSettings().tradingCapitalPct * getRiskSettings().dailyLossPct)} daily risk limit se
            </div>
          `}
        </div>

        <!-- OPEN TRADES TAB -->
        <div id="pt-tab-open" class="pt-tab-content" style="display:none">
          ${openTrades.length === 0
            ? `<div style="text-align:center;padding:16px;color:#666;font-size:11px">Koi open trade nahi. New Trade tab se trade add karo.</div>`
            : openTrades.map(t => buildTradeRow(t)).join('')}
        </div>

        <!-- HISTORY TAB -->
        <div id="pt-tab-history" class="pt-tab-content" style="display:none">
          ${allClosed.length === 0
            ? `<div style="text-align:center;padding:16px;color:#666;font-size:11px">Koi closed trade nahi abhi tak.</div>`
            : allClosed.map(t => buildTradeRow(t)).join('')}
        </div>

        <!-- REPORT TAB -->
        <div id="pt-tab-report" class="pt-tab-content" style="display:none">
          <div style="background:#0f0f0f;border-radius:6px;padding:10px;margin-bottom:8px">
            <div style="font-size:10px;font-weight:700;color:#888;letter-spacing:1px;margin-bottom:8px">${escapeHtml(monthly.month).toUpperCase()} REPORT</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <div>
                <div style="font-size:9px;color:#666">Total Trades</div>
                <div style="font-size:18px;font-weight:700;color:#fff">${monthly.trades}</div>
              </div>
              <div>
                <div style="font-size:9px;color:#666">Win Rate</div>
                <div style="font-size:18px;font-weight:700;color:${monthly.winRate >= 50 ? '#00c48c' : '#ffa502'}">${monthly.winRate}%</div>
              </div>
              <div>
                <div style="font-size:9px;color:#666">Net P&L</div>
                <div style="font-size:16px;font-weight:700;color:${monthly.netPnl >= 0 ? '#00c48c' : '#ff4757'}">${monthly.netPnl >= 0 ? '+' : ''}${formatRs(monthly.netPnl)}</div>
              </div>
              <div>
                <div style="font-size:9px;color:#666">Best Pattern</div>
                <div style="font-size:11px;font-weight:700;color:#fff">${monthly.bestPattern ? escapeHtml(monthly.bestPattern) : 'Data nahi'}</div>
              </div>
            </div>
          </div>

          <div style="background:#0f0f0f;border-radius:6px;padding:10px;margin-bottom:8px">
            <div style="font-size:10px;font-weight:700;color:#888;letter-spacing:1px;margin-bottom:8px">ALL TIME STATS</div>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;text-align:center">
              <div style="background:#111;border-radius:4px;padding:6px">
                <div style="font-size:9px;color:#00c48c">Wins</div>
                <div style="font-size:14px;font-weight:700;color:#00c48c">${stats.wins}</div>
              </div>
              <div style="background:#111;border-radius:4px;padding:6px">
                <div style="font-size:9px;color:#ff4757">Losses</div>
                <div style="font-size:14px;font-weight:700;color:#ff4757">${stats.losses}</div>
              </div>
              <div style="background:#111;border-radius:4px;padding:6px">
                <div style="font-size:9px;color:#888">Total</div>
                <div style="font-size:14px;font-weight:700;color:#fff">${stats.totalTrades}</div>
              </div>
            </div>
            <div style="margin-top:8px;font-size:10px;color:#666;text-align:center">
              Progress: <strong style="color:#aaa">${stats.progressToTarget}/50 trades</strong>
              ${stats.progressToTarget >= 50 ? ' 🎉 Real trading ke liye ready!' : ` — ${50 - stats.progressToTarget} aur karo`}
            </div>
            <div style="margin-top:4px;height:6px;background:#1a1a1a;border-radius:3px">
              <div style="height:100%;width:${Math.min(100, stats.progressToTarget * 2)}%;background:#3d7fff;border-radius:3px"></div>
            </div>
          </div>

          ${stats.bestTrade ? `
            <div style="background:#0f0f0f;border-radius:6px;padding:8px">
              <div style="font-size:9px;color:#00c48c;font-weight:700;margin-bottom:3px">🏆 BEST TRADE</div>
              <div style="font-size:11px;color:#aaa">${escapeHtml(stats.bestTrade.symbol)} ${stats.bestTrade.direction} — <strong style="color:#00c48c">+${formatRs(stats.bestTrade.pnl ?? 0)}</strong></div>
            </div>
          ` : ''}
        </div>

      </div>
    `);
  }

  override destroy(): void {
    this.content.removeEventListener('click', this.handleClick.bind(this));
    this.content.removeEventListener('input', this.handleInput.bind(this));
    window.removeEventListener(PAPER_TRADE_EVENT, this.render.bind(this));
    window.removeEventListener(RISK_SETTINGS_EVENT, this.render.bind(this));
    super.destroy();
  }
}
