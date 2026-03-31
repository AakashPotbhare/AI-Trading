import { Panel } from './Panel';
import { formatIndiaNumber } from '@/config/india-trading';
import type { IndiaMarketPulseResponse } from '@/services/india-market-pulse';
import { escapeHtml } from '@/utils/sanitize';

function formatChange(change: number | null): string {
  if (typeof change !== 'number' || !Number.isFinite(change)) return 'Flat';
  return `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`;
}

function formatPrice(price: number | null, currency: string): string {
  if (typeof price !== 'number' || !Number.isFinite(price)) return 'N/A';
  const prefix = currency === 'INR' ? 'Rs ' : currency === 'USD' ? '$' : '';
  return `${prefix}${formatIndiaNumber(price, 2)}`;
}

export class IndiaMarketPulsePanel extends Panel {
  constructor() {
    super({ id: 'india-market-pulse', title: 'India Market Pulse' });
  }

  public renderPulse(snapshot: IndiaMarketPulseResponse): void {
    this.setDataBadge('live', snapshot.source);
    this.resetRetryBackoff();
    this.setContent(`
      <div style="display:grid;gap:10px">
        ${snapshot.quotes.map((quote) => `
          <div style="display:flex;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.03)">
            <div>
              <div style="font-size:12px;font-weight:600">${escapeHtml(quote.name)}</div>
              <div style="font-size:11px;color:var(--text-dim)">${escapeHtml(quote.display)}</div>
            </div>
            <div style="text-align:right">
              <div style="font-size:12px;font-weight:600">${escapeHtml(formatPrice(quote.price, quote.currency))}</div>
              <div style="font-size:11px;color:${(quote.change ?? 0) >= 0 ? '#8df0b2' : '#ff8c8c'}">${escapeHtml(formatChange(quote.change))}</div>
            </div>
          </div>
        `).join('')}
      </div>
    `);
  }
}
