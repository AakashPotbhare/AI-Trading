import { Panel } from './Panel';
import { formatIndiaMoney } from '@/config/india-trading';
import { escapeHtml } from '@/utils/sanitize';
import {
  getRiskControlPreferences,
  setRiskControlPreferences,
  type RiskControlsSnapshot,
} from '@/services/risk-controls';

function postureTone(posture: RiskControlsSnapshot['posture']): string {
  if (posture === 'offensive') return '#8df0b2';
  if (posture === 'defensive') return '#ff8c8c';
  return '#f4d06f';
}

function tradeStateTone(state: RiskControlsSnapshot['tradeState']): string {
  return state === 'ready' ? '#8df0b2' : '#f4d06f';
}

function formatMoney(value: number): string {
  return formatIndiaMoney(value, 0, 0);
}

function formatMoney2(value: number): string {
  return formatIndiaMoney(value, 2, 2);
}

function formatNumberInput(value: number): string {
  return value.toFixed(2);
}

export class RiskControlsPanel extends Panel {
  private overlay: HTMLElement | null = null;

  constructor() {
    super({ id: 'risk-controls', title: 'Risk Controls' });
    this.createSettingsButton();
  }

  private createSettingsButton(): void {
    const button = document.createElement('button');
    button.className = 'live-news-settings-btn';
    button.title = 'Edit risk guardrails';
    button.textContent = 'Risk';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      this.openRiskModal();
    });
    this.header.appendChild(button);
  }

  private openRiskModal(): void {
    if (this.overlay) return;

    const prefs = getRiskControlPreferences();
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay active';
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) this.closeRiskModal();
    });

    const modal = document.createElement('div');
    modal.className = 'modal unified-settings-modal';
    modal.style.maxWidth = '760px';
    modal.innerHTML = `
      <div class="modal-header">
        <span class="modal-title">Risk guardrails</span>
        <button class="modal-close" aria-label="Close">×</button>
      </div>
      <div style="padding:14px 16px 16px 16px;display:grid;gap:14px">
        <div style="color:var(--text-dim);font-size:12px;line-height:1.5">
          Advisory only. Set the capital base and sizing caps once, then let the panel translate live regime data into a practical trade size.
        </div>
        <label style="display:grid;gap:6px;font-size:12px">
          <span>Account capital (Rs)</span>
          <input id="wmAccountCapital" type="number" min="0" step="1000" style="background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px" />
        </label>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px">
          <label style="display:grid;gap:6px;font-size:12px">
            <span>Risk per trade (%)</span>
            <input id="wmRiskPerTradePct" type="number" min="0.1" step="0.05" style="background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px" />
          </label>
          <label style="display:grid;gap:6px;font-size:12px">
            <span>Max daily loss (%)</span>
            <input id="wmMaxDailyLossPct" type="number" min="0.25" step="0.05" style="background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px" />
          </label>
          <label style="display:grid;gap:6px;font-size:12px">
            <span>Max concurrent positions</span>
            <input id="wmMaxConcurrentPositions" type="number" min="1" step="1" style="background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px" />
          </label>
          <label style="display:grid;gap:6px;font-size:12px">
            <span>Gross exposure cap (%)</span>
            <input id="wmMaxPortfolioExposurePct" type="number" min="5" step="1" style="background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px" />
          </label>
          <label style="display:grid;gap:6px;font-size:12px">
            <span>Single-position cap (%)</span>
            <input id="wmMaxSinglePositionExposurePct" type="number" min="1" step="1" style="background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px" />
          </label>
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="panels-reset-layout" id="wmRiskResetBtn">Reset defaults</button>
          <button type="button" class="panels-reset-layout" id="wmRiskCancelBtn">Cancel</button>
          <button type="button" class="panels-reset-layout" id="wmRiskSaveBtn" style="border-color:var(--text-dim);color:var(--text)">Save</button>
        </div>
      </div>
    `;

    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    this.overlay = overlay;

    const accountCapital = modal.querySelector('#wmAccountCapital');
    const riskPerTradePct = modal.querySelector('#wmRiskPerTradePct');
    const maxDailyLossPct = modal.querySelector('#wmMaxDailyLossPct');
    const maxConcurrentPositions = modal.querySelector('#wmMaxConcurrentPositions');
    const maxPortfolioExposurePct = modal.querySelector('#wmMaxPortfolioExposurePct');
    const maxSinglePositionExposurePct = modal.querySelector('#wmMaxSinglePositionExposurePct');

    if (accountCapital instanceof HTMLInputElement) accountCapital.value = String(prefs.accountCapital);
    if (riskPerTradePct instanceof HTMLInputElement) riskPerTradePct.value = formatNumberInput(prefs.riskPerTradePct * 100);
    if (maxDailyLossPct instanceof HTMLInputElement) maxDailyLossPct.value = formatNumberInput(prefs.maxDailyLossPct * 100);
    if (maxConcurrentPositions instanceof HTMLInputElement) maxConcurrentPositions.value = String(prefs.maxConcurrentPositions);
    if (maxPortfolioExposurePct instanceof HTMLInputElement) maxPortfolioExposurePct.value = formatNumberInput(prefs.maxPortfolioExposurePct * 100);
    if (maxSinglePositionExposurePct instanceof HTMLInputElement) maxSinglePositionExposurePct.value = formatNumberInput(prefs.maxSinglePositionExposurePct * 100);

    const readNumber = (node: Element | null): number => {
      if (!(node instanceof HTMLInputElement)) return 0;
      const parsed = Number(node.value);
      return Number.isFinite(parsed) ? parsed : 0;
    };

    const save = (): void => {
      setRiskControlPreferences({
        accountCapital: Math.max(0, readNumber(accountCapital)),
        riskPerTradePct: Math.max(0.001, readNumber(riskPerTradePct) / 100),
        maxDailyLossPct: Math.max(0.0025, readNumber(maxDailyLossPct) / 100),
        maxConcurrentPositions: Math.max(1, Math.round(readNumber(maxConcurrentPositions))),
        maxPortfolioExposurePct: Math.max(0.05, readNumber(maxPortfolioExposurePct) / 100),
        maxSinglePositionExposurePct: Math.max(0.01, readNumber(maxSinglePositionExposurePct) / 100),
      });
      this.closeRiskModal();
    };

    modal.querySelector('.modal-close')?.addEventListener('click', () => this.closeRiskModal());
    modal.querySelector('#wmRiskCancelBtn')?.addEventListener('click', () => this.closeRiskModal());
    modal.querySelector('#wmRiskSaveBtn')?.addEventListener('click', save);
    modal.querySelector('#wmRiskResetBtn')?.addEventListener('click', () => {
      setRiskControlPreferences({
        accountCapital: 1_000_000,
        riskPerTradePct: 0.0075,
        maxDailyLossPct: 0.02,
        maxConcurrentPositions: 4,
        maxPortfolioExposurePct: 0.35,
        maxSinglePositionExposurePct: 0.20,
      });
      this.closeRiskModal();
    });
  }

  private closeRiskModal(): void {
    this.overlay?.remove();
    this.overlay = null;
  }

  public renderSnapshot(snapshot: RiskControlsSnapshot): void {
    this.setDataBadge('live', snapshot.tradeState);
    const postureColor = postureTone(snapshot.posture);
    const stateColor = tradeStateTone(snapshot.tradeState);
    this.setContent(`
      <div style="display:grid;gap:10px">
        <div style="display:grid;gap:8px;padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.03)">
          <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
            <div style="display:grid;gap:4px">
              <div style="font-size:12px;font-weight:600">${escapeHtml(snapshot.summary)}</div>
              <div style="font-size:11px;color:var(--text-dim);line-height:1.45">${escapeHtml(snapshot.regimeSummary)}</div>
            </div>
            <div style="display:grid;gap:6px;justify-items:end">
              <div style="font-size:11px;padding:3px 6px;border:1px solid ${postureColor};color:${postureColor};text-transform:uppercase;letter-spacing:0.08em">${escapeHtml(snapshot.posture)}</div>
              <div style="font-size:11px;padding:3px 6px;border:1px solid ${stateColor};color:${stateColor};text-transform:uppercase;letter-spacing:0.08em">${escapeHtml(snapshot.tradeState)}</div>
            </div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;font-size:12px">
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">Max risk / trade</div>
            <div style="margin-top:4px;font-size:12px;font-weight:600">${escapeHtml(formatMoney(snapshot.maxRiskPerTradeRs))}</div>
          </div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">Max daily loss</div>
            <div style="margin-top:4px;font-size:12px;font-weight:600">${escapeHtml(formatMoney(snapshot.maxDailyLossRs))}</div>
          </div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">Gross exposure cap</div>
            <div style="margin-top:4px;font-size:12px;font-weight:600">${escapeHtml(formatMoney(snapshot.maxGrossExposureRs))}</div>
          </div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">Single position cap</div>
            <div style="margin-top:4px;font-size:12px;font-weight:600">${escapeHtml(formatMoney(snapshot.maxSinglePositionRs))}</div>
          </div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">Open risk estimate</div>
            <div style="margin-top:4px;font-size:12px;font-weight:600">${escapeHtml(formatMoney(snapshot.openRiskRs))}</div>
          </div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">Remaining daily buffer</div>
            <div style="margin-top:4px;font-size:12px;font-weight:600">${escapeHtml(formatMoney(snapshot.remainingDailyLossRs))}</div>
          </div>
        </div>

        <div style="display:grid;gap:8px;padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
          <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
            <div>
              <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:4px">Suggested size</div>
              <div style="font-size:12px;font-weight:600">${snapshot.suggestedSize ? escapeHtml(`${snapshot.suggestedSize.quantity} shares of ${snapshot.suggestedSize.symbol}`) : 'No fresh size yet'}</div>
            </div>
            <div style="font-size:11px;padding:3px 6px;border:1px solid ${stateColor};color:${stateColor};text-transform:uppercase;letter-spacing:0.08em">${escapeHtml(snapshot.suggestedSize ? snapshot.suggestedSize.bindingConstraint : 'wait')}</div>
          </div>
          ${snapshot.suggestedSize ? `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font-size:12px">
              <div><strong>Entry:</strong> ${escapeHtml(formatMoney2(snapshot.suggestedSize.entryPrice))}</div>
              <div><strong>Stop:</strong> ${escapeHtml(formatMoney2(snapshot.suggestedSize.stopPrice))}</div>
              <div><strong>Risk/share:</strong> ${escapeHtml(formatMoney2(snapshot.suggestedSize.stopDistanceRs))}</div>
              <div><strong>Risk:</strong> ${escapeHtml(formatMoney(snapshot.suggestedSize.riskRs))}</div>
              <div><strong>Notional:</strong> ${escapeHtml(formatMoney(snapshot.suggestedSize.notionalRs))}</div>
              <div><strong>Confidence:</strong> ${escapeHtml(`${snapshot.suggestedSize.confidence.toFixed(0)}%`)}</div>
            </div>
            <div style="font-size:12px;line-height:1.5;color:var(--text-dim)">${escapeHtml(snapshot.suggestedSize.rationale)}</div>
          ` : `
            <div style="font-size:12px;line-height:1.5;color:var(--text-dim)">
              No position qualifies yet. The screen is saying wait for a cleaner entry, a tighter stop, or more risk budget.
            </div>
          `}
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px">
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Guardrails</div>
            <div style="display:grid;gap:6px">
              ${snapshot.guardrails.map((item) => `
                <div style="display:grid;grid-template-columns:8px minmax(0,1fr);gap:8px;align-items:flex-start;font-size:12px;line-height:1.5">
                  <div style="width:8px;height:8px;border-radius:2px;background:rgba(141,240,178,0.85);margin-top:5px"></div>
                  <div>${escapeHtml(item)}</div>
                </div>
              `).join('')}
            </div>
          </div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">No-trade conditions</div>
            <div style="display:grid;gap:6px">
              ${snapshot.noTradeConditions.map((item) => `
                <div style="display:grid;grid-template-columns:8px minmax(0,1fr);gap:8px;align-items:flex-start;font-size:12px;line-height:1.5">
                  <div style="width:8px;height:8px;border-radius:2px;background:rgba(255,140,140,0.85);margin-top:5px"></div>
                  <div>${escapeHtml(item)}</div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <div style="font-size:11px;color:var(--text-dim);line-height:1.5">
          Advisory only. No broker integration, no auto-execution, and no signal should override the risk cap.
        </div>
      </div>
    `);
  }
}
