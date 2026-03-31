import { Panel } from './Panel';
import type { CandlePattern } from '@/services/candle-patterns';
import type { Candle } from '@/services/candle-patterns';
import type { MLSignal } from '@/services/ml-signal';
import type { ChartStructure } from '@/services/chart-structures';
import { escapeHtml } from '@/utils/sanitize';

// ---------------------------------------------------------------------------
// Sparkline helper
// ---------------------------------------------------------------------------

function renderSparklineSVG(candles: Candle[], width = 80, height = 30): string {
  if (candles.length < 2) return '';
  const prices = candles.map((c) => c.close);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min || 1;
  const step = width / (prices.length - 1);
  const points = prices
    .map((p, i) => `${(i * step).toFixed(1)},${(height - ((p - min) / range) * height).toFixed(1)}`)
    .join(' ');
  const color = prices[prices.length - 1]! >= prices[0]! ? '#00c48c' : '#ff4757';
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><polyline points="${points}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
}

// ---------------------------------------------------------------------------
// Rendering helpers
// ---------------------------------------------------------------------------

function directionColor(direction: MLSignal['direction']): string {
  if (direction === 'up') return '#00c48c';
  if (direction === 'down') return '#ff4757';
  return '#f4d06f';
}

function biasColor(bias: CandlePattern['bias']): string {
  if (bias === 'bullish') return '#00c48c';
  if (bias === 'bearish') return '#ff4757';
  return '#f4d06f';
}

function factorContributionColor(contribution: number): string {
  if (contribution > 0) return '#00c48c';
  if (contribution < 0) return '#ff4757';
  return '#888';
}

function factorBarWidth(contribution: number): number {
  // Map -1…+1 to 0…100%
  return Math.round(((contribution + 1) / 2) * 100);
}

function factorBarColor(contribution: number): string {
  if (contribution > 0.2) return '#00c48c';
  if (contribution < -0.2) return '#ff4757';
  return '#f4d06f';
}

function renderPricePoint(value: number | null): string {
  return typeof value === 'number' && Number.isFinite(value) ? `Rs ${value.toFixed(2)}` : 'N/A';
}

// ---------------------------------------------------------------------------
// Panel class
// ---------------------------------------------------------------------------

export class ChartAnalysisPanel extends Panel {
  private currentSymbol = '^NSEI';

  constructor() {
    super({ id: 'chart-analysis', title: 'Chart Analysis', defaultRowSpan: 2 });
    this.renderPlaceholder();
  }

  private renderPlaceholder(): void {
    this.setContent(`
      <div style="padding:16px;text-align:center;color:var(--text-dim);font-size:12px">
        <div style="margin-bottom:8px;font-size:24px">📊</div>
        Select a symbol to see chart analysis
      </div>
    `);
  }

  public renderAnalysis(params: {
    symbol: string;
    displayName: string;
    patterns: CandlePattern[];
    signal: MLSignal;
    structure: ChartStructure | null;
    candles: Candle[];
  }): void {
    const { symbol, displayName, patterns, signal, structure, candles } = params;
    this.currentSymbol = symbol;

    const sparkline = renderSparklineSVG(candles.slice(-20));
    const dirColor = directionColor(signal.direction);
    const probPct = Math.round(signal.probability * 100);

    // -------------------------------------------------------------------------
    // Section 1: Header with sparkline
    // -------------------------------------------------------------------------
    const headerSection = `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border)">
        <div>
          <div style="font-size:14px;font-weight:700">${escapeHtml(symbol)}</div>
          <div style="font-size:11px;color:var(--text-dim)">${escapeHtml(displayName)}</div>
        </div>
        <div>${sparkline}</div>
      </div>
    `;

    // -------------------------------------------------------------------------
    // Section 2: ML Prediction box
    // -------------------------------------------------------------------------
    const directionLabel = signal.direction === 'up' ? 'bullish' : signal.direction === 'down' ? 'bearish' : 'neutral';
    const mlSection = `
      <div style="margin:10px 0;padding:12px;border-radius:8px;background:rgba(255,255,255,0.04);border:1px solid var(--border)">
        <div style="font-size:10px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">ML Signal · ${escapeHtml(signal.modelVersion)}</div>
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
          <span style="font-size:20px;font-weight:800;color:${dirColor}">${probPct}%</span>
          <span style="font-size:12px;color:var(--text)">probability of ${escapeHtml(directionLabel)} move</span>
        </div>
        <div style="font-size:11px;color:var(--text-dim)">Predicted: ${escapeHtml(signal.predictedMove)} &nbsp;·&nbsp; Horizon: ${escapeHtml(signal.horizon)}</div>
        <div style="font-size:11px;color:var(--text-dim);margin-top:4px">Confidence: <span style="color:${dirColor}">${escapeHtml(signal.confidence)}</span></div>
      </div>
    `;

    // -------------------------------------------------------------------------
    // Section 3: Candle Patterns
    // -------------------------------------------------------------------------
    const patternRows = patterns.length === 0
      ? `<div style="font-size:11px;color:var(--text-dim);padding:6px 0">No patterns detected on the current bar.</div>`
      : patterns.map((p) => {
          const bc = biasColor(p.bias);
          return `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.04)">
              <div style="min-width:0;flex:1;margin-right:8px">
                <div style="font-size:12px;font-weight:600">${escapeHtml(p.label)}</div>
                <div style="font-size:11px;color:var(--text-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(p.description)}</div>
              </div>
              <div style="text-align:right;flex-shrink:0">
                <span style="display:inline-block;padding:2px 6px;border-radius:3px;font-size:10px;font-weight:700;background:${bc}22;color:${bc};text-transform:uppercase;letter-spacing:0.5px">${escapeHtml(p.bias)}</span>
                <div style="font-size:10px;color:var(--text-dim);margin-top:2px">${p.reliability}% reliable</div>
              </div>
            </div>
          `;
        }).join('');

    const patternsSection = `
      <div style="margin-top:10px">
        <div style="font-size:10px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Candle Patterns</div>
        ${patternRows}
      </div>
    `;

    // -------------------------------------------------------------------------
    // Section 4: Key Levels (from structure)
    // -------------------------------------------------------------------------
    let levelsSection = '';
    if (structure) {
      levelsSection = `
        <div style="margin-top:10px">
          <div style="font-size:10px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Key Levels</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:6px;font-size:11px">
            <div style="border:1px solid var(--border);padding:8px">
              <div style="color:var(--text-dim);text-transform:uppercase;letter-spacing:0.08em;font-size:10px">Support</div>
              <div style="margin-top:4px;color:#00c48c">${escapeHtml(renderPricePoint(structure.support))}</div>
            </div>
            <div style="border:1px solid var(--border);padding:8px">
              <div style="color:var(--text-dim);text-transform:uppercase;letter-spacing:0.08em;font-size:10px">Resistance</div>
              <div style="margin-top:4px;color:#ff4757">${escapeHtml(renderPricePoint(structure.resistance))}</div>
            </div>
            <div style="border:1px solid var(--border);padding:8px">
              <div style="color:var(--text-dim);text-transform:uppercase;letter-spacing:0.08em;font-size:10px">Stop Level</div>
              <div style="margin-top:4px">${escapeHtml(renderPricePoint(structure.stopLevel))}</div>
            </div>
            <div style="border:1px solid var(--border);padding:8px">
              <div style="color:var(--text-dim);text-transform:uppercase;letter-spacing:0.08em;font-size:10px">State</div>
              <div style="margin-top:4px">${escapeHtml(structure.breakoutState)}</div>
            </div>
          </div>
          ${(structure.sma10 !== null || structure.sma20 !== null) ? `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:6px;margin-top:6px;font-size:11px">
              ${structure.sma10 !== null ? `
                <div style="border:1px solid var(--border);padding:8px">
                  <div style="color:var(--text-dim);text-transform:uppercase;letter-spacing:0.08em;font-size:10px">SMA 10</div>
                  <div style="margin-top:4px">${escapeHtml(renderPricePoint(structure.sma10))}</div>
                </div>
              ` : ''}
              ${structure.sma20 !== null ? `
                <div style="border:1px solid var(--border);padding:8px">
                  <div style="color:var(--text-dim);text-transform:uppercase;letter-spacing:0.08em;font-size:10px">SMA 20</div>
                  <div style="margin-top:4px">${escapeHtml(renderPricePoint(structure.sma20))}</div>
                </div>
              ` : ''}
            </div>
          ` : ''}
        </div>
      `;
    }

    // -------------------------------------------------------------------------
    // Section 5: ML Factor breakdown
    // -------------------------------------------------------------------------
    const factorRows = signal.factors.map((f) => {
      const cColor = factorContributionColor(f.contribution);
      const barWidth = factorBarWidth(f.contribution);
      const barColor = factorBarColor(f.contribution);
      const contribLabel = f.contribution > 0
        ? `+${f.contribution.toFixed(2)}`
        : f.contribution.toFixed(2);
      return `
        <div style="margin:6px 0">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span style="font-size:11px;font-weight:600">${escapeHtml(f.name)}</span>
            <span style="font-size:11px;color:${cColor};font-family:monospace">${contribLabel} <span style="color:var(--text-dim);font-size:10px">(w:${f.weight.toFixed(2)})</span></span>
          </div>
          <div style="height:3px;background:rgba(255,255,255,0.06);border-radius:2px;margin-top:3px">
            <div style="height:100%;width:${barWidth}%;background:${barColor};border-radius:2px;transition:width 0.3s ease"></div>
          </div>
          <div style="font-size:10px;color:var(--text-dim);margin-top:2px;line-height:1.4">${escapeHtml(f.description)}</div>
        </div>
      `;
    }).join('');

    const factorsSection = `
      <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border)">
        <div style="font-size:10px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:var(--text-dim);margin-bottom:6px">Key Factors</div>
        ${factorRows}
      </div>
    `;

    // -------------------------------------------------------------------------
    // Compose full content
    // -------------------------------------------------------------------------
    const html = `
      <div style="padding:4px 0;display:flex;flex-direction:column;gap:0">
        ${headerSection}
        ${mlSection}
        ${patternsSection}
        ${levelsSection}
        ${factorsSection}
      </div>
    `;

    this.setDataBadge('live', escapeHtml(symbol));
    this.setContent(html);
  }

  public getCurrentSymbol(): string {
    return this.currentSymbol;
  }
}
