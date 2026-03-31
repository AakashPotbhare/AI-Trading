import { Panel } from './Panel';
import type { MarketRegimeSnapshot } from '@/services/market-regime';
import { escapeHtml } from '@/utils/sanitize';

function postureTone(posture: MarketRegimeSnapshot['posture']): string {
  if (posture === 'offensive') return '#8df0b2';
  if (posture === 'defensive') return '#ff8c8c';
  return '#f4d06f';
}

export class MarketRegimePanel extends Panel {
  constructor() {
    super({ id: 'market-regime', title: 'Market Regime' });
  }

  public renderSnapshot(snapshot: MarketRegimeSnapshot): void {
    this.setDataBadge('live', snapshot.state);
    this.setContent(`
      <div style="display:grid;gap:10px">
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.03)">
          <div style="display:grid;gap:6px">
            <div style="font-size:12px;font-weight:600">${escapeHtml(snapshot.summary)}</div>
            <div style="font-size:12px;line-height:1.5;color:var(--text-dim)">${escapeHtml(snapshot.playbook)}</div>
          </div>
          <div style="font-size:11px;padding:3px 6px;border:1px solid ${postureTone(snapshot.posture)};color:${postureTone(snapshot.posture)};text-transform:uppercase;letter-spacing:0.08em">${escapeHtml(snapshot.posture)}</div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font-size:12px">
          <div><strong>Market:</strong> ${escapeHtml(snapshot.marketStatusLabel)}</div>
          <div><strong>Confidence:</strong> ${escapeHtml(`${Math.round(snapshot.confidence * 100)}%`)}</div>
          <div><strong>Breadth:</strong> ${escapeHtml(snapshot.breadthPercent != null ? `${snapshot.breadthPercent}%` : 'N/A')}</div>
          <div><strong>Leaders:</strong> ${escapeHtml(snapshot.leaders.join(', ') || 'N/A')}</div>
          <div><strong>Laggards:</strong> ${escapeHtml(snapshot.laggards.join(', ') || 'N/A')}</div>
        </div>
        <div style="font-size:12px;line-height:1.5;color:var(--text-dim)">
          <strong>India Context:</strong> ${escapeHtml(snapshot.eventContext)}
        </div>
        <div style="font-size:12px;line-height:1.5;color:var(--text-dim)">
          <strong>Risk flag:</strong> ${escapeHtml(snapshot.riskFlag)}
        </div>
      </div>
    `);
  }
}
