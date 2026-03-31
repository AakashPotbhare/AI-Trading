import { Panel } from './Panel';
import { escapeHtml } from '@/utils/sanitize';
import {
  getMarketWatchlistEntries,
  parseMarketWatchlistInput,
  setMarketWatchlistEntries,
} from '@/services/market-watchlist';
import type { WatchlistFocusSnapshot } from '@/services/watchlist-focus';
import { quickLogTrade } from '@/services/trade-journal-actions';

function stanceTone(stance: string): string {
  if (stance === 'focus-long') return '#8df0b2';
  if (stance === 'avoid' || stance === 'risk-off') return '#ff8c8c';
  return '#f4d06f';
}

function formatPercent(value: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'N/A';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function formatMoney(value: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'N/A';
  return `Rs ${value.toFixed(2)}`;
}

export class WatchlistFocusPanel extends Panel {
  private overlay: HTMLElement | null = null;

  constructor() {
    super({ id: 'watchlist-focus', title: 'Watchlist Focus' });
    this.createSettingsButton();
    this.content.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest('[data-quick-log]') as HTMLElement | null;
      if (!button) return;
      const symbol = button.getAttribute('data-symbol') || '';
      const side = button.getAttribute('data-side') === 'short' ? 'short' : 'long';
      const setup = button.getAttribute('data-setup') || 'Watchlist focus';
      const notes = button.getAttribute('data-notes') || '';
      const rawEntryPrice = button.getAttribute('data-entry-price') || '';
      const entryPrice = rawEntryPrice && Number.isFinite(Number(rawEntryPrice)) ? Number(rawEntryPrice) : undefined;
      if (!symbol) return;
      quickLogTrade({ symbol, side, setup, notes, entryPrice });
    });
  }

  private createSettingsButton(): void {
    const button = document.createElement('button');
    button.className = 'live-news-settings-btn';
    button.title = 'Edit watchlist';
    button.textContent = 'Watchlist';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      this.openWatchlistModal();
    });
    this.header.appendChild(button);
  }

  private openWatchlistModal(): void {
    if (this.overlay) return;
    const current = getMarketWatchlistEntries();
    const text = current.map((item) => `${item.symbol}|${item.name || item.display || ''}`.replace(/\|$/, '')).join('\n');
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay active';
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) this.closeWatchlistModal();
    });

    const modal = document.createElement('div');
    modal.className = 'modal unified-settings-modal';
    modal.style.maxWidth = '720px';
    modal.innerHTML = `
      <div class="modal-header">
        <span class="modal-title">Trading watchlist</span>
        <button class="modal-close" aria-label="Close">×</button>
      </div>
      <div style="padding:14px 16px 16px 16px">
        <div style="color:var(--text-dim);font-size:12px;line-height:1.5;margin-bottom:10px">
          One symbol per line in this format:
          <br/>
          <code>SYMBOL|LABEL</code>
          <br/>
          Example:
          <br/>
          <code>TATAMOTORS.NS|Tata Motors</code>
        </div>
        <textarea id="wmWatchlistInput" style="width:100%;min-height:180px;resize:vertical;background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px;font-family:inherit;font-size:12px;outline:none" spellcheck="false"></textarea>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
          <button type="button" class="panels-reset-layout" id="wmWatchlistCancelBtn">Cancel</button>
          <button type="button" class="panels-reset-layout" id="wmWatchlistSaveBtn" style="border-color:var(--text-dim);color:var(--text)">Save</button>
        </div>
      </div>
    `;

    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    this.overlay = overlay;

    const input = modal.querySelector('#wmWatchlistInput');
    if (input instanceof HTMLTextAreaElement) input.value = text;
    modal.querySelector('.modal-close')?.addEventListener('click', () => this.closeWatchlistModal());
    modal.querySelector('#wmWatchlistCancelBtn')?.addEventListener('click', () => this.closeWatchlistModal());
    modal.querySelector('#wmWatchlistSaveBtn')?.addEventListener('click', () => {
      const raw = input instanceof HTMLTextAreaElement ? input.value : '';
      setMarketWatchlistEntries(parseMarketWatchlistInput(raw));
      this.closeWatchlistModal();
    });
  }

  private closeWatchlistModal(): void {
    this.overlay?.remove();
    this.overlay = null;
  }

  public renderSnapshot(snapshot: WatchlistFocusSnapshot): void {
    this.setDataBadge('live', `${snapshot.items.length} names`);
    this.setContent(`
      <div style="display:grid;gap:10px">
        <div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.03);font-size:12px;line-height:1.5">
          ${escapeHtml(snapshot.summary)}
        </div>
        ${snapshot.items.map((item) => `
          <div style="display:grid;gap:8px;padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
              <div>
                <div style="font-size:12px;font-weight:600">${escapeHtml(item.name)}</div>
                <div style="font-size:11px;color:var(--text-dim)">${escapeHtml(item.symbol)}</div>
              </div>
              <div style="font-size:11px;padding:3px 6px;border:1px solid ${stanceTone(item.stance)};color:${stanceTone(item.stance)};text-transform:uppercase;letter-spacing:0.08em">${escapeHtml(item.stance.replace(/-/g, ' '))}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font-size:12px">
              <div><strong>Now:</strong> ${escapeHtml(formatMoney(item.price))}</div>
              <div><strong>Move:</strong> ${escapeHtml(formatPercent(item.change))}</div>
              <div><strong>RS vs Nifty:</strong> ${escapeHtml(formatPercent(item.relativeStrength))}</div>
              <div><strong>Intraday:</strong> ${escapeHtml(item.intradayState)}</div>
              <div><strong>Setup:</strong> ${escapeHtml(item.setup)}</div>
              <div><strong>Confidence:</strong> ${escapeHtml(`${item.confidence}%`)}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font-size:12px;color:var(--text-dim)">
              <div><strong>Chart:</strong> ${escapeHtml(item.breakoutState)}</div>
              <div><strong>Support:</strong> ${escapeHtml(formatMoney(item.support))}</div>
              <div><strong>Resistance:</strong> ${escapeHtml(formatMoney(item.resistance))}</div>
              <div><strong>VWAP:</strong> ${escapeHtml(formatMoney(item.vwap))}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font-size:12px;color:var(--text-dim)">
              <div><strong>Entry:</strong> ${escapeHtml(item.entryZone)}</div>
              <div><strong>Stop:</strong> ${escapeHtml(formatMoney(item.stopLevel))}</div>
              <div><strong>Target 1:</strong> ${escapeHtml(formatMoney(item.targetOne))}</div>
            </div>
            <div style="font-size:12px;line-height:1.5">${escapeHtml(item.note)}</div>
            <div style="display:flex;gap:8px;justify-content:flex-end">
              <button type="button" class="panels-reset-layout" data-quick-log="1" data-symbol="${escapeHtml(item.symbol)}" data-entry-price="${escapeHtml(item.price != null ? item.price.toFixed(2) : '')}" data-side="long" data-setup="${escapeHtml(item.stance)}" data-notes="${escapeHtml(item.note)}">Log Long</button>
              <button type="button" class="panels-reset-layout" data-quick-log="1" data-symbol="${escapeHtml(item.symbol)}" data-entry-price="${escapeHtml(item.price != null ? item.price.toFixed(2) : '')}" data-side="short" data-setup="${escapeHtml(item.stance)}" data-notes="${escapeHtml(item.note)}">Log Short</button>
            </div>
          </div>
        `).join('')}
      </div>
    `);
  }
}
