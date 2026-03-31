import { Panel } from './Panel';
import { escapeHtml } from '@/utils/sanitize';
import {
  getTradingPreferences,
  setTradingPreferences,
  type TradingPreferencesSnapshot,
} from '@/services/trading-preferences';

export class TradingPreferencesPanel extends Panel {
  private overlay: HTMLElement | null = null;

  constructor() {
    super({ id: 'trading-preferences', title: 'Decision Preferences' });
    this.createSettingsButton();
  }

  private createSettingsButton(): void {
    const button = document.createElement('button');
    button.className = 'live-news-settings-btn';
    button.title = 'Edit decision preferences';
    button.textContent = 'Edit';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      this.openPreferencesModal();
    });
    this.header.appendChild(button);
  }

  private openPreferencesModal(): void {
    if (this.overlay) return;
    const prefs = getTradingPreferences();
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay active';
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) this.closePreferencesModal();
    });

    const modal = document.createElement('div');
    modal.className = 'modal unified-settings-modal';
    modal.style.maxWidth = '720px';
    modal.innerHTML = `
      <div class="modal-header">
        <span class="modal-title">Decision preferences</span>
        <button class="modal-close" aria-label="Close">×</button>
      </div>
      <div style="padding:14px 16px 16px 16px;display:grid;gap:14px">
        <label style="display:grid;gap:6px;font-size:12px">
          <span>Risk mode</span>
          <select id="wmRiskMode" style="background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px">
            <option value="conservative">Conservative</option>
            <option value="balanced">Balanced</option>
            <option value="aggressive">Aggressive</option>
          </select>
        </label>
        <label style="display:grid;gap:6px;font-size:12px">
          <span>Alert sensitivity</span>
          <select id="wmAlertSensitivity" style="background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px">
            <option value="high-only">High only</option>
            <option value="balanced">Balanced</option>
            <option value="all">All</option>
          </select>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:12px"><input type="checkbox" id="wmEnableBreakoutAlerts"/> Breakout alerts</label>
        <label style="display:flex;align-items:center;gap:8px;font-size:12px"><input type="checkbox" id="wmEnableReclaimAlerts"/> Reclaim alerts</label>
        <label style="display:flex;align-items:center;gap:8px;font-size:12px"><input type="checkbox" id="wmEnableRiskOffAlerts"/> Risk-off alerts</label>
        <label style="display:flex;align-items:center;gap:8px;font-size:12px"><input type="checkbox" id="wmPreferWatchlistNames"/> Boost my watchlist in priority ranking</label>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="panels-reset-layout" id="wmPrefsCancelBtn">Cancel</button>
          <button type="button" class="panels-reset-layout" id="wmPrefsSaveBtn" style="border-color:var(--text-dim);color:var(--text)">Save</button>
        </div>
      </div>
    `;

    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    this.overlay = overlay;

    const riskMode = modal.querySelector('#wmRiskMode');
    const alertSensitivity = modal.querySelector('#wmAlertSensitivity');
    const breakout = modal.querySelector('#wmEnableBreakoutAlerts');
    const reclaim = modal.querySelector('#wmEnableReclaimAlerts');
    const riskOff = modal.querySelector('#wmEnableRiskOffAlerts');
    const watchlist = modal.querySelector('#wmPreferWatchlistNames');
    if (riskMode instanceof HTMLSelectElement) riskMode.value = prefs.riskMode;
    if (alertSensitivity instanceof HTMLSelectElement) alertSensitivity.value = prefs.alertSensitivity;
    if (breakout instanceof HTMLInputElement) breakout.checked = prefs.enableBreakoutAlerts;
    if (reclaim instanceof HTMLInputElement) reclaim.checked = prefs.enableReclaimAlerts;
    if (riskOff instanceof HTMLInputElement) riskOff.checked = prefs.enableRiskOffAlerts;
    if (watchlist instanceof HTMLInputElement) watchlist.checked = prefs.preferWatchlistNames;

    modal.querySelector('.modal-close')?.addEventListener('click', () => this.closePreferencesModal());
    modal.querySelector('#wmPrefsCancelBtn')?.addEventListener('click', () => this.closePreferencesModal());
    modal.querySelector('#wmPrefsSaveBtn')?.addEventListener('click', () => {
      setTradingPreferences({
        riskMode: riskMode instanceof HTMLSelectElement && riskMode.value === 'conservative' ? 'conservative' : riskMode instanceof HTMLSelectElement && riskMode.value === 'aggressive' ? 'aggressive' : 'balanced',
        alertSensitivity: alertSensitivity instanceof HTMLSelectElement && alertSensitivity.value === 'high-only' ? 'high-only' : alertSensitivity instanceof HTMLSelectElement && alertSensitivity.value === 'all' ? 'all' : 'balanced',
        enableBreakoutAlerts: breakout instanceof HTMLInputElement ? breakout.checked : true,
        enableReclaimAlerts: reclaim instanceof HTMLInputElement ? reclaim.checked : true,
        enableRiskOffAlerts: riskOff instanceof HTMLInputElement ? riskOff.checked : true,
        preferWatchlistNames: watchlist instanceof HTMLInputElement ? watchlist.checked : true,
      });
      this.closePreferencesModal();
    });
  }

  private closePreferencesModal(): void {
    this.overlay?.remove();
    this.overlay = null;
  }

  public renderSnapshot(snapshot: TradingPreferencesSnapshot): void {
    this.setDataBadge('live', snapshot.preferences.riskMode);
    this.setContent(`
      <div style="display:grid;gap:10px">
        <div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.03);font-size:12px;line-height:1.5">
          ${escapeHtml(snapshot.summary)}
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;font-size:12px">
          <div><strong>Risk:</strong> ${escapeHtml(snapshot.preferences.riskMode)}</div>
          <div><strong>Alerts:</strong> ${escapeHtml(snapshot.preferences.alertSensitivity)}</div>
          <div><strong>Breakouts:</strong> ${escapeHtml(snapshot.preferences.enableBreakoutAlerts ? 'On' : 'Off')}</div>
          <div><strong>Reclaims:</strong> ${escapeHtml(snapshot.preferences.enableReclaimAlerts ? 'On' : 'Off')}</div>
          <div><strong>Risk-off:</strong> ${escapeHtml(snapshot.preferences.enableRiskOffAlerts ? 'On' : 'Off')}</div>
          <div><strong>Watchlist boost:</strong> ${escapeHtml(snapshot.preferences.preferWatchlistNames ? 'On' : 'Off')}</div>
        </div>
      </div>
    `);
  }
}
