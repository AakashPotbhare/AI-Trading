import { Panel } from './Panel';
import { escapeHtml } from '@/utils/sanitize';
import type { SessionRecapSnapshot } from '@/services/session-recap';

export class SessionRecapPanel extends Panel {
  constructor() {
    super({ id: 'session-recap', title: 'Session Recap' });
  }

  public renderSnapshot(snapshot: SessionRecapSnapshot): void {
    this.setDataBadge('live', 'review');
    this.setContent(`
      <div style="display:grid;gap:10px">
        <div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.03)">
          <div style="font-size:12px;font-weight:600">${escapeHtml(snapshot.title)}</div>
          <div style="margin-top:4px;font-size:12px;line-height:1.5">${escapeHtml(snapshot.summary)}</div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
          ${snapshot.snapshotFields.map((field) => `
            <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
              <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">${escapeHtml(field.label)}</div>
              <div style="margin-top:4px;font-size:12px;font-weight:600;line-height:1.4">${escapeHtml(field.value)}</div>
            </div>
          `).join('')}
        </div>
        <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
          <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:4px">What Worked</div>
          <div style="font-size:12px;line-height:1.5">${escapeHtml(snapshot.whatWorked)}</div>
        </div>
        <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
          <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:4px">Caution</div>
          <div style="font-size:12px;line-height:1.5">${escapeHtml(snapshot.caution)}</div>
        </div>
        <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
          <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:4px">Tomorrow Focus</div>
          <div style="font-size:12px;line-height:1.5">${escapeHtml(snapshot.tomorrowFocus)}</div>
        </div>
        <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
          <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:4px">Coaching View</div>
          <div style="font-size:13px;font-weight:600;line-height:1.5">${escapeHtml(snapshot.coachingView.headline)}</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-top:10px">
            <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.015)">
              <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Trust</div>
              <div style="display:grid;gap:6px;font-size:12px;line-height:1.45">
                ${snapshot.coachingView.trust.map((item) => `
                  <div>${escapeHtml(item)}</div>
                `).join('')}
              </div>
            </div>
            <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.015)">
              <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Avoid</div>
              <div style="display:grid;gap:6px;font-size:12px;line-height:1.45">
                ${snapshot.coachingView.avoid.map((item) => `
                  <div>${escapeHtml(item)}</div>
                `).join('')}
              </div>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px">
            ${snapshot.coachingView.evidence.map((item) => `
              <span style="padding:4px 8px;border:1px solid var(--border);border-radius:999px;background:rgba(255,255,255,0.02);font-size:11px;color:var(--text-dim)">${escapeHtml(item)}</span>
            `).join('')}
          </div>
        </div>
        <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
          <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Morning Game Plan</div>
          <div style="display:grid;gap:10px">
            <div>
              <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:4px">Opening Bias</div>
              <div style="font-size:12px;line-height:1.5">${escapeHtml(snapshot.morningGamePlan.openingBias)}</div>
            </div>
            <div>
              <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:4px">Wait For</div>
              <div style="display:grid;gap:6px">
                ${snapshot.morningGamePlan.waitFor.map((item) => `
                  <div style="display:grid;grid-template-columns:8px minmax(0,1fr);gap:8px;align-items:flex-start;font-size:12px;line-height:1.5">
                    <div style="width:8px;height:8px;border-radius:999px;background:var(--accent, #6aa6ff);margin-top:5px"></div>
                    <div>${escapeHtml(item)}</div>
                  </div>
                `).join('')}
              </div>
            </div>
            <div>
              <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:4px">First Focus</div>
              <div style="display:grid;gap:6px">
                ${snapshot.morningGamePlan.firstFocus.map((item) => `
                  <div style="display:grid;grid-template-columns:8px minmax(0,1fr);gap:8px;align-items:flex-start;font-size:12px;line-height:1.5">
                    <div style="width:8px;height:8px;border-radius:999px;background:rgba(255,255,255,0.45);margin-top:5px"></div>
                    <div>${escapeHtml(item)}</div>
                  </div>
                `).join('')}
              </div>
            </div>
            <div>
              <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:4px">Invalidates The Plan</div>
              <div style="display:grid;gap:6px">
                ${snapshot.morningGamePlan.invalidation.map((item) => `
                  <div style="display:grid;grid-template-columns:8px minmax(0,1fr);gap:8px;align-items:flex-start;font-size:12px;line-height:1.5">
                    <div style="width:8px;height:8px;border-radius:2px;background:rgba(255,120,120,0.85);margin-top:5px"></div>
                    <div>${escapeHtml(item)}</div>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
        <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
          <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Key Coaching Notes</div>
          <div style="display:grid;gap:8px">
            ${snapshot.bullets.map((item) => `
              <div style="display:grid;grid-template-columns:8px minmax(0,1fr);gap:8px;align-items:flex-start;font-size:12px;line-height:1.5">
                <div style="width:8px;height:8px;border-radius:999px;background:var(--accent, #6aa6ff);margin-top:5px"></div>
                <div>${escapeHtml(item)}</div>
              </div>
            `).join('')}
          </div>
        </div>
        <div style="display:grid;gap:8px">
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Next Session Checklist</div>
            <div style="display:grid;gap:8px">
              ${snapshot.nextSessionChecklist.map((item) => `
                <div style="display:grid;grid-template-columns:16px minmax(0,1fr);gap:8px;align-items:flex-start;font-size:12px;line-height:1.5">
                  <div style="width:16px;height:16px;border-radius:5px;border:1px solid var(--border);background:rgba(255,255,255,0.01);margin-top:1px"></div>
                  <div>${escapeHtml(item)}</div>
                </div>
              `).join('')}
            </div>
          </div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Actionable Watchlist</div>
            <div style="display:grid;gap:8px">
              ${snapshot.watchlistPlan.map((item) => `
                <div style="font-size:12px;line-height:1.5;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.025)">
                  ${escapeHtml(item)}
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `);
  }
}
