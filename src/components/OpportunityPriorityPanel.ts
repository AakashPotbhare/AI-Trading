import { Panel } from './Panel';
import { escapeHtml } from '@/utils/sanitize';
import type { OpportunityPrioritySnapshot } from '@/services/opportunity-priority';
import { quickLogTrade } from '@/services/trade-journal-actions';

function tone(conviction: 'high' | 'medium' | 'watch'): string {
  if (conviction === 'high') return '#8df0b2';
  if (conviction === 'medium') return '#f4d06f';
  return '#ff8c8c';
}

export class OpportunityPriorityPanel extends Panel {
  constructor() {
    super({ id: 'opportunity-priority', title: 'Opportunity Priority' });
    this.content.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest('[data-quick-log]') as HTMLElement | null;
      if (!button) return;
      const symbol = button.getAttribute('data-symbol') || '';
      const side = button.getAttribute('data-side') === 'short' ? 'short' : 'long';
      const setup = button.getAttribute('data-setup') || 'Priority queue';
      const notes = button.getAttribute('data-notes') || '';
      if (!symbol) return;
      quickLogTrade({ symbol, side, setup, notes });
    });
  }

  public renderSnapshot(snapshot: OpportunityPrioritySnapshot): void {
    this.setDataBadge('live', `${snapshot.items.length} queued`);
    this.setContent(`
      <div style="display:grid;gap:10px">
        <div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.03);font-size:12px;line-height:1.5">
          ${escapeHtml(snapshot.summary)}
        </div>
        ${snapshot.items.map((item, index) => `
          <div style="display:grid;gap:8px;padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
              <div>
                <div style="font-size:12px;font-weight:600">#${index + 1} ${escapeHtml(item.title)}</div>
                <div style="font-size:11px;color:var(--text-dim)">${escapeHtml(item.symbol)} · ${escapeHtml(item.source)}${item.sector ? ` · ${escapeHtml(item.sector)}` : ''}</div>
              </div>
              <div style="display:grid;gap:4px;justify-items:end">
                <div style="font-size:11px;padding:3px 6px;border:1px solid ${tone(item.conviction)};color:${tone(item.conviction)};text-transform:uppercase;letter-spacing:0.08em">${escapeHtml(item.conviction)}</div>
                <div style="font-size:11px;color:var(--text-dim)">Priority ${escapeHtml(item.priority.toFixed(1))} · Conf ${escapeHtml(String(item.confidence))}%</div>
              </div>
            </div>
            <div style="font-size:12px;line-height:1.5">${escapeHtml(item.reason)}</div>
            <div style="font-size:12px;line-height:1.5;color:var(--text-dim)"><strong>Action:</strong> ${escapeHtml(item.action)}</div>
            <div style="display:flex;gap:8px;justify-content:flex-end">
              <button type="button" class="panels-reset-layout" data-quick-log="1" data-symbol="${escapeHtml(item.symbol)}" data-side="long" data-setup="${escapeHtml(item.title)}" data-notes="${escapeHtml(item.reason)}">Log Long</button>
              <button type="button" class="panels-reset-layout" data-quick-log="1" data-symbol="${escapeHtml(item.symbol)}" data-side="short" data-setup="${escapeHtml(item.title)}" data-notes="${escapeHtml(item.reason)}">Log Short</button>
            </div>
          </div>
        `).join('')}
      </div>
    `);
  }
}
