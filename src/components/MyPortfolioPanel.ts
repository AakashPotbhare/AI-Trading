import { Panel } from './Panel';
import { sanitizeUrl, escapeHtml } from '@/utils/sanitize';
import type { PortfolioGuidanceItem } from '@/services/portfolio-advisor';
import {
  getPortfolioHoldings,
  addPortfolioHolding,
  removePortfolioHolding,
  getPortfolioSummary,
  PORTFOLIO_EVENT,
} from '@/services/portfolio-advisor';

// ── helpers ────────────────────────────────────────────────────────────────

function fmtRs(value: number): string {
  return `\u20B9${Math.abs(value).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function fmtPct(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function actionColor(action: PortfolioGuidanceItem['action']): string {
  if (action === 'hold') return '#3d7fff';
  if (action === 'add-on-strength') return '#00c48c';
  if (action === 'trim') return '#ffa502';
  if (action === 'reduce-risk') return '#ff4757';
  return '#a0a0a0';
}

function actionLabel(action: PortfolioGuidanceItem['action']): string {
  if (action === 'add-on-strength') return '↑ Consider adding';
  if (action === 'reduce-risk') return '↓ Reduce risk';
  if (action === 'trim') return '→ Trim profits';
  if (action === 'hold') return '✓ Hold';
  return '⏳ Wait';
}

function actionExplain(action: PortfolioGuidanceItem['action']): string {
  if (action === 'add-on-strength') return 'Setup is strong — buying more makes sense if the stock keeps going up.';
  if (action === 'reduce-risk') return 'Warning signs are present — consider selling some to protect your money.';
  if (action === 'trim') return 'You have good profits — selling a portion locks in gains before a possible reversal.';
  if (action === 'hold') return 'No urgent action needed — stay in the position and monitor.';
  return 'No clear signal yet — wait for a stronger move before acting.';
}

/** Convert NSE/BSE symbol to TradingView symbol */
function tvSymbol(raw: string): string {
  if (raw === '^NSEI') return 'NSE:NIFTY';
  if (raw === '^NSEBANK') return 'NSE:BANKNIFTY';
  if (raw.endsWith('.NS')) return `NSE:${raw.slice(0, -3)}`;
  if (raw.endsWith('.BO')) return `BSE:${raw.slice(0, -3)}`;
  return `NSE:${raw}`;
}

function tvUrl(symbol: string): string {
  return `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(tvSymbol(symbol))}`;
}

/** Auto-append .NS if the symbol has no suffix */
function normaliseSymbol(raw: string): string {
  const s = raw.trim().toUpperCase();
  if (!s) return s;
  if (s.includes('.') || s.startsWith('^')) return s;
  return `${s}.NS`;
}

// ── checklist ──────────────────────────────────────────────────────────────

interface CheckItem { label: string; pass: boolean; note: string }

function buildChecklist(item: PortfolioGuidanceItem): CheckItem[] {
  const priceAboveStop = item.currentPrice !== null && item.stopLevel !== null
    ? item.currentPrice > item.stopLevel
    : null;
  const rs = typeof item.relativeStrength === 'number' ? item.relativeStrength : null;

  return [
    {
      label: 'News is supportive',
      pass: item.action === 'add-on-strength' || item.action === 'hold',
      note: item.action === 'reduce-risk'
        ? 'Current news flow is negative for this stock.'
        : 'No adverse news detected for this sector.',
    },
    {
      label: 'Chart is in an uptrend',
      pass: item.breakoutState === 'breakout' || item.breakoutState === 'trend-up',
      note: item.breakoutState === 'breakdown' || item.breakoutState === 'trend-down'
        ? `Chart shows ${item.breakoutState} — caution needed.`
        : `Chart pattern: ${item.breakoutState}.`,
    },
    {
      label: 'Outperforming Nifty today',
      pass: rs !== null ? rs > 0 : false,
      note: rs !== null
        ? `${rs >= 0 ? '+' : ''}${rs.toFixed(2)}% vs Nifty.`
        : 'Relative strength data unavailable.',
    },
    {
      label: 'Price is above your stop level',
      pass: priceAboveStop ?? false,
      note: priceAboveStop === false
        ? `Price has fallen below stop \u20B9${item.stopLevel?.toFixed(2)} — review urgently.`
        : priceAboveStop === null
          ? 'Stop level data unavailable.'
          : `Stop level: \u20B9${item.stopLevel?.toFixed(2)}.`,
    },
    {
      label: 'You are in profit',
      pass: typeof item.pnlPercent === 'number' && item.pnlPercent > 0,
      note: typeof item.pnlPercent === 'number'
        ? `${fmtPct(item.pnlPercent)} on your entry.`
        : 'P&L data unavailable.',
    },
  ];
}

// ── panel ──────────────────────────────────────────────────────────────────

export class MyPortfolioPanel extends Panel {
  private onPortfolioChange: (() => void) | null = null;
  private lastItems: PortfolioGuidanceItem[] = [];

  constructor() {
    super({ id: 'my-portfolio', title: 'My Portfolio', defaultRowSpan: 2 });

    this.onPortfolioChange = () => {
      if (this.lastItems.length > 0) {
        this.renderGuidance(this.lastItems);
      } else {
        this.renderAddForm();
      }
    };
    window.addEventListener(PORTFOLIO_EVENT, this.onPortfolioChange);

    this.content.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;

      const addBtn = target?.closest('[data-action="add-holding"]') as HTMLElement | null;
      if (addBtn) { this.handleAddHolding(); return; }

      const removeBtn = target?.closest('[data-action="remove-holding"]') as HTMLElement | null;
      if (removeBtn) {
        const symbol = removeBtn.getAttribute('data-symbol') ?? '';
        if (symbol) removePortfolioHolding(symbol);
      }
    });

    if (getPortfolioHoldings().length === 0) this.renderAddForm();
  }

  private handleAddHolding(): void {
    const symbolInput = this.content.querySelector<HTMLInputElement>('#mp-symbol');
    const qtyInput = this.content.querySelector<HTMLInputElement>('#mp-qty');
    const priceInput = this.content.querySelector<HTMLInputElement>('#mp-price');
    const nameInput = this.content.querySelector<HTMLInputElement>('#mp-name');
    const watchOnlyInput = this.content.querySelector<HTMLInputElement>('#mp-watchonly');

    if (!symbolInput) return;

    const symbol = normaliseSymbol(symbolInput.value);
    const watchOnly = watchOnlyInput?.checked ?? false;
    const qty = watchOnly ? 1 : parseFloat(qtyInput?.value ?? '');
    const price = watchOnly ? 0 : parseFloat(priceInput?.value ?? '');
    const name = nameInput?.value.trim() || symbol.replace('.NS', '').replace('.BO', '');

    if (!symbol) { symbolInput.focus(); return; }
    if (!watchOnly) {
      if (!Number.isFinite(qty) || qty <= 0) { qtyInput?.focus(); return; }
      if (!Number.isFinite(price) || price <= 0) { priceInput?.focus(); return; }
    }

    addPortfolioHolding({ symbol, name, quantity: watchOnly ? 0 : qty, averagePrice: watchOnly ? 0 : price, horizon: 'swing', conviction: 'medium' });

    symbolInput.value = '';
    if (qtyInput) qtyInput.value = '';
    if (priceInput) priceInput.value = '';
    if (nameInput) nameInput.value = '';
    if (watchOnlyInput) watchOnlyInput.checked = false;

    const addBtn = this.content.querySelector<HTMLButtonElement>('[data-action="add-holding"]');
    if (addBtn) {
      const orig = addBtn.textContent ?? '+ Add';
      addBtn.textContent = 'Added ✓';
      addBtn.style.borderColor = '#00c48c';
      addBtn.style.color = '#00c48c';
      setTimeout(() => {
        addBtn.textContent = orig;
        addBtn.style.borderColor = '';
        addBtn.style.color = '';
      }, 1400);
    }
  }

  private addFormHtml(compact = false): string {
    return `
      <div style="border-top:1px solid var(--border);padding:10px 12px;background:rgba(255,255,255,0.015)">
        ${compact ? '' : '<div style="font-size:11px;color:var(--text-dim);margin-bottom:8px;font-weight:500;letter-spacing:.04em">ADD STOCK TO TRACK</div>'}
        <div style="display:grid;grid-template-columns:2fr 1fr 1.5fr;gap:6px;margin-bottom:6px">
          <input id="mp-symbol" type="text" placeholder="RELIANCE or RELIANCE.NS" maxlength="20"
            title="NSE symbol — type RELIANCE and .NS will be added automatically"
            style="background:rgba(255,255,255,0.05);border:1px solid var(--border);color:var(--text);border-radius:6px;padding:5px 8px;font-size:12px;outline:none;font-family:inherit"/>
          <input id="mp-qty" type="number" placeholder="Qty" min="0" step="1"
            title="How many shares do you own?"
            style="background:rgba(255,255,255,0.05);border:1px solid var(--border);color:var(--text);border-radius:6px;padding:5px 8px;font-size:12px;outline:none;font-family:inherit"/>
          <input id="mp-price" type="number" placeholder="Buy price ₹" min="0" step="0.01"
            title="Average price at which you bought"
            style="background:rgba(255,255,255,0.05);border:1px solid var(--border);color:var(--text);border-radius:6px;padding:5px 8px;font-size:12px;outline:none;font-family:inherit"/>
        </div>
        <div style="display:grid;grid-template-columns:1fr auto;gap:6px;margin-bottom:6px">
          <input id="mp-name" type="text" placeholder="Friendly name (optional)" maxlength="40"
            style="background:rgba(255,255,255,0.05);border:1px solid var(--border);color:var(--text);border-radius:6px;padding:5px 8px;font-size:12px;outline:none;font-family:inherit"/>
          <button type="button" data-action="add-holding"
            style="background:none;border:1px solid var(--border);color:var(--text);border-radius:6px;padding:5px 14px;font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap">
            + Add
          </button>
        </div>
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:11px;color:var(--text-dim)">
          <input id="mp-watchonly" type="checkbox" style="cursor:pointer"/>
          Watch only (I don't own it yet — just want to monitor it)
        </label>
      </div>
    `;
  }

  private renderAddForm(): void {
    this.setDataBadge('live', '0 holdings');
    this.setContent(`
      <div style="display:flex;flex-direction:column;height:100%;overflow:hidden">
        <div style="flex:1;display:flex;align-items:center;justify-content:center;padding:16px">
          <div style="text-align:center;color:var(--text-dim);font-size:12px;line-height:1.8">
            Add stocks you own or want to monitor.<br/>
            You'll get a live decision: <strong style="color:var(--text)">Hold · Add · Trim · Reduce</strong><br/>
            based on news, chart, and market conditions.
          </div>
        </div>
        ${this.addFormHtml(false)}
      </div>
    `);
  }

  public renderGuidance(items: PortfolioGuidanceItem[]): void {
    this.lastItems = items;

    if (items.length === 0) { this.renderAddForm(); return; }

    this.setDataBadge('live', `${items.length} stock${items.length !== 1 ? 's' : ''}`);

    const owned = items.filter((i) => i.quantity > 0);
    const watching = items.filter((i) => i.quantity === 0);
    const summary = getPortfolioSummary(owned);
    const pnlColor = summary.totalPnlRs >= 0 ? '#00c48c' : '#ff4757';

    const summaryBar = owned.length > 0 ? `
      <div style="display:flex;flex-wrap:wrap;gap:8px 16px;padding:8px 12px;border-bottom:1px solid var(--border);font-size:11px;background:rgba(255,255,255,0.02)">
        <span style="color:var(--text-dim)">Invested: ${fmtRs(summary.totalInvested)}</span>
        <span style="color:var(--text-dim)">Value: ${fmtRs(summary.currentValue)}</span>
        <span style="font-weight:600;color:${pnlColor}">P&amp;L: ${summary.totalPnlRs >= 0 ? '+' : '-'}${fmtRs(summary.totalPnlRs)} (${fmtPct(summary.totalPnlPct)})</span>
        <span style="color:var(--text-dim)">${summary.winCount} up &middot; ${summary.lossCount} down</span>
      </div>
    ` : '';

    const renderRow = (item: PortfolioGuidanceItem) => {
      const pnlPct = typeof item.pnlPercent === 'number' ? item.pnlPercent : null;
      const pnlColor2 = pnlPct === null ? 'var(--text-dim)' : pnlPct >= 0 ? '#00c48c' : '#ff4757';
      const currentStr = item.currentPrice !== null
        ? `\u20B9${item.currentPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
        : 'Loading…';
      const aColor = actionColor(item.action);
      const checklist = buildChecklist(item);
      const passCount = checklist.filter((c) => c.pass).length;
      const scoreColor = passCount >= 4 ? '#00c48c' : passCount >= 3 ? '#f4d06f' : '#ff4757';
      const isWatchOnly = item.quantity === 0;

      return `
        <details style="border-bottom:1px solid rgba(255,255,255,0.05)">
          <summary style="list-style:none;display:flex;align-items:center;gap:10px;padding:10px 12px;cursor:pointer;user-select:none">
            <div style="flex:1;min-width:0">
              <div style="font-size:13px;font-weight:600">${escapeHtml(item.symbol.replace('.NS','').replace('.BO',''))}</div>
              <div style="font-size:11px;color:var(--text-dim)">${escapeHtml(item.name)}${isWatchOnly ? ' · watching' : ` · ${item.quantity} shares`}</div>
            </div>
            <div style="text-align:right;min-width:60px">
              <div style="font-size:12px;font-weight:600">${escapeHtml(currentStr)}</div>
              ${!isWatchOnly && pnlPct !== null ? `<div style="font-size:11px;color:${pnlColor2}">${escapeHtml(fmtPct(pnlPct))}</div>` : ''}
            </div>
            <div style="font-size:10px;padding:2px 6px;border:1px solid ${aColor};color:${aColor};border-radius:4px;letter-spacing:.06em;font-weight:600;white-space:nowrap;min-width:48px;text-align:center">${escapeHtml(actionLabel(item.action).split(' ')[0] ?? '')}</div>
            <div style="font-size:10px;color:var(--text-dim)">▼</div>
          </summary>

          <div style="padding:0 12px 12px;display:grid;gap:10px">

            <!-- Decision -->
            <div style="padding:10px;border-radius:8px;background:rgba(255,255,255,0.03);border-left:3px solid ${aColor}">
              <div style="font-size:12px;font-weight:600;color:${aColor};margin-bottom:4px">${escapeHtml(actionLabel(item.action))}</div>
              <div style="font-size:12px;line-height:1.5">${escapeHtml(actionExplain(item.action))}</div>
              <div style="margin-top:6px;font-size:11px;line-height:1.5;color:var(--text-dim)">${escapeHtml(item.rationale)}</div>
            </div>

            <!-- Pre-trade checklist -->
            <div style="padding:10px;border-radius:8px;background:rgba(255,255,255,0.025)">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                <div style="font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--text-dim)">Decision Checklist</div>
                <div style="font-size:11px;font-weight:600;color:${scoreColor}">${passCount}/${checklist.length} signals positive</div>
              </div>
              <div style="display:grid;gap:5px">
                ${checklist.map((c) => `
                  <div style="display:flex;gap:8px;align-items:flex-start;font-size:11px;line-height:1.4">
                    <span style="font-size:13px;margin-top:-1px;flex-shrink:0">${c.pass ? '✅' : '❌'}</span>
                    <div>
                      <span style="font-weight:600">${escapeHtml(c.label)}</span>
                      <span style="color:var(--text-dim)"> — ${escapeHtml(c.note)}</span>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>

            <!-- Next trigger -->
            <div style="font-size:12px;line-height:1.5;padding:8px 10px;border-radius:6px;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.06)">
              <span style="color:var(--text-dim);font-size:10px;text-transform:uppercase;letter-spacing:.06em">What to watch next · </span>${escapeHtml(item.nextTrigger)}
            </div>

            <!-- Key levels -->
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;font-size:11px;text-align:center">
              ${item.supportZone !== null ? `<div style="padding:6px;border-radius:6px;background:rgba(0,196,140,0.08);border:1px solid rgba(0,196,140,0.15)"><div style="color:var(--text-dim);font-size:10px">Support</div><div style="font-weight:600">\u20B9${item.supportZone.toFixed(2)}</div></div>` : ''}
              ${item.stopLevel !== null ? `<div style="padding:6px;border-radius:6px;background:rgba(255,71,87,0.08);border:1px solid rgba(255,71,87,0.2)"><div style="color:var(--text-dim);font-size:10px">Stop</div><div style="font-weight:600;color:#ff4757">\u20B9${item.stopLevel.toFixed(2)}</div></div>` : ''}
              ${item.targetOne !== null ? `<div style="padding:6px;border-radius:6px;background:rgba(61,127,255,0.08);border:1px solid rgba(61,127,255,0.2)"><div style="color:var(--text-dim);font-size:10px">Target</div><div style="font-weight:600;color:#3d7fff">\u20B9${item.targetOne.toFixed(2)}</div></div>` : ''}
            </div>

            <!-- Actions row -->
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <a href="${sanitizeUrl(tvUrl(item.symbol))}" target="_blank" rel="noopener noreferrer"
                 style="font-size:11px;padding:4px 10px;border-radius:6px;border:1px solid var(--border);color:var(--text);text-decoration:none;cursor:pointer;background:rgba(255,255,255,0.04)">
                📈 View Chart on TradingView
              </a>
              <button type="button" data-action="remove-holding" data-symbol="${escapeHtml(item.symbol)}"
                style="font-size:11px;padding:4px 10px;border-radius:6px;border:1px solid rgba(255,71,87,0.3);color:#ff4757;background:none;cursor:pointer;font-family:inherit">
                Remove
              </button>
            </div>

          </div>
        </details>
      `;
    };

    const ownedHtml = owned.length > 0 ? `
      ${summaryBar}
      <div style="padding:8px 12px 4px;font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">My Holdings</div>
      ${owned.map(renderRow).join('')}
    ` : '';

    const watchlistHtml = watching.length > 0 ? `
      <div style="padding:8px 12px 4px;font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);${owned.length > 0 ? 'border-top:1px solid var(--border);margin-top:4px;' : ''}">Watchlist</div>
      ${watching.map(renderRow).join('')}
    ` : '';

    this.setContent(`
      <div style="display:flex;flex-direction:column;height:100%;overflow:hidden">
        <div style="flex:1;overflow-y:auto">
          ${ownedHtml}
          ${watchlistHtml}
        </div>
        ${this.addFormHtml(true)}
      </div>
    `);
  }

  public destroy(): void {
    if (this.onPortfolioChange) {
      window.removeEventListener(PORTFOLIO_EVENT, this.onPortfolioChange);
      this.onPortfolioChange = null;
    }
    super.destroy();
  }
}
