import { Panel } from './Panel';
import { escapeHtml } from '@/utils/sanitize';
import type { IndiaMarketCalendarSnapshot } from '@/services/india-market-calendar';

function tone(status: IndiaMarketCalendarSnapshot['marketStatus']): string {
  if (status === 'open') return '#8df0b2';
  if (status === 'pre-open' || status === 'closing' || status === 'post-close') return '#f4d06f';
  return '#ff8c8c';
}

function eventTone(priority: 'high' | 'medium'): string {
  return priority === 'high' ? '#8df0b2' : '#f4d06f';
}

export class IndiaMarketCalendarPanel extends Panel {
  constructor() {
    super({ id: 'india-market-calendar', title: 'India Market Calendar' });
  }

  public renderSnapshot(snapshot: IndiaMarketCalendarSnapshot): void {
    const statusTone = tone(snapshot.marketStatus);
    this.setDataBadge('live', snapshot.marketStatusLabel);
    this.setContent(`
      <div style="display:grid;gap:10px">
        <div style="display:grid;gap:8px;padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.03)">
          <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
            <div style="display:grid;gap:4px">
              <div style="font-size:12px;font-weight:600">${escapeHtml(snapshot.marketClock)}</div>
              <div style="font-size:12px;line-height:1.5;color:var(--text-dim)">${escapeHtml(snapshot.nextChangeLabel)}</div>
            </div>
            <div style="font-size:11px;padding:3px 6px;border:1px solid ${statusTone};color:${statusTone};text-transform:uppercase;letter-spacing:.08em">${escapeHtml(snapshot.marketStatusLabel)}</div>
          </div>
          ${snapshot.holidayLabel ? `<div style="font-size:12px;line-height:1.5;color:var(--text-dim)"><strong>Holiday:</strong> ${escapeHtml(snapshot.holidayLabel)}</div>` : ''}
          <div style="font-size:12px;line-height:1.5">${escapeHtml(snapshot.eventHeadline)}</div>
        </div>
        <div style="display:grid;gap:8px">
          ${snapshot.events.map((event) => `
            <div style="display:grid;gap:6px;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
              <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
                <div>
                  <div style="font-size:12px;font-weight:600">${escapeHtml(event.title)}</div>
                  <div style="font-size:11px;color:var(--text-dim)">${escapeHtml(event.windowLabel)}</div>
                </div>
                <div style="display:grid;gap:4px;justify-items:end">
                  <div style="font-size:11px;padding:3px 6px;border:1px solid ${eventTone(event.priority)};color:${eventTone(event.priority)};text-transform:uppercase;letter-spacing:.08em">${escapeHtml(event.priority)}</div>
                  <div style="font-size:10px;color:var(--text-dim);text-transform:uppercase;letter-spacing:.08em">${escapeHtml(event.status)}</div>
                </div>
              </div>
              <div style="font-size:12px;line-height:1.5;color:var(--text-dim)">${escapeHtml(event.note)}</div>
            </div>
          `).join('')}
        </div>
        <div style="font-size:11px;color:var(--text-dim);line-height:1.5">${escapeHtml(snapshot.standardsNote)}</div>
      </div>
    `);
  }
}
