import { Panel } from './Panel';
import type { IntradayOpportunitySnapshot, IntradayOpportunity } from '@/services/intraday-opportunities';
import { escapeHtml } from '@/utils/sanitize';
import { miniSparkline } from '@/utils/sparkline';
import { quickLogTrade } from '@/services/trade-journal-actions';

function setupTone(setup: IntradayOpportunity['setup']): string {
  if (setup === 'momentum') return '#8df0b2';
  if (setup === 'breakout-watch' || setup === 'dip-buy-watch') return '#f4d06f';
  return '#ff8c8c';
}

function formatPercent(value: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'N/A';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

export class IntradayOpportunitiesPanel extends Panel {
  constructor() {
    super({ id: 'intraday-opportunities', title: 'Intraday Scanner' });
    this.content.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest('[data-quick-log]') as HTMLElement | null;
      if (!button) return;
      const symbol = button.getAttribute('data-symbol') || '';
      const side = button.getAttribute('data-side') === 'short' ? 'short' : 'long';
      const setup = button.getAttribute('data-setup') || 'Intraday scanner';
      const notes = button.getAttribute('data-notes') || '';
      const rawEntryPrice = button.getAttribute('data-entry-price') || '';
      const entryPrice = rawEntryPrice && Number.isFinite(Number(rawEntryPrice)) ? Number(rawEntryPrice) : undefined;
      if (!symbol) return;
      quickLogTrade({ symbol, side, setup, notes, entryPrice });
    });
  }

  public renderSnapshot(snapshot: IntradayOpportunitySnapshot): void {
    this.setDataBadge('live', `${snapshot.items.length} setups`);
    this.setContent(`
      <div style="display:grid;gap:12px">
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
              <div style="font-size:11px;padding:3px 6px;border:1px solid ${setupTone(item.setup)};color:${setupTone(item.setup)};text-transform:uppercase;letter-spacing:0.08em">${escapeHtml(item.setup.replace(/-/g, ' '))}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font-size:12px">
              <div><strong>Now:</strong> ${escapeHtml(item.price != null ? `Rs ${item.price.toFixed(2)}` : 'N/A')}</div>
              <div><strong>Move:</strong> ${escapeHtml(formatPercent(item.change))}</div>
              <div><strong>RS vs Nifty:</strong> ${escapeHtml(formatPercent(item.relativeStrength))}</div>
              <div><strong>Score:</strong> ${escapeHtml(item.score.toFixed(2))}</div>
              <div><strong>Chart:</strong> ${escapeHtml(item.breakoutState)}</div>
              <div><strong>Confidence:</strong> ${escapeHtml(`${item.confidence}%`)}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font-size:12px;color:var(--text-dim)">
              <div><strong>Support:</strong> ${escapeHtml(item.support != null ? `Rs ${item.support.toFixed(2)}` : 'N/A')}</div>
              <div><strong>Resistance:</strong> ${escapeHtml(item.resistance != null ? `Rs ${item.resistance.toFixed(2)}` : 'N/A')}</div>
              <div><strong>Stop:</strong> ${escapeHtml(item.stopLevel != null ? `Rs ${item.stopLevel.toFixed(2)}` : 'N/A')}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font-size:12px;color:var(--text-dim)">
              <div><strong>Intraday:</strong> ${escapeHtml(item.intradayState)}</div>
              <div><strong>VWAP:</strong> ${escapeHtml(item.vwap != null ? `Rs ${item.vwap.toFixed(2)}` : 'N/A')}</div>
              <div><strong>OR High:</strong> ${escapeHtml(item.openingRangeHigh != null ? `Rs ${item.openingRangeHigh.toFixed(2)}` : 'N/A')}</div>
              <div><strong>OR Low:</strong> ${escapeHtml(item.openingRangeLow != null ? `Rs ${item.openingRangeLow.toFixed(2)}` : 'N/A')}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font-size:12px;color:var(--text-dim)">
              <div><strong>PD High:</strong> ${escapeHtml(item.priorDayHigh != null ? `Rs ${item.priorDayHigh.toFixed(2)}` : 'N/A')}</div>
              <div><strong>PD Low:</strong> ${escapeHtml(item.priorDayLow != null ? `Rs ${item.priorDayLow.toFixed(2)}` : 'N/A')}</div>
              <div><strong>Entry:</strong> ${escapeHtml(item.entryZone)}</div>
              <div><strong>T1:</strong> ${escapeHtml(item.targetOne != null ? `Rs ${item.targetOne.toFixed(2)}` : 'N/A')}</div>
              <div><strong>T2:</strong> ${escapeHtml(item.targetTwo != null ? `Rs ${item.targetTwo.toFixed(2)}` : 'N/A')}</div>
            </div>
            ${item.sparkline.length > 1 ? `<div style="display:flex;justify-content:flex-end">${miniSparkline(item.sparkline, item.change, 96, 24)}</div>` : ''}
            <div style="font-size:12px;line-height:1.5">${escapeHtml(item.rationale)}</div>
            <div style="font-size:12px;line-height:1.5"><strong>Plan:</strong> ${escapeHtml(item.actionPlan)}</div>
            <div style="font-size:12px;line-height:1.5;color:var(--text-dim)"><strong>Risk:</strong> ${escapeHtml(item.risk)}</div>
            <div style="display:flex;gap:8px;justify-content:flex-end">
              <button type="button" class="panels-reset-layout" data-quick-log="1" data-symbol="${escapeHtml(item.symbol)}" data-entry-price="${escapeHtml(item.price != null ? item.price.toFixed(2) : '')}" data-side="long" data-setup="${escapeHtml(item.setup)}" data-notes="${escapeHtml(item.rationale)}">Log Long</button>
              <button type="button" class="panels-reset-layout" data-quick-log="1" data-symbol="${escapeHtml(item.symbol)}" data-entry-price="${escapeHtml(item.price != null ? item.price.toFixed(2) : '')}" data-side="short" data-setup="${escapeHtml(item.setup)}" data-notes="${escapeHtml(item.risk)}">Log Short</button>
            </div>
          </div>
        `).join('')}
      </div>
    `);
  }
}
