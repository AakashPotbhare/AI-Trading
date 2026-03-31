import { Panel } from './Panel';
import { escapeHtml, sanitizeUrl } from '@/utils/sanitize';
import type { FinanceMorningCockpitSnapshot } from '@/services/finance-morning-cockpit';

function stanceTone(stance: FinanceMorningCockpitSnapshot['stance']): string {
  if (stance === 'offensive') return '#8df0b2';
  if (stance === 'defensive') return '#ff8c8c';
  return '#f4d06f';
}

function actionColor(action: string): string {
  if (action === 'buy-bias') return '#8df0b2';
  if (action === 'reduce-risk') return '#ff8c8c';
  return '#f4d06f';
}

/** Convert NSE/BSE symbol to TradingView symbol format */
function tvSymbol(raw: string): string {
  if (raw === '^NSEI') return 'NSE:NIFTY';
  if (raw === '^NSEBANK') return 'NSE:BANKNIFTY';
  if (raw === '^BSESN') return 'BSE:SENSEX';
  if (raw.endsWith('.NS')) return `NSE:${raw.slice(0, -3)}`;
  if (raw.endsWith('.BO')) return `BSE:${raw.slice(0, -3)}`;
  return raw;
}

function tvUrl(symbol: string): string {
  return `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(tvSymbol(symbol))}`;
}

export class FinanceMorningCockpitPanel extends Panel {
  constructor() {
    super({ id: 'finance-morning-cockpit', title: 'Morning Cockpit' });
  }

  public renderSnapshot(snapshot: FinanceMorningCockpitSnapshot): void {
    this.setDataBadge('live', snapshot.stance);
    const tone = stanceTone(snapshot.stance);

    const newsImpactHtml = snapshot.newsImpact.length > 0 ? `
      <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
        <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:8px">Today's News Impact</div>
        <div style="display:grid;gap:6px">
          ${snapshot.newsImpact.map((item, idx) => `
            <details id="cockpit-idea-${idx}" style="border-radius:8px;background:rgba(255,255,255,0.025);border-left:3px solid ${actionColor(item.action)};overflow:hidden">
              <summary style="list-style:none;padding:8px 10px;cursor:pointer;display:flex;justify-content:space-between;gap:8px;align-items:flex-start;user-select:none">
                <div style="font-size:11px;font-weight:600;line-height:1.4;flex:1">${escapeHtml(item.headline)}</div>
                <div style="display:flex;gap:6px;align-items:center;flex-shrink:0">
                  <div style="font-size:10px;padding:2px 5px;border-radius:3px;background:rgba(255,255,255,0.06);text-transform:uppercase;letter-spacing:.06em;color:${actionColor(item.action)}">${escapeHtml(item.action.replace(/-/g, ' '))}</div>
                  <div style="font-size:10px;color:var(--text-dim)">▼</div>
                </div>
              </summary>
              <div style="padding:0 10px 10px;display:grid;gap:8px">
                <div style="font-size:11px;color:var(--text-dim);line-height:1.5">${escapeHtml(item.whyItMatters)}</div>
                <div style="display:grid;gap:4px">
                  <div style="font-size:11px;line-height:1.5"><span style="color:var(--text-dim);text-transform:uppercase;letter-spacing:.06em;font-size:10px">Setup · </span>${escapeHtml(item.setup)}</div>
                  <div style="font-size:11px;line-height:1.5"><span style="color:var(--text-dim);text-transform:uppercase;letter-spacing:.06em;font-size:10px">Trigger · </span>${escapeHtml(item.trigger)}</div>
                  <div style="font-size:11px;line-height:1.5"><span style="color:#ff8c8c;text-transform:uppercase;letter-spacing:.06em;font-size:10px">Risk · </span>${escapeHtml(item.risk)}</div>
                  <div style="font-size:11px;line-height:1.5;color:var(--text-dim)">${escapeHtml(item.evidence)}</div>
                </div>
                <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center">
                  <span style="font-size:10px;color:var(--text-dim)">${escapeHtml(item.sector)} ·</span>
                  ${item.symbols.map((sym) => `
                    <a href="${sanitizeUrl(tvUrl(sym))}" target="_blank" rel="noopener noreferrer"
                       title="Open ${escapeHtml(tvSymbol(sym))} on TradingView"
                       style="font-size:10px;padding:2px 6px;border-radius:3px;background:rgba(255,255,255,0.09);color:inherit;text-decoration:none;border:1px solid rgba(255,255,255,0.1);cursor:pointer">
                      ${escapeHtml(sym.replace('.NS', '').replace('.BO', ''))} ↗
                    </a>
                  `).join('')}
                </div>
                ${item.link ? `<a href="${sanitizeUrl(item.link)}" target="_blank" rel="noopener noreferrer" style="font-size:10px;color:var(--text-dim);text-decoration:underline;text-underline-offset:2px">Read full article ↗</a>` : ''}
              </div>
            </details>
          `).join('')}
        </div>
      </div>
    ` : '';

    this.setContent(`
      <div style="display:grid;gap:10px">
        <div style="display:grid;gap:8px;padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.03)">
          <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
            <div style="font-size:12px;font-weight:600">${escapeHtml(snapshot.title)}</div>
            <div style="font-size:11px;padding:3px 6px;border:1px solid ${tone};color:${tone};text-transform:uppercase;letter-spacing:.08em">${escapeHtml(snapshot.stance)}</div>
          </div>
          <div style="font-size:12px;line-height:1.5">${escapeHtml(snapshot.summary)}</div>
          ${snapshot.macroContext ? `<div style="font-size:11px;color:var(--text-dim);border-top:1px solid var(--border);padding-top:6px;margin-top:2px">${escapeHtml(snapshot.macroContext)}</div>` : ''}
        </div>

        ${newsImpactHtml}

        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
          ${snapshot.quickStats.map((item) => `
            <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
              <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">${escapeHtml(item.label)}</div>
              <div style="margin-top:4px;font-size:12px;font-weight:600;line-height:1.4">${escapeHtml(item.value)}</div>
            </div>
          `).join('')}
        </div>

        <div style="display:grid;gap:8px">
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:4px">Opening Bias</div>
            <div style="font-size:12px;line-height:1.5">${escapeHtml(snapshot.openingBias)}</div>
          </div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:4px">Wait For</div>
            <div style="font-size:12px;line-height:1.5">${escapeHtml(snapshot.waitFor)}</div>
          </div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:4px">Invalidation</div>
            <div style="font-size:12px;line-height:1.5">${escapeHtml(snapshot.invalidation)}</div>
          </div>
        </div>

        <div style="display:grid;gap:8px">
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Focus Sectors</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px">
              ${(snapshot.focusSectors.length > 0 ? snapshot.focusSectors : ['No clear lead yet']).map((item) => `
                <div style="font-size:11px;padding:4px 8px;border:1px solid var(--border);border-radius:999px;background:rgba(255,255,255,0.025)">
                  ${escapeHtml(item)}
                </div>
              `).join('')}
            </div>
          </div>

          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">First Focus Names</div>
            <div style="display:grid;gap:8px">
              ${(snapshot.focusNames.length > 0 ? snapshot.focusNames : [{
                symbol: '',
                name: 'No lead scanner name yet',
                setup: 'wait',
                reason: 'Use the first 15-30 minutes to promote only names with confirmed relative strength.',
                action: 'Do not force a name into the list before structure is clear.',
              }]).map((item) => `
                <div style="padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.025)">
                  <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
                    <div>
                      ${item.symbol
                        ? `<a href="${sanitizeUrl(tvUrl(item.symbol))}" target="_blank" rel="noopener noreferrer" style="font-size:12px;font-weight:600;color:inherit;text-decoration:none">${escapeHtml(item.name)} ↗</a>`
                        : `<div style="font-size:12px;font-weight:600">${escapeHtml(item.name)}</div>`
                      }
                      <div style="font-size:11px;color:var(--text-dim)">${escapeHtml(item.symbol || item.setup)}</div>
                    </div>
                    <div style="font-size:11px;color:var(--text-dim);text-transform:uppercase;letter-spacing:.08em">${escapeHtml(item.setup.replace(/-/g, ' '))}</div>
                  </div>
                  <div style="margin-top:6px;font-size:12px;line-height:1.5">${escapeHtml(item.reason)}</div>
                  <div style="margin-top:6px;font-size:12px;line-height:1.5;color:var(--text-dim)"><strong>Action:</strong> ${escapeHtml(item.action)}</div>
                </div>
              `).join('')}
            </div>
          </div>

          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Risk Checks</div>
            <div style="display:grid;gap:6px">
              ${snapshot.riskChecks.map((item) => `
                <div style="display:grid;grid-template-columns:8px minmax(0,1fr);gap:8px;align-items:flex-start;font-size:12px;line-height:1.5">
                  <div style="width:8px;height:8px;border-radius:2px;background:rgba(255,120,120,0.85);margin-top:5px"></div>
                  <div>${escapeHtml(item)}</div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `);
  }
}
