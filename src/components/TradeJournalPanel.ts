import { Panel } from './Panel';
import { escapeHtml } from '@/utils/sanitize';
import {
  TRADE_EMOTION_TAGS,
  TRADE_MISTAKE_TAGS,
  buildTradeJournalSnapshot,
  getTradeJournalEntries,
  parseTradeJournalInput,
  setTradeJournalEntries,
  type TradeJournalSnapshot,
} from '@/services/trade-journal';
import { quickCloseTrade } from '@/services/trade-journal-actions';

function outcomeTone(outcome: string): string {
  if (outcome === 'win') return '#8df0b2';
  if (outcome === 'loss') return '#ff8c8c';
  if (outcome === 'open') return '#f4d06f';
  return 'var(--text-dim)';
}

function formatSignedPercent(value: number | null, digits = 2): string {
  if (value == null) return 'N/A';
  return `${value >= 0 ? '+' : ''}${value.toFixed(digits)}%`;
}

function formatHitRate(value: number | null): string {
  if (value == null) return 'N/A';
  return `${value}%`;
}

function buildPerformanceSummary(item: {
  trades: number;
  hitRate: number | null;
  expectancy: number | null;
  avgWinner?: number | null;
  avgLoser?: number | null;
}): string {
  const parts = [`${item.trades} trade${item.trades === 1 ? '' : 's'}`];
  parts.push(`${formatHitRate(item.hitRate)} hit`);
  parts.push(`${formatSignedPercent(item.expectancy)} exp`);
  if (typeof item.avgWinner === 'number') parts.push(`avg win ${formatSignedPercent(item.avgWinner)}`);
  if (typeof item.avgLoser === 'number') parts.push(`avg loss ${formatSignedPercent(item.avgLoser)}`);
  return parts.join(' · ');
}

export class TradeJournalPanel extends Panel {
  private overlay: HTMLElement | null = null;
  private closeOverlay: HTMLElement | null = null;

  constructor() {
    super({ id: 'trade-journal', title: 'Trade Journal' });
    this.createSettingsButton();
    this.content.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest('[data-trade-outcome]') as HTMLElement | null;
      if (!button) return;
      const tradeId = button.getAttribute('data-trade-id') || '';
      const outcome = button.getAttribute('data-trade-outcome');
      if (!tradeId || (outcome !== 'win' && outcome !== 'loss' && outcome !== 'breakeven')) return;
      const symbol = button.getAttribute('data-trade-symbol') || '';
      this.openCloseTradeModal(tradeId, symbol, outcome);
    });
  }

  private createSettingsButton(): void {
    const button = document.createElement('button');
    button.className = 'live-news-settings-btn';
    button.title = 'Edit journal';
    button.textContent = 'Journal';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      this.openJournalModal();
    });
    this.header.appendChild(button);
  }

  private openJournalModal(): void {
    if (this.overlay) return;
    const current = getTradeJournalEntries();
    const text = current.map((item) => `${item.symbol}|${item.side}|${item.setup}|${item.outcome}|${item.sessionBucket || ''}|${item.regimeTag || ''}|${item.notes}`).join('\n');
    const snapshot = buildJournalPreviewContext();
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay active';
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) this.closeJournalModal();
    });

    const modal = document.createElement('div');
    modal.className = 'modal unified-settings-modal';
    modal.style.maxWidth = '760px';
    modal.innerHTML = `
      <div class="modal-header">
        <span class="modal-title">Trade journal</span>
        <button class="modal-close" aria-label="Close">×</button>
      </div>
      <div style="padding:14px 16px 16px 16px">
        <div style="color:var(--text-dim);font-size:12px;line-height:1.5;margin-bottom:10px">
          One trade per line:
          <br/>
          <code>SYMBOL|SIDE|SETUP|OUTCOME|SESSION|REGIME|NOTES</code>
          <br/>
          Example:
          <br/>
          <code>RELIANCE.NS|long|ORB breakout|win|opening-drive|trend-up|Held above VWAP and scaled out near target</code>
          <br/><br/>
          Current auto-tag context:
          <br/>
          <code>${snapshot}</code>
          <br/>
          If you leave session/regime empty, the app will auto-fill them from the current market context.
        </div>
        <textarea id="wmTradeJournalInput" style="width:100%;min-height:180px;resize:vertical;background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px;font-family:inherit;font-size:12px;outline:none" spellcheck="false"></textarea>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
          <button type="button" class="panels-reset-layout" id="wmTradeJournalCancelBtn">Cancel</button>
          <button type="button" class="panels-reset-layout" id="wmTradeJournalSaveBtn" style="border-color:var(--text-dim);color:var(--text)">Save</button>
        </div>
      </div>
    `;

    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    this.overlay = overlay;

    const input = modal.querySelector('#wmTradeJournalInput');
    if (input instanceof HTMLTextAreaElement) input.value = text;
    modal.querySelector('.modal-close')?.addEventListener('click', () => this.closeJournalModal());
    modal.querySelector('#wmTradeJournalCancelBtn')?.addEventListener('click', () => this.closeJournalModal());
    modal.querySelector('#wmTradeJournalSaveBtn')?.addEventListener('click', () => {
      const raw = input instanceof HTMLTextAreaElement ? input.value : '';
      setTradeJournalEntries(parseTradeJournalInput(raw, {
        sessionBucket: getTradeJournalContext().sessionBucket,
        regimeTag: getTradeJournalContext().regimeTag,
      }));
      this.closeJournalModal();
    });
  }

  private closeJournalModal(): void {
    this.overlay?.remove();
    this.overlay = null;
  }

  private openCloseTradeModal(
    tradeId: string,
    symbol: string,
    outcome: 'win' | 'loss' | 'breakeven',
  ): void {
    if (this.closeOverlay) return;
    const entry = getTradeJournalEntries().find((item) => item.id === tradeId) || null;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay active';
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) this.closeCloseTradeModal();
    });

    const modal = document.createElement('div');
    modal.className = 'modal unified-settings-modal';
    modal.style.maxWidth = '560px';
    modal.innerHTML = `
      <div class="modal-header">
        <span class="modal-title">Close trade</span>
        <button class="modal-close" aria-label="Close">×</button>
      </div>
      <div style="padding:14px 16px 16px 16px;display:grid;gap:12px">
        <div style="font-size:12px;line-height:1.5;color:var(--text-dim)">
          Closing <strong style="color:var(--text)">${escapeHtml(symbol || 'trade')}</strong> as <strong style="color:var(--text)">${escapeHtml(outcome)}</strong>.
          Add entry and exit pricing if you have it, and the journal will calculate P&amp;L automatically.
        </div>
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">
          <label style="display:grid;gap:6px;font-size:12px">
            <span style="color:var(--text-dim)">Entry price</span>
            <input id="wmTradeCloseEntryPrice" type="number" step="0.01" placeholder="e.g. 2540.50" value="${escapeHtml(entry?.entryPrice != null ? entry.entryPrice.toFixed(2) : '')}" style="width:100%;background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px;font-family:inherit;font-size:12px;outline:none" />
          </label>
          <label style="display:grid;gap:6px;font-size:12px">
            <span style="color:var(--text-dim)">Exit price</span>
            <input id="wmTradeCloseExitPrice" type="number" step="0.01" placeholder="e.g. 2601.20" style="width:100%;background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px;font-family:inherit;font-size:12px;outline:none" />
          </label>
        </div>
        <label style="display:grid;gap:6px;font-size:12px">
          <span style="color:var(--text-dim)">Manual P&amp;L % override</span>
          <input id="wmTradeClosePnl" type="number" step="0.01" placeholder="Optional. Leave blank to auto-calculate from prices." style="width:100%;background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px;font-family:inherit;font-size:12px;outline:none" />
        </label>
        <label style="display:grid;gap:6px;font-size:12px">
          <span style="color:var(--text-dim)">Exit notes</span>
          <textarea id="wmTradeCloseNotes" placeholder="What confirmed the exit, where it failed, what you would repeat..." style="width:100%;min-height:110px;resize:vertical;background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px;font-family:inherit;font-size:12px;outline:none" spellcheck="false"></textarea>
        </label>
        <label style="display:grid;gap:6px;font-size:12px">
          <span style="color:var(--text-dim)">Mistake tags</span>
          <select id="wmTradeCloseMistakes" multiple style="width:100%;min-height:108px;background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px;font-family:inherit;font-size:12px;outline:none">
            ${TRADE_MISTAKE_TAGS.map((tag) => `<option value="${escapeHtml(tag)}">${escapeHtml(tag.replace(/-/g, ' '))}</option>`).join('')}
          </select>
        </label>
        <label style="display:grid;gap:6px;font-size:12px">
          <span style="color:var(--text-dim)">Emotion tags</span>
          <select id="wmTradeCloseEmotions" multiple style="width:100%;min-height:96px;background:rgba(255,255,255,0.04);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:10px;font-family:inherit;font-size:12px;outline:none">
            ${TRADE_EMOTION_TAGS.map((tag) => `<option value="${escapeHtml(tag)}">${escapeHtml(tag.replace(/-/g, ' '))}</option>`).join('')}
          </select>
        </label>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="panels-reset-layout" id="wmTradeCloseCancelBtn">Cancel</button>
          <button type="button" class="panels-reset-layout" id="wmTradeCloseSaveBtn" style="border-color:var(--text-dim);color:var(--text)">Save</button>
        </div>
      </div>
    `;

    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    this.closeOverlay = overlay;

    const entryInput = modal.querySelector('#wmTradeCloseEntryPrice');
    const exitInput = modal.querySelector('#wmTradeCloseExitPrice');
    const pnlInput = modal.querySelector('#wmTradeClosePnl');
    const notesInput = modal.querySelector('#wmTradeCloseNotes');
    const mistakesInput = modal.querySelector('#wmTradeCloseMistakes');
    const emotionsInput = modal.querySelector('#wmTradeCloseEmotions');
    modal.querySelector('.modal-close')?.addEventListener('click', () => this.closeCloseTradeModal());
    modal.querySelector('#wmTradeCloseCancelBtn')?.addEventListener('click', () => this.closeCloseTradeModal());
    modal.querySelector('#wmTradeCloseSaveBtn')?.addEventListener('click', () => {
      const rawEntryPrice = entryInput instanceof HTMLInputElement ? entryInput.value.trim() : '';
      const rawExitPrice = exitInput instanceof HTMLInputElement ? exitInput.value.trim() : '';
      const rawPnl = pnlInput instanceof HTMLInputElement ? pnlInput.value.trim() : '';
      const entryPrice = rawEntryPrice && Number.isFinite(Number(rawEntryPrice)) ? Number(rawEntryPrice) : undefined;
      const exitPrice = rawExitPrice && Number.isFinite(Number(rawExitPrice)) ? Number(rawExitPrice) : undefined;
      const pnlPercent = rawPnl && Number.isFinite(Number(rawPnl)) ? Number(rawPnl) : undefined;
      const exitNotes = notesInput instanceof HTMLTextAreaElement ? notesInput.value.trim() : '';
      const mistakeTags = mistakesInput instanceof HTMLSelectElement
        ? Array.from(mistakesInput.selectedOptions).map((option) => option.value).filter((value): value is typeof TRADE_MISTAKE_TAGS[number] => TRADE_MISTAKE_TAGS.includes(value as typeof TRADE_MISTAKE_TAGS[number]))
        : [];
      const emotionTags = emotionsInput instanceof HTMLSelectElement
        ? Array.from(emotionsInput.selectedOptions).map((option) => option.value).filter((value): value is typeof TRADE_EMOTION_TAGS[number] => TRADE_EMOTION_TAGS.includes(value as typeof TRADE_EMOTION_TAGS[number]))
        : [];
      quickCloseTrade(tradeId, outcome, { entryPrice, exitPrice, pnlPercent, exitNotes, mistakeTags, emotionTags });
      this.closeCloseTradeModal();
    });
  }

  private closeCloseTradeModal(): void {
    this.closeOverlay?.remove();
    this.closeOverlay = null;
  }

  public renderSnapshot(snapshot: TradeJournalSnapshot): void {
    this.setDataBadge('live', `${snapshot.total} trades`);
    this.setContent(`
      <div style="display:grid;gap:10px">
        <div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.03);font-size:12px;line-height:1.5">
          ${escapeHtml(snapshot.summary)}
        </div>
        <div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02);display:grid;gap:8px">
          <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">Coaching View</div>
          <div style="font-size:13px;font-weight:600;line-height:1.5">${escapeHtml(snapshot.coachingView.headline)}</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px">
            <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
              <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Trust</div>
              <div style="display:grid;gap:6px;font-size:12px;line-height:1.45">
                ${snapshot.coachingView.trust.map((item) => `<div>${escapeHtml(item)}</div>`).join('')}
              </div>
            </div>
            <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
              <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Avoid</div>
              <div style="display:grid;gap:6px;font-size:12px;line-height:1.45">
                ${snapshot.coachingView.avoid.map((item) => `<div>${escapeHtml(item)}</div>`).join('')}
              </div>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            ${snapshot.coachingView.evidence.map((item) => `
              <span style="padding:4px 8px;border:1px solid var(--border);border-radius:999px;background:rgba(255,255,255,0.02);font-size:11px;color:var(--text-dim)">${escapeHtml(item)}</span>
            `).join('')}
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;font-size:12px">
          <div><strong>Current session:</strong> ${escapeHtml(snapshot.currentContext.sessionBucket)}</div>
          <div><strong>Current regime:</strong> ${escapeHtml(snapshot.currentContext.regimeTag)}</div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font-size:12px">
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)"><strong>Win rate</strong><br/>${escapeHtml(formatHitRate(snapshot.winRate))}</div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)"><strong>Expectancy</strong><br/>${escapeHtml(formatSignedPercent(snapshot.expectancy))}</div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)"><strong>Avg winner</strong><br/>${escapeHtml(formatSignedPercent(snapshot.avgWinner))}</div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)"><strong>Avg loser</strong><br/>${escapeHtml(formatSignedPercent(snapshot.avgLoser))}</div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)"><strong>Payoff ratio</strong><br/>${escapeHtml(snapshot.payoffRatio != null ? snapshot.payoffRatio.toFixed(2) : 'N/A')}</div>
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)"><strong>Open / closed</strong><br/>${escapeHtml(`${snapshot.openCount} / ${snapshot.closedCount}`)}</div>
        </div>
        ${snapshot.setupBreakdown.length > 0 ? `
          <div style="display:grid;gap:8px">
            <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">Setup Analytics</div>
            ${snapshot.setupBreakdown.map((item) => `
              <div style="display:grid;gap:4px;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02);font-size:12px">
                <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
                  <span style="font-weight:600">${escapeHtml(item.setup)}</span>
                  <span style="color:var(--text-dim)">${escapeHtml(buildPerformanceSummary(item))}</span>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;color:var(--text-dim);font-size:11px">
                  <span>Closed ${escapeHtml(String(item.closedTrades))}</span>
                  <span>Wins ${escapeHtml(String(item.wins))}</span>
                  <span>Losses ${escapeHtml(String(item.losses))}</span>
                  <span>Avg win ${escapeHtml(formatSignedPercent(item.avgWinner))}</span>
                  <span>Avg loss ${escapeHtml(formatSignedPercent(item.avgLoser))}</span>
                  <span>Payoff ${escapeHtml(item.payoffRatio != null ? item.payoffRatio.toFixed(2) : 'N/A')}</span>
                </div>
              </div>
            `).join('')}
          </div>
        ` : ''}
        ${snapshot.sideBreakdown.length > 0 ? `
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;font-size:12px">
            ${snapshot.sideBreakdown.map((item) => `
              <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
                <strong>${escapeHtml(item.side)}</strong> · ${escapeHtml(`${item.trades} trades / ${item.wins} wins`)}
              </div>
            `).join('')}
          </div>
        ` : ''}
        ${snapshot.timeBucketBreakdown.length > 0 ? `
          <div style="display:grid;gap:8px">
            <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">Time-of-Day Edge</div>
            ${snapshot.timeBucketBreakdown.map((item) => `
              <div style="display:grid;gap:4px;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02);font-size:12px">
                <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
                  <span style="font-weight:600">${escapeHtml(item.bucket)}</span>
                  <span style="color:var(--text-dim)">${escapeHtml(buildPerformanceSummary(item))}</span>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;color:var(--text-dim);font-size:11px">
                  <span>Closed ${escapeHtml(String(item.closedTrades))}</span>
                  <span>Wins ${escapeHtml(String(item.wins))}</span>
                  <span>Losses ${escapeHtml(String(item.losses))}</span>
                  <span>Avg P&amp;L ${escapeHtml(formatSignedPercent(item.avgPnl))}</span>
                </div>
              </div>
            `).join('')}
          </div>
        ` : ''}
        ${snapshot.regimeBreakdown.length > 0 ? `
          <div style="display:grid;gap:8px">
            <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">Regime Edge</div>
            ${snapshot.regimeBreakdown.map((item) => `
              <div style="display:grid;gap:4px;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02);font-size:12px">
                <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
                  <span style="font-weight:600">${escapeHtml(item.regime)}</span>
                  <span style="color:var(--text-dim)">${escapeHtml(buildPerformanceSummary(item))}</span>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;color:var(--text-dim);font-size:11px">
                  <span>Closed ${escapeHtml(String(item.closedTrades))}</span>
                  <span>Wins ${escapeHtml(String(item.wins))}</span>
                  <span>Losses ${escapeHtml(String(item.losses))}</span>
                  <span>Avg P&amp;L ${escapeHtml(formatSignedPercent(item.avgPnl))}</span>
                </div>
              </div>
            `).join('')}
          </div>
        ` : ''}
        ${snapshot.mistakeBreakdown.length > 0 ? `
          <div style="display:grid;gap:8px">
            <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">Execution Mistakes</div>
            ${snapshot.mistakeBreakdown.map((item) => `
              <div style="display:flex;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02);font-size:12px">
                <span>${escapeHtml(item.tag.replace(/-/g, ' '))}</span>
                <span style="color:var(--text-dim)">${escapeHtml(`${item.trades} tagged trade${item.trades === 1 ? '' : 's'}`)}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}
        ${snapshot.emotionBreakdown.length > 0 ? `
          <div style="display:grid;gap:8px">
            <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim)">Emotional Pattern</div>
            ${snapshot.emotionBreakdown.map((item) => `
              <div style="display:flex;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02);font-size:12px">
                <span>${escapeHtml(item.tag.replace(/-/g, ' '))}</span>
                <span style="color:var(--text-dim)">${escapeHtml(`${item.trades} tagged trade${item.trades === 1 ? '' : 's'}`)}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}
        ${snapshot.entries.map((entry) => `
          <div style="display:grid;gap:8px;padding:12px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,0.02)">
            <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
              <div>
                <div style="font-size:12px;font-weight:600">${escapeHtml(entry.symbol)} · ${escapeHtml(entry.side)}</div>
                <div style="font-size:11px;color:var(--text-dim)">${escapeHtml(entry.setup || 'No setup logged')}</div>
              </div>
              <div style="font-size:11px;padding:3px 6px;border:1px solid ${outcomeTone(entry.outcome)};color:${outcomeTone(entry.outcome)};text-transform:uppercase;letter-spacing:0.08em">${escapeHtml(entry.outcome)}</div>
            </div>
            <div style="font-size:11px;color:var(--text-dim)">${escapeHtml(`${entry.sessionBucket || 'time untagged'} · ${entry.regimeTag || 'regime untagged'}`)}</div>
            <div style="font-size:12px;line-height:1.5">${escapeHtml(entry.notes || 'No notes yet')}</div>
            ${typeof entry.entryPrice === 'number' || typeof entry.exitPrice === 'number' ? `
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font-size:11px;color:var(--text-dim)">
                <div><strong>Entry:</strong> ${escapeHtml(typeof entry.entryPrice === 'number' ? `Rs ${entry.entryPrice.toFixed(2)}` : 'N/A')}</div>
                <div><strong>Exit:</strong> ${escapeHtml(typeof entry.exitPrice === 'number' ? `Rs ${entry.exitPrice.toFixed(2)}` : 'N/A')}</div>
              </div>
            ` : ''}
            ${typeof entry.pnlPercent === 'number' || entry.exitNotes ? `
              <div style="display:grid;gap:4px;font-size:11px;color:var(--text-dim)">
                ${typeof entry.pnlPercent === 'number' ? `<div><strong>P&amp;L:</strong> ${escapeHtml(`${entry.pnlPercent >= 0 ? '+' : ''}${entry.pnlPercent}%`)}</div>` : ''}
                ${entry.exitNotes ? `<div><strong>Exit:</strong> ${escapeHtml(entry.exitNotes)}</div>` : ''}
              </div>
            ` : ''}
            ${entry.mistakeTags?.length || entry.emotionTags?.length ? `
              <div style="display:grid;gap:4px;font-size:11px;color:var(--text-dim)">
                ${entry.mistakeTags?.length ? `<div><strong>Mistakes:</strong> ${escapeHtml(entry.mistakeTags.join(', ').replace(/-/g, ' '))}</div>` : ''}
                ${entry.emotionTags?.length ? `<div><strong>Emotions:</strong> ${escapeHtml(entry.emotionTags.join(', ').replace(/-/g, ' '))}</div>` : ''}
              </div>
            ` : ''}
            ${entry.outcome === 'open' ? `
              <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">
                <button type="button" class="panels-reset-layout" data-trade-id="${escapeHtml(entry.id)}" data-trade-symbol="${escapeHtml(entry.symbol)}" data-trade-outcome="win">Mark Win</button>
                <button type="button" class="panels-reset-layout" data-trade-id="${escapeHtml(entry.id)}" data-trade-symbol="${escapeHtml(entry.symbol)}" data-trade-outcome="breakeven">Mark Breakeven</button>
                <button type="button" class="panels-reset-layout" data-trade-id="${escapeHtml(entry.id)}" data-trade-symbol="${escapeHtml(entry.symbol)}" data-trade-outcome="loss">Mark Loss</button>
              </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
    `);
  }
}

function getTradeJournalContext(): TradeJournalSnapshot['currentContext'] {
  const snapshot = buildTradeJournalSnapshot();
  return snapshot.currentContext;
}

function buildJournalPreviewContext(): string {
  const context = getTradeJournalContext();
  return `${context.sessionBucket}|${context.regimeTag}`;
}
