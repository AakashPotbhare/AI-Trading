import { Panel } from './Panel';
import {
  getRiskSettings,
  setRiskSettings,
  calculatePosition,
  formatRs,
  RISK_SETTINGS_EVENT,
  type RiskSettings,
} from '@/services/risk-calculator';

// ── simple TTS helper ──────────────────────────────────────────────────────
function speak(text: string): void {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-IN';
  u.rate = 0.88;
  window.speechSynthesis.speak(u);
}

// ── panel ──────────────────────────────────────────────────────────────────

export class RiskCalculatorPanel extends Panel {
  private onSettingsChange: (() => void) | null = null;

  constructor() {
    super({ id: 'risk-calculator', title: 'Risk Calculator' });

    this.onSettingsChange = () => this.render();
    window.addEventListener(RISK_SETTINGS_EVENT, this.onSettingsChange);

    this.content.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.matches('.rc-sl-input')) this.updateResult();
    });

    this.content.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.matches('[data-rc="save-settings"]')) this.saveSettings();
      if (target.matches('[data-rc="speak-result"]')) this.speakResult();
    });

    this.render();
  }

  private saveSettings(): void {
    const get = (id: string) => parseFloat((this.content.querySelector(`#${id}`) as HTMLInputElement | null)?.value ?? '');
    const capital   = get('rc-capital');
    const tradePct  = get('rc-trade-pct');
    const lossPct   = get('rc-loss-pct');
    const rr        = get('rc-rr');
    if (!isFinite(capital) || capital <= 0) return;
    setRiskSettings({
      totalCapital: capital,
      tradingCapitalPct: (isFinite(tradePct) ? tradePct : 50) / 100,
      dailyLossPct: (isFinite(lossPct) ? lossPct : 2) / 100,
      riskRewardRatio: isFinite(rr) ? rr : 3,
    });
  }

  private updateResult(): void {
    const slInput = this.content.querySelector<HTMLInputElement>('.rc-sl-input');
    const slPoints = parseFloat(slInput?.value ?? '');
    const settings = this.readFormSettings();
    const resultBox = this.content.querySelector<HTMLElement>('#rc-result');
    if (!resultBox) return;
    if (!isFinite(slPoints) || slPoints <= 0) {
      resultBox.innerHTML = `<div style="color:var(--text-dim);font-size:12px">SL kitne points ka hai? Upar enter karo.</div>`;
      return;
    }
    resultBox.innerHTML = this.resultHtml(settings, slPoints);
  }

  private readFormSettings(): RiskSettings {
    const get = (id: string, fallback: number) => {
      const v = parseFloat((this.content.querySelector(`#${id}`) as HTMLInputElement | null)?.value ?? '');
      return isFinite(v) && v > 0 ? v : fallback;
    };
    const s = getRiskSettings();
    return {
      totalCapital: get('rc-capital', s.totalCapital),
      tradingCapitalPct: get('rc-trade-pct', s.tradingCapitalPct * 100) / 100,
      dailyLossPct: get('rc-loss-pct', s.dailyLossPct * 100) / 100,
      riskRewardRatio: get('rc-rr', s.riskRewardRatio),
    };
  }

  private speakResult(): void {
    const slInput = this.content.querySelector<HTMLInputElement>('.rc-sl-input');
    const slPoints = parseFloat(slInput?.value ?? '');
    if (!isFinite(slPoints) || slPoints <= 0) {
      speak('Please enter your stop loss points first.');
      return;
    }
    const s = this.readFormSettings();
    const r = calculatePosition(s, slPoints);
    speak(
      `Your trading capital is ${formatRs(r.tradingCapital)}. ` +
      `Daily maximum loss allowed is ${formatRs(r.dailyMaxLoss)}. ` +
      `With a stop loss of ${slPoints} points, your quantity should be ${r.quantity}. ` +
      `Your target should be ${r.targetPoints} points, which gives a profit of ${formatRs(r.maxProfitRs)}. ` +
      `Monthly expected return is ${r.monthlyProjection.returnPct.toFixed(1)} percent.`
    );
  }

  private resultHtml(settings: RiskSettings, slPoints: number): string {
    const r = calculatePosition(settings, slPoints);
    const { monthlyProjection: mp } = r;
    const netColor = mp.netProfit >= 0 ? '#00c48c' : '#ff4757';

    return `
      <div style="display:grid;gap:8px">
        <!-- Step by step -->
        <div style="font-size:12px;font-weight:600;color:#f4d06f;margin-bottom:2px">📐 Iska Matlab — Aaj Ka Trade</div>

        <div style="display:grid;gap:5px">
          ${step('1', 'Aapka trading capital', formatRs(r.tradingCapital), 'Total ka 50% — baaki backup hai')}
          ${step('2', 'Aaj ka max loss limit', formatRs(r.dailyMaxLoss), 'Isse zyada loss hua toh trading band karo')}
          ${step('3', 'Kitni quantity lo?', `${r.quantity} shares/lots`, `${formatRs(r.dailyMaxLoss)} ÷ ${slPoints} points SL = ${r.quantity}`)}
          ${step('4', 'Stop Loss level', `${r.slPoints} points neeche`, 'Yahan price aaye toh turant exit karo')}
          ${step('5', 'Target level', `${r.targetPoints} points upar`, `1:3 ratio — risk ${r.slPoints} points, profit ${r.targetPoints} points`)}
        </div>

        <!-- P&L boxes -->
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px">
          <div style="padding:10px;border-radius:8px;background:rgba(255,71,87,0.1);border:1px solid rgba(255,71,87,0.3);text-align:center">
            <div style="font-size:10px;color:#ff4757;text-transform:uppercase;letter-spacing:.06em;margin-bottom:2px">Agar SL laga toh</div>
            <div style="font-size:16px;font-weight:700;color:#ff4757">-${formatRs(r.maxLossRs)}</div>
            <div style="font-size:10px;color:var(--text-dim)">${r.quantity} × ${r.slPoints} pts</div>
          </div>
          <div style="padding:10px;border-radius:8px;background:rgba(0,196,140,0.1);border:1px solid rgba(0,196,140,0.3);text-align:center">
            <div style="font-size:10px;color:#00c48c;text-transform:uppercase;letter-spacing:.06em;margin-bottom:2px">Agar target laga toh</div>
            <div style="font-size:16px;font-weight:700;color:#00c48c">+${formatRs(r.maxProfitRs)}</div>
            <div style="font-size:10px;color:var(--text-dim)">${r.quantity} × ${r.targetPoints} pts</div>
          </div>
        </div>

        <!-- Monthly projection -->
        <details style="border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
          <summary style="list-style:none;padding:10px 12px;cursor:pointer;font-size:12px;font-weight:600;display:flex;justify-content:space-between;align-items:center">
            <span>📅 Mahine ka projection (50% win rate)</span>
            <span style="color:${netColor};font-weight:700">${mp.netProfit >= 0 ? '+' : ''}${formatRs(mp.netProfit)} (${mp.returnPct.toFixed(1)}%)</span>
          </summary>
          <div style="padding:0 12px 12px;display:grid;gap:6px;font-size:12px">
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;text-align:center;margin-top:4px">
              <div style="padding:8px;border-radius:6px;background:rgba(255,71,87,0.08)">
                <div style="color:var(--text-dim);font-size:10px">${mp.lossDays} loss din</div>
                <div style="color:#ff4757;font-weight:600">-${formatRs(mp.grossLoss)}</div>
              </div>
              <div style="padding:8px;border-radius:6px;background:rgba(0,196,140,0.08)">
                <div style="color:var(--text-dim);font-size:10px">${mp.winDays} profit din</div>
                <div style="color:#00c48c;font-weight:600">+${formatRs(mp.grossProfit)}</div>
              </div>
              <div style="padding:8px;border-radius:6px;background:rgba(255,255,255,0.04)">
                <div style="color:var(--text-dim);font-size:10px">Net return</div>
                <div style="color:${netColor};font-weight:700">${mp.returnPct.toFixed(1)}%</div>
              </div>
            </div>
            <div style="font-size:11px;color:var(--text-dim);line-height:1.5;padding:8px;border-radius:6px;background:rgba(255,255,255,0.02)">
              💡 <strong style="color:var(--text)">Yaad rakho:</strong> 30 mein 15 din loss aur 15 din profit — phir bhi ${mp.returnPct.toFixed(0)}% return milta hai kyunki 1:3 ratio follow kiya.
            </div>
          </div>
        </details>

        <button data-rc="speak-result"
          style="width:100%;padding:8px;border-radius:8px;border:1px solid rgba(255,200,100,0.4);background:rgba(255,200,100,0.06);color:#f4d06f;font-size:12px;cursor:pointer;font-family:inherit">
          🔊 Yeh mujhe bolke sunao
        </button>
      </div>
    `;
  }

  private render(): void {
    const s = getRiskSettings();
    this.setContent(`
      <div style="display:grid;gap:12px;padding:2px">

        <!-- Golden rule banner -->
        <div style="padding:10px 12px;border-radius:10px;background:rgba(244,208,111,0.08);border:1px solid rgba(244,208,111,0.25)">
          <div style="font-size:12px;font-weight:700;color:#f4d06f;margin-bottom:4px">📌 Aapka Risk Management Formula</div>
          <div style="font-size:11px;color:var(--text-dim);line-height:1.7">
            Total capital → 50% trading + 50% backup &nbsp;·&nbsp;
            Daily loss limit = 2% of trading capital &nbsp;·&nbsp;
            Quantity = Daily limit ÷ SL points &nbsp;·&nbsp;
            Target = SL × 3 (1:3 ratio)
          </div>
        </div>

        <!-- Settings -->
        <details style="border-radius:10px;border:1px solid var(--border);background:rgba(255,255,255,0.02)">
          <summary style="list-style:none;padding:10px 12px;cursor:pointer;font-size:12px;font-weight:600;display:flex;justify-content:space-between">
            <span>⚙️ Apna Capital Set Karo</span>
            <span style="color:var(--text-dim);font-weight:400">${formatRs(s.totalCapital)} total</span>
          </summary>
          <div style="padding:0 12px 12px;display:grid;gap:8px">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              ${field('rc-capital', 'Total Capital (₹)', s.totalCapital, 'e.g. 100000')}
              ${field('rc-trade-pct', 'Trading % (default 50)', s.tradingCapitalPct * 100, 'e.g. 50')}
              ${field('rc-loss-pct', 'Daily Loss % (default 2)', s.dailyLossPct * 100, 'e.g. 2')}
              ${field('rc-rr', 'Risk:Reward Ratio (default 3)', s.riskRewardRatio, 'e.g. 3 means 1:3')}
            </div>
            <button data-rc="save-settings"
              style="padding:7px 14px;border-radius:7px;border:1px solid var(--border);background:rgba(255,255,255,0.06);color:var(--text);font-size:12px;cursor:pointer;font-family:inherit">
              Save Settings
            </button>
          </div>
        </details>

        <!-- Live calculator -->
        <div style="padding:12px;border-radius:10px;border:1px solid rgba(0,196,140,0.3);background:rgba(0,196,140,0.04)">
          <div style="font-size:12px;font-weight:600;margin-bottom:8px">🧮 Aaj Ka Trade Calculate Karo</div>
          <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px">
            <div style="font-size:12px;color:var(--text-dim);white-space:nowrap">Mera SL hai</div>
            <input class="rc-sl-input" type="number" placeholder="e.g. 10" min="0" step="0.5"
              style="flex:1;background:rgba(255,255,255,0.06);border:1px solid rgba(0,196,140,0.4);color:var(--text);border-radius:7px;padding:7px 10px;font-size:14px;font-weight:600;outline:none;font-family:inherit;text-align:center"/>
            <div style="font-size:12px;color:var(--text-dim);white-space:nowrap">points</div>
          </div>
          <div id="rc-result">
            <div style="font-size:12px;color:var(--text-dim)">Upar SL points enter karo — main turant bataunga kitni quantity lo aur target kya rakho.</div>
          </div>
        </div>

      </div>
    `);
  }

  public destroy(): void {
    if (this.onSettingsChange) {
      window.removeEventListener(RISK_SETTINGS_EVENT, this.onSettingsChange);
    }
    super.destroy();
  }
}

// ── tiny helpers ───────────────────────────────────────────────────────────

function field(id: string, label: string, value: number, placeholder: string): string {
  return `
    <div>
      <div style="font-size:10px;color:var(--text-dim);margin-bottom:4px">${label}</div>
      <input id="${id}" type="number" value="${value}" placeholder="${placeholder}" min="0"
        style="width:100%;background:rgba(255,255,255,0.05);border:1px solid var(--border);color:var(--text);border-radius:6px;padding:5px 8px;font-size:12px;outline:none;font-family:inherit;box-sizing:border-box"/>
    </div>
  `;
}

function step(num: string, label: string, value: string, note: string): string {
  return `
    <div style="display:grid;grid-template-columns:20px 1fr auto;gap:6px;align-items:start;padding:7px 10px;border-radius:7px;background:rgba(255,255,255,0.025)">
      <div style="font-size:11px;font-weight:700;color:#f4d06f;margin-top:1px">${num}.</div>
      <div>
        <div style="font-size:12px;font-weight:500">${label}</div>
        <div style="font-size:10px;color:var(--text-dim);margin-top:1px">${note}</div>
      </div>
      <div style="font-size:13px;font-weight:700;color:var(--text);white-space:nowrap;text-align:right">${value}</div>
    </div>
  `;
}
