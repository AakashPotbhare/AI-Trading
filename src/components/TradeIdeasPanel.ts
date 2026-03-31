import { Panel } from './Panel';
import type { TradeIdeaSnapshot, TradeIdeaAction } from '@/services/trade-ideas';
import { escapeHtml } from '@/utils/sanitize';

function actionLabel(action: TradeIdeaAction): string {
  switch (action) {
    case 'buy-bias': return 'Buy Bias';
    case 'reduce-risk': return 'Reduce Risk';
    case 'watch': return 'Watch';
    default: return 'Wait';
  }
}

function actionTone(action: TradeIdeaAction): string {
  switch (action) {
    case 'buy-bias': return '#8df0b2';
    case 'reduce-risk': return '#ff8c8c';
    case 'watch': return '#f4d06f';
    default: return 'var(--text-dim)';
  }
}

export class TradeIdeasPanel extends Panel {
  constructor() {
    super({ id: 'trade-ideas', title: 'Decision Board' });
  }

  public renderIdeas(snapshot: TradeIdeaSnapshot): void {
    this.setDataBadge('live', `${snapshot.ideas.length} ideas`);
    this.resetRetryBackoff();
    this.setContent(`
      <div style="display:grid;gap:12px">
        <div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.03)">
          <div style="font-size:12px;font-weight:600">${escapeHtml(snapshot.summary)}</div>
          <div style="margin-top:4px;font-size:11px;color:var(--text-dim)">${escapeHtml(snapshot.sessionLabel)}</div>
        </div>
        ${snapshot.ideas.map((idea) => `
          <div style="display:grid;gap:8px;padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
              <div>
                <div style="font-size:12px;font-weight:600">${escapeHtml(idea.sector)}</div>
                <div style="margin-top:4px;font-size:12px;line-height:1.5">${escapeHtml(idea.headline)}</div>
              </div>
              <div style="font-size:11px;padding:3px 6px;border:1px solid ${actionTone(idea.action)};color:${actionTone(idea.action)};text-transform:uppercase;letter-spacing:0.08em">${escapeHtml(actionLabel(idea.action))}</div>
            </div>
            <div style="font-size:11px;color:var(--text-dim)">Symbols: ${escapeHtml(idea.symbols.join(', '))} · Confidence ${(idea.confidence * 100).toFixed(0)}%</div>
            <div style="font-size:12px;line-height:1.5">${escapeHtml(idea.whyItMatters)}</div>
            <div style="font-size:12px;line-height:1.5;color:var(--text-dim)"><strong>Evidence:</strong> ${escapeHtml(idea.evidence)}</div>
            <div style="font-size:12px;line-height:1.5;color:var(--text-dim)"><strong>Market context:</strong> ${escapeHtml(idea.marketContext)}</div>
            <div style="font-size:12px;line-height:1.5"><strong>Setup:</strong> ${escapeHtml(idea.setup)}</div>
            <div style="font-size:12px;line-height:1.5"><strong>Trigger:</strong> ${escapeHtml(idea.trigger)}</div>
            <div style="font-size:12px;line-height:1.5;color:var(--text-dim)"><strong>Risk:</strong> ${escapeHtml(idea.risk)}</div>
          </div>
        `).join('')}
      </div>
    `);
  }
}
