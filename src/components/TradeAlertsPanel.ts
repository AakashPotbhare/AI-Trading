import { Panel } from './Panel';
import { escapeHtml } from '@/utils/sanitize';
import type { TradeAlertSnapshot } from '@/services/trade-alerts';
import { quickLogTrade } from '@/services/trade-journal-actions';

function severityTone(severity: 'high' | 'medium'): string {
  return severity === 'high' ? '#ff8c8c' : '#f4d06f';
}

export class TradeAlertsPanel extends Panel {
  constructor() {
    super({ id: 'trade-alerts', title: 'Trade Alerts' });
    this.content.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest('[data-quick-log]') as HTMLElement | null;
      if (!button) return;
      const symbol = button.getAttribute('data-symbol') || '';
      const side = button.getAttribute('data-side') === 'short' ? 'short' : 'long';
      const setup = button.getAttribute('data-setup') || 'Trade alert';
      const notes = button.getAttribute('data-notes') || '';
      if (!symbol) return;
      quickLogTrade({ symbol, side, setup, notes });
    });
  }

  public renderSnapshot(snapshot: TradeAlertSnapshot): void {
    this.setDataBadge('live', `${snapshot.alerts.length} alerts`);
    this.setContent(`
      <div style="display:grid;gap:10px">
        <div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.03);font-size:12px;line-height:1.5">
          ${escapeHtml(snapshot.summary)}
        </div>
        ${snapshot.alerts.map((alert) => `
          <div style="display:grid;gap:8px;padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
              <div>
                <div style="font-size:12px;font-weight:600">${escapeHtml(alert.title)}</div>
                <div style="font-size:11px;color:var(--text-dim)">${escapeHtml(alert.symbol)} · ${escapeHtml(alert.category)}${alert.sector ? ` · ${escapeHtml(alert.sector)}` : ''}</div>
              </div>
              <div style="display:grid;gap:4px;justify-items:end">
                <div style="font-size:11px;padding:3px 6px;border:1px solid ${severityTone(alert.severity)};color:${severityTone(alert.severity)};text-transform:uppercase;letter-spacing:0.08em">${escapeHtml(alert.severity)}</div>
                <div style="font-size:11px;color:var(--text-dim)">Conf ${escapeHtml(String(alert.confidence))}% · Prio ${escapeHtml(alert.priority.toFixed(1))}</div>
              </div>
            </div>
            <div style="font-size:12px;line-height:1.5">${escapeHtml(alert.message)}</div>
            <div style="display:flex;gap:8px;justify-content:flex-end">
              <button type="button" class="panels-reset-layout" data-quick-log="1" data-symbol="${escapeHtml(alert.symbol)}" data-side="long" data-setup="${escapeHtml(alert.title)}" data-notes="${escapeHtml(alert.message)}">Log Long</button>
              <button type="button" class="panels-reset-layout" data-quick-log="1" data-symbol="${escapeHtml(alert.symbol)}" data-side="short" data-setup="${escapeHtml(alert.title)}" data-notes="${escapeHtml(alert.message)}">Log Short</button>
            </div>
          </div>
        `).join('')}
      </div>
    `);
  }
}
