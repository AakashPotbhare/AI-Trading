import { Panel } from './Panel';
import { escapeHtml } from '@/utils/sanitize';
import type { SectorRotationSnapshot } from '@/services/sector-rotation';

function tone(stance: string): string {
  if (stance === 'leading') return '#8df0b2';
  if (stance === 'lagging') return '#ff8c8c';
  return '#f4d06f';
}

function formatPercent(value: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'N/A';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

export class SectorRotationPanel extends Panel {
  constructor() {
    super({ id: 'sector-rotation', title: 'Sector Rotation' });
  }

  public renderSnapshot(snapshot: SectorRotationSnapshot): void {
    this.setDataBadge('live', `${snapshot.items.length} sectors`);
    this.setContent(`
      <div style="display:grid;gap:10px">
        <div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.03);font-size:12px;line-height:1.5">
          ${escapeHtml(snapshot.summary)}
        </div>
        ${snapshot.items.map((item) => `
          <div style="display:grid;gap:8px;padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
              <div>
                <div style="font-size:12px;font-weight:600">${escapeHtml(item.sector)}</div>
                <div style="font-size:11px;color:var(--text-dim)">${escapeHtml(item.symbol)}</div>
              </div>
              <div style="font-size:11px;padding:3px 6px;border:1px solid ${tone(item.stance)};color:${tone(item.stance)};text-transform:uppercase;letter-spacing:0.08em">${escapeHtml(item.stance)}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font-size:12px">
              <div><strong>Move:</strong> ${escapeHtml(formatPercent(item.change))}</div>
              <div><strong>RS vs Nifty:</strong> ${escapeHtml(formatPercent(item.relativeStrength))}</div>
              <div><strong>Chart:</strong> ${escapeHtml(item.breakoutState)}</div>
              <div><strong>Intraday:</strong> ${escapeHtml(item.intradayState)}</div>
            </div>
            <div style="font-size:12px;line-height:1.5">${escapeHtml(item.note)}</div>
          </div>
        `).join('')}
      </div>
    `);
  }
}
