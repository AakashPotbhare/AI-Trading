import { Panel } from './Panel';
import { formatIndiaMoney } from '@/config/india-trading';
import {
  getPortfolioHoldings,
  parsePortfolioInput,
  setPortfolioHoldings,
  type PortfolioGuidanceItem,
} from '@/services/portfolio-advisor';
import { escapeHtml } from '@/utils/sanitize';
import { miniSparkline } from '@/utils/sparkline';

function actionTone(action: PortfolioGuidanceItem['action']): string {
  if (action === 'add-on-strength') return '#8df0b2';
  if (action === 'reduce-risk' || action === 'trim') return '#ff8c8c';
  if (action === 'wait') return '#f4d06f';
  return 'var(--text-dim)';
}

function actionLabel(action: PortfolioGuidanceItem['action']): string {
  return action.replace(/-/g, ' ');
}

function formatMoney(value: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'N/A';
  return formatIndiaMoney(value, 2, 0);
}

function formatPercent(value: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'N/A';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

export class PortfolioGuidancePanel extends Panel {
  private overlay: HTMLElement | null = null;

  constructor() {
    super({ id: 'portfolio-guidance', title: 'Portfolio Guidance' });
    this.createSettingsButton();
  }

  private createSettingsButton(): void {
    const button = document.createElement('button');
    button.className = 'live-news-settings-btn';
    button.title = 'Edit portfolio';
    button.textContent = 'Portfolio';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      this.openPortfolioModal();
    });
    this.header.appendChild(button);
  }

  private openPortfolioModal(): void {
    if (this.overlay) return;
    const current = getPortfolioHoldings();
    const text = current.map((item) => `${item.symbol}|${item.quantity}|${item.averagePrice}|${item.name}|${item.horizon}|${item.conviction}`).join('\n');
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay active';
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) this.closePortfolioModal();
    });

    const modal = document.createElement('div');
    modal.className = 'modal unified-settings-modal';
    modal.style.maxWidth = '720px';
    modal.innerHTML = `
      <div class="modal-header">
        <span class="modal-title">Manual portfolio</span>
        <button class="modal-close" aria-label="Close">×</button>
      </div>
      <div style="padding:14px 16px 16px 16px">
        <div style="color:var(--text-dim);font-size:12px;line-height:1.5;margin-bottom:10px">
          One holding per line in this format:
          <br/>
          <code>SYMBOL|QTY|AVG_PRICE|NAME|HORIZON|CONVICTION</code>
          <br/>
          Example:
          <br/>
          <code>RELIANCE.NS|20|2920|Reliance|swing|high</code>
        </div>
        <textarea id="wmPortfolioInput" style="width:100%;min-height:180px;resize:vertical;background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px;font-family:inherit;font-size:12px;outline:none" spellcheck="false"></textarea>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
          <button type="button" class="panels-reset-layout" id="wmPortfolioCancelBtn">Cancel</button>
          <button type="button" class="panels-reset-layout" id="wmPortfolioSaveBtn" style="border-color:var(--text-dim);color:var(--text)">Save</button>
        </div>
      </div>
    `;

    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    this.overlay = overlay;

    const input = modal.querySelector('#wmPortfolioInput');
    if (input instanceof HTMLTextAreaElement) input.value = text;
    modal.querySelector('.modal-close')?.addEventListener('click', () => this.closePortfolioModal());
    modal.querySelector('#wmPortfolioCancelBtn')?.addEventListener('click', () => this.closePortfolioModal());
    modal.querySelector('#wmPortfolioSaveBtn')?.addEventListener('click', () => {
      const raw = input instanceof HTMLTextAreaElement ? input.value : '';
      setPortfolioHoldings(parsePortfolioInput(raw));
      this.closePortfolioModal();
    });
  }

  private closePortfolioModal(): void {
    this.overlay?.remove();
    this.overlay = null;
  }

  public renderGuidance(items: PortfolioGuidanceItem[]): void {
    this.setDataBadge('live', `${items.length} holdings`);
    if (items.length === 0) {
      this.setContent(`
        <div style="font-size:12px;line-height:1.6;color:var(--text-dim)">
          Add your current holdings to get sell, add, hold, and risk-reduction guidance directly in the platform.
        </div>
      `);
      return;
    }

    this.setContent(`
      <div style="display:grid;gap:10px">
        ${items.map((item) => `
          <div style="display:grid;gap:8px;padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
              <div>
                <div style="font-size:12px;font-weight:600">${escapeHtml(item.name)}</div>
                <div style="font-size:11px;color:var(--text-dim)">${escapeHtml(item.symbol)} · Qty ${escapeHtml(String(item.quantity))}</div>
              </div>
              <div style="font-size:11px;padding:3px 6px;border:1px solid ${actionTone(item.action)};color:${actionTone(item.action)};text-transform:uppercase;letter-spacing:0.08em">${escapeHtml(actionLabel(item.action))}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font-size:12px">
              <div><strong>Avg:</strong> ${escapeHtml(formatMoney(item.averagePrice))}</div>
              <div><strong>Now:</strong> ${escapeHtml(formatMoney(item.currentPrice))}</div>
              <div><strong>P&L:</strong> ${escapeHtml(formatPercent(item.pnlPercent))}</div>
              <div><strong>RS vs Nifty:</strong> ${escapeHtml(formatPercent(item.relativeStrength))}</div>
              <div><strong>Setup:</strong> ${escapeHtml(item.setup)}</div>
              <div><strong>Confidence:</strong> ${escapeHtml(`${item.confidence}%`)}</div>
            </div>
            <div style="font-size:12px;line-height:1.5;color:var(--text-dim)">${escapeHtml(item.marketStructure)}</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;font-size:12px;color:var(--text-dim)">
              <div><strong>Support:</strong> ${escapeHtml(formatMoney(item.supportZone))}</div>
              <div><strong>Resistance:</strong> ${escapeHtml(formatMoney(item.resistanceZone))}</div>
              <div><strong>Stop:</strong> ${escapeHtml(formatMoney(item.stopLevel))}</div>
              <div><strong>Chart:</strong> ${escapeHtml(item.breakoutState)}</div>
              <div><strong>Target 1:</strong> ${escapeHtml(formatMoney(item.targetOne))}</div>
              <div><strong>Target 2:</strong> ${escapeHtml(formatMoney(item.targetTwo))}</div>
            </div>
            ${item.sparkline.length > 1 ? `<div style="display:flex;justify-content:flex-end">${miniSparkline(item.sparkline, item.pnlPercent, 96, 24)}</div>` : ''}
            <div style="font-size:12px;line-height:1.5">${escapeHtml(item.rationale)}</div>
            <div style="font-size:12px;line-height:1.5;color:var(--text-dim)"><strong>Next trigger:</strong> ${escapeHtml(item.nextTrigger)}</div>
          </div>
        `).join('')}
      </div>
    `);
  }
}
