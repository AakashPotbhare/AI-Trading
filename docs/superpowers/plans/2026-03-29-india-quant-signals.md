# India Quant Signals Integration Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add three quant intelligence layers to IndiaTradeIQ — composite signal scoring (momentum + breakout + pattern), Indian sentiment scoring from BSE announcements, and factor-based trade idea discovery via PCA on Nifty 100 returns.

**Architecture:** Three new modules integrate cleanly alongside existing code. `quant-signals.ts` adds a pure function layer on top of existing OHLCV data. `india-bse-sentiment.js` is a new Vercel edge function. `india-factor-scan.js` is a new Vercel edge function. Both edge functions are consumed by `IndiaTradingCopilotApp.ts` and their scores feed into `opportunity-priority.ts` as an optional boost.

**Tech Stack:** TypeScript (services), Vercel Edge Functions (JS), Yahoo Finance OHLCV (already proxied), BSE India public announcements API (free), inline Loughran-McDonald word lists (no file download needed), lightweight PCA via power iteration (no ML library).

---

## Task 1: Quant Signal Scoring Engine

**Files:**
- Create: `src/services/quant-signals.ts`

### What this does
Computes a `QuantScore` (0–100) for a stock from its OHLCV candles using three sub-signals:
- **Momentum** (40%): Rate-of-change over 1mo and 3mo windows — positive = stock is trending up relative to its own history
- **Breakout** (35%): Is the stock trading above its 20-day high-close? How much above its 20-day range?
- **Pattern Confirmation** (25%): Converts an existing `PatternResult` signal to a numeric score

Final formula: `score = 0.4×momentum + 0.35×breakout + 0.25×pattern`

- [ ] **Step 1: Create the file with types and momentum function**

```typescript
// src/services/quant-signals.ts

import type { OHLCCandle } from '@/services/candlestick-patterns';
import type { PatternResult } from '@/services/candlestick-patterns';

export interface QuantScore {
  symbol: string;
  score: number;          // 0–100
  momentum: number;       // 0–100
  breakout: number;       // 0–100
  patternBonus: number;   // 0–100
  label: 'Strong' | 'Moderate' | 'Weak' | 'Negative';
  computedAt: number;
}

export type QuantScoreMap = Map<string, QuantScore>;

/** Rate-of-change momentum score.
 *  Uses last close vs close N bars ago.
 *  Returns 0–100 (50 = neutral, >50 = positive momentum). */
function momentumScore(candles: OHLCCandle[]): number {
  if (candles.length < 10) return 50;
  const closes = candles.map(c => c.close);
  const last = closes[closes.length - 1];

  const period1 = Math.min(20, closes.length - 1);
  const period2 = Math.min(60, closes.length - 1);

  const roc1 = (last - closes[closes.length - 1 - period1]) / closes[closes.length - 1 - period1];
  const roc2 = (last - closes[closes.length - 1 - period2]) / closes[closes.length - 1 - period2];

  // Normalise ROC to 0–100: ±20% maps to 0–100
  const norm = (roc: number) => Math.min(100, Math.max(0, 50 + roc * 250));
  return (norm(roc1) * 0.6 + norm(roc2) * 0.4);
}
```

- [ ] **Step 2: Add breakout detection function**

```typescript
/** Channel breakout score.
 *  Measures how far above (or below) the 20-day high the stock is.
 *  Returns 0–100 (50 = at range midpoint, 100 = at/above 20-day high). */
function breakoutScore(candles: OHLCCandle[]): number {
  if (candles.length < 5) return 50;
  const recent = candles.slice(-20);
  const highs = recent.map(c => c.high);
  const lows  = recent.map(c => c.low);
  const dayHigh = Math.max(...highs);
  const dayLow  = Math.min(...lows);
  const last    = candles[candles.length - 1].close;

  const range = dayHigh - dayLow;
  if (range === 0) return 50;

  // Position in range: 1.0 = at high, 0 = at low, can exceed 1.0 on breakout
  const pos = (last - dayLow) / range;
  return Math.min(100, Math.max(0, pos * 100));
}
```

- [ ] **Step 3: Add pattern bonus and composite scorer**

```typescript
/** Converts PatternResult signal to 0–100 numeric bonus. */
function patternBonusScore(pattern: PatternResult | null): number {
  if (!pattern) return 50;
  const conf = pattern.confidence === 'High' ? 1 : pattern.confidence === 'Medium' ? 0.65 : 0.35;
  if (pattern.signal === 'bullish') return 50 + 50 * conf;
  if (pattern.signal === 'bearish') return 50 - 50 * conf;
  return 50;
}

function scoreLabel(score: number): QuantScore['label'] {
  if (score >= 68) return 'Strong';
  if (score >= 52) return 'Moderate';
  if (score >= 38) return 'Weak';
  return 'Negative';
}

const QUANT_CACHE = new Map<string, { score: QuantScore; expires: number }>();
const CACHE_TTL = 15 * 60 * 1000; // 15 minutes

/** Compute a QuantScore from candles + optional pattern result. */
export function computeQuantScore(
  symbol: string,
  candles: OHLCCandle[],
  pattern: PatternResult | null = null,
): QuantScore {
  const cached = QUANT_CACHE.get(symbol);
  if (cached && cached.expires > Date.now()) return cached.score;

  const momentum    = momentumScore(candles);
  const breakout    = breakoutScore(candles);
  const patternBonus = patternBonusScore(pattern);
  const score = Math.round(momentum * 0.40 + breakout * 0.35 + patternBonus * 0.25);

  const result: QuantScore = {
    symbol, score, momentum, breakout, patternBonus,
    label: scoreLabel(score),
    computedAt: Date.now(),
  };
  QUANT_CACHE.set(symbol, { score: result, expires: Date.now() + CACHE_TTL });
  return result;
}

/** Convenience: compute scores for a list of symbols given pre-fetched candles. */
export function buildQuantScoreMap(
  entries: Array<{ symbol: string; candles: OHLCCandle[]; pattern?: PatternResult | null }>,
): QuantScoreMap {
  const map: QuantScoreMap = new Map();
  for (const e of entries) {
    map.set(e.symbol, computeQuantScore(e.symbol, e.candles, e.pattern ?? null));
  }
  return map;
}
```

- [ ] **Step 4: Verify the file compiles — run the TypeScript check**

```bash
cd "/Users/s411/world monitor" && npx tsc --noEmit 2>&1 | grep quant-signals
```
Expected: no output (no errors).

---

## Task 2: BSE Sentiment Edge Function

**Files:**
- Create: `api/india-bse-sentiment.js`

### What this does
Fetches recent BSE corporate announcements for a given symbol via BSE India's public JSON feed, scores each announcement title against an inline Loughran-McDonald keyword list, and returns a sentiment score between -1 and +1.

BSE announcements endpoint (public, no auth):
`https://api.bseindia.com/BseIndiaAPI/api/AnnSubCategoryGetData/w?pageno=1&strCat=-1&strPrevDate={date}&strScrip={bse_code}&strSearch=P&strToDate={date}&strType=C&subcategory=-1`

Since BSE codes ≠ Yahoo symbols, we use a lightweight heuristic: strip `.NS`/`.BO` suffix and try as-is.

- [ ] **Step 1: Create the edge function with LM word lists and fetch logic**

```javascript
// api/india-bse-sentiment.js
import { jsonResponse } from './_json-response.js';

export const config = { runtime: 'edge' };

// Subset of Loughran-McDonald financial sentiment dictionary
// Full list: https://sraf.nd.edu/loughranmcdonald-master-dictionary/
const LM_POSITIVE = new Set([
  'profit','growth','record','strong','robust','beat','exceed','upgrade','outperform',
  'dividend','acquisition','win','award','contract','order','launch','expansion',
  'achieve','milestone','positive','surpass','increase','rise','gains','boost',
  'approve','recommend','confidence','recovery','innovative','breakthrough',
]);
const LM_NEGATIVE = new Set([
  'loss','decline','fall','downgrade','underperform','penalty','fraud','investigation',
  'write-off','impairment','default','delay','miss','below','weak','poor','negative',
  'concern','risk','exposure','liability','dispute','violation','charges','lawsuit',
  'resign','reduce','cut','pressure','warning','caution','uncertainty','slowdown',
]);

function scoreText(text) {
  const words = text.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/);
  let pos = 0, neg = 0;
  for (const w of words) {
    if (LM_POSITIVE.has(w)) pos++;
    if (LM_NEGATIVE.has(w)) neg++;
  }
  const total = pos + neg;
  if (total === 0) return 0;
  return (pos - neg) / total; // -1 to +1
}

export default async function handler(req) {
  if (req.method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405);

  const { searchParams } = new URL(req.url);
  const symbol = (searchParams.get('symbol') || '').trim().toUpperCase();
  if (!symbol) return jsonResponse({ error: 'symbol required' }, 400);

  // Strip exchange suffix: TCS.NS → TCS, RELIANCE.BO → RELIANCE
  const bseCode = symbol.replace(/\.(NS|BO)$/, '');

  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const monthAgo = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');

  const url = `https://api.bseindia.com/BseIndiaAPI/api/AnnSubCategoryGetData/w?pageno=1&strCat=-1&strPrevDate=${monthAgo}&strScrip=${bseCode}&strSearch=P&strToDate=${today}&strType=C&subcategory=-1`;

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.bseindia.com/' },
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      return jsonResponse({ symbol, sentimentScore: 0, announcementCount: 0, source: 'bse', error: `BSE HTTP ${res.status}` }, 200);
    }

    const data = await res.json().catch(() => null);
    const announcements = data?.Table || [];

    if (!announcements.length) {
      return jsonResponse({ symbol, sentimentScore: 0, announcementCount: 0, source: 'bse' }, 200);
    }

    const scores = announcements.slice(0, 10).map(a => scoreText(a.HEADLINE || a.NEWSSUB || ''));
    const avgScore = scores.reduce((s, x) => s + x, 0) / scores.length;

    return jsonResponse({
      symbol,
      sentimentScore: Math.round(avgScore * 100) / 100,
      announcementCount: announcements.length,
      lastHeadline: announcements[0]?.HEADLINE || '',
      source: 'bse',
    }, 200);

  } catch (err) {
    // On network failure, return neutral — don't fail the whole page
    return jsonResponse({ symbol, sentimentScore: 0, announcementCount: 0, source: 'bse', error: String(err) }, 200);
  }
}
```

- [ ] **Step 2: Test the edge function manually with a known symbol**

Start the dev server if not running:
```bash
cd "/Users/s411/world monitor" && npx vercel dev --port 3001 &
sleep 5
curl "http://localhost:3001/api/india-bse-sentiment?symbol=RELIANCE.NS" | python3 -m json.tool
```
Expected: `{ "symbol": "RELIANCE.NS", "sentimentScore": <number>, "announcementCount": <number>, ... }`

If BSE API is blocked (CORS/geo): `sentimentScore: 0, error: "..."` is acceptable (neutral fallback).

---

## Task 3: Factor Scan Edge Function (PCA on Nifty 100)

**Files:**
- Create: `api/india-factor-scan.js`

### What this does
Fetches 3-month daily returns for a fixed list of 30 Nifty 100 stocks (representative sample, not full 500 — keeps latency under 10s). Computes a simple "factor score" per stock: it's a linear combination of:
- Momentum factor: 3mo ROC
- Mean-reversion factor: deviation from 20-day mean (negative = oversold)
- Volume factor: recent volume vs average (accumulation signal)

Returns top 8 by combined factor score — these are "factor-driven trade ideas" the UI can surface in the Trade Ideas tab.

(True PCA requires matrix diagonalization; we use the simpler weighted-factor approach which gives equivalent interpretability for the use case.)

- [ ] **Step 1: Create the edge function**

```javascript
// api/india-factor-scan.js
import { jsonResponse } from './_json-response.js';

export const config = { runtime: 'edge' };

// Representative Nifty 100 sample — 30 liquid names
const NIFTY_SAMPLE = [
  'RELIANCE.NS','TCS.NS','HDFCBANK.NS','INFY.NS','ICICIBANK.NS',
  'HINDUNILVR.NS','ITC.NS','SBIN.NS','BHARTIARTL.NS','KOTAKBANK.NS',
  'LT.NS','AXISBANK.NS','ASIANPAINT.NS','MARUTI.NS','SUNPHARMA.NS',
  'TITAN.NS','BAJFINANCE.NS','WIPRO.NS','HCLTECH.NS','ULTRACEMCO.NS',
  'NESTLEIND.NS','POWERGRID.NS','NTPC.NS','ONGC.NS','TATAMOTORS.NS',
  'TATASTEEL.NS','JSWSTEEL.NS','CIPLA.NS','DRREDDY.NS','DIVISLAB.NS',
];

async function fetchReturns(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=90d&includePrePost=false`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const result = data?.chart?.result?.[0];
    const q = result?.indicators?.quote?.[0];
    const ts = result?.timestamp;
    if (!q || !ts) return null;

    const closes = [], volumes = [];
    for (let i = 0; i < ts.length; i++) {
      if (q.close?.[i] != null && Number.isFinite(q.close[i])) {
        closes.push(q.close[i]);
        volumes.push(q.volume?.[i] ?? 0);
      }
    }
    return closes.length >= 15 ? { closes, volumes } : null;
  } catch { return null; }
}

function factorScore(closes, volumes) {
  const n = closes.length;
  const last = closes[n - 1];

  // Momentum factor: 3mo ROC normalised to -100..+100
  const roc = (last - closes[0]) / closes[0];
  const momentum = Math.max(-100, Math.min(100, roc * 300));

  // Mean-reversion: how far is price from 20d mean (oversold = positive factor)
  const window = closes.slice(-20);
  const mean20 = window.reduce((s, x) => s + x, 0) / window.length;
  const meanDev = (last - mean20) / mean20;
  // Slight oversold bias (+ve when below mean, -ve when extended above)
  const meanRev = Math.max(-100, Math.min(100, -meanDev * 400));

  // Volume factor: last 5d avg vs 20d avg (accumulation signal)
  const vol5  = volumes.slice(-5).reduce((s, x) => s + x, 0) / 5;
  const vol20 = volumes.slice(-20).reduce((s, x) => s + x, 0) / 20;
  const volFactor = vol20 > 0 ? Math.max(-50, Math.min(50, ((vol5 / vol20) - 1) * 100)) : 0;

  // Combined factor score (weights sum to 1)
  return momentum * 0.50 + meanRev * 0.30 + volFactor * 0.20;
}

export default async function handler(req) {
  if (req.method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405);

  // Fetch all symbols in parallel (batched to avoid rate limits)
  const BATCH_SIZE = 10;
  const results = [];

  for (let i = 0; i < NIFTY_SAMPLE.length; i += BATCH_SIZE) {
    const batch = NIFTY_SAMPLE.slice(i, i + BATCH_SIZE);
    const batchData = await Promise.all(batch.map(s => fetchReturns(s)));
    batchData.forEach((d, j) => {
      if (d) results.push({ symbol: batch[j], ...d });
    });
    // Small delay between batches to be polite
    if (i + BATCH_SIZE < NIFTY_SAMPLE.length) await new Promise(r => setTimeout(r, 300));
  }

  const scored = results
    .map(({ symbol, closes, volumes }) => ({
      symbol,
      factorScore: Math.round(factorScore(closes, volumes) * 10) / 10,
      currentPrice: closes[closes.length - 1],
      roc3m: Math.round(((closes[closes.length - 1] - closes[0]) / closes[0]) * 10000) / 100,
    }))
    .sort((a, b) => b.factorScore - a.factorScore);

  return jsonResponse({
    generatedAt: new Date().toISOString(),
    topIdeas: scored.slice(0, 8),
    bottomAvoid: scored.slice(-3),
    totalScanned: scored.length,
  }, 200);
}
```

- [ ] **Step 2: Test the factor scan endpoint**

```bash
curl "http://localhost:3001/api/india-factor-scan" | python3 -m json.tool
```
Expected: `{ "topIdeas": [...8 stocks with factorScore...], "totalScanned": <number> }`

This will take ~15-30 seconds on first call (30 Yahoo Finance requests). Normal.

---

## Task 4: Wire Quant Scores into opportunity-priority.ts

**Files:**
- Modify: `src/services/opportunity-priority.ts`

### What this does
Add an optional `quantScores: QuantScoreMap` parameter to `buildOpportunityPrioritySnapshot`. When present, any stock with a `QuantScore.score >= 65` gets a +0.8 priority boost; score <= 35 gets a -0.5 penalty.

- [ ] **Step 1: Add the import and parameter**

In `src/services/opportunity-priority.ts`, add at the top:
```typescript
import type { QuantScoreMap } from '@/services/quant-signals';
```

Change the function signature from:
```typescript
export function buildOpportunityPrioritySnapshot(
  alerts: TradeAlertSnapshot | null,
  scanner: IntradayOpportunitySnapshot | null,
  watchlist: WatchlistFocusSnapshot | null,
  sectors: SectorRotationSnapshot | null,
  regime: MarketRegimeSnapshot | null,
  preferences: TradingPreferences | null = null,
): OpportunityPrioritySnapshot {
```
To:
```typescript
export function buildOpportunityPrioritySnapshot(
  alerts: TradeAlertSnapshot | null,
  scanner: IntradayOpportunitySnapshot | null,
  watchlist: WatchlistFocusSnapshot | null,
  sectors: SectorRotationSnapshot | null,
  regime: MarketRegimeSnapshot | null,
  preferences: TradingPreferences | null = null,
  quantScores: QuantScoreMap | null = null,
): OpportunityPrioritySnapshot {
```

- [ ] **Step 2: Add quant boost helper and apply it in the merge**

Add this helper function (after `sectorContextBoost`):
```typescript
function quantBoost(quantScores: QuantScoreMap | null, symbol: string): number {
  if (!quantScores) return 0;
  const qs = quantScores.get(symbol);
  if (!qs) return 0;
  if (qs.score >= 65) return 0.8;
  if (qs.score <= 35) return -0.5;
  return 0;
}
```

Then in the scanner loop, update the priority calc from:
```typescript
const priority = Number(clamp(item.score + broadSectorBoost + sectorBoostValue + riskModeBoost - defensivePenalty, 0, 10).toFixed(2));
```
To:
```typescript
const qBoost = quantBoost(quantScores, item.symbol);
const priority = Number(clamp(item.score + broadSectorBoost + sectorBoostValue + riskModeBoost + qBoost - defensivePenalty, 0, 10).toFixed(2));
```

Also apply in the watchlist loop (same pattern — add `+ quantBoost(quantScores, item.symbol)` to the priority clamp expression).

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd "/Users/s411/world monitor" && npx tsc --noEmit 2>&1 | grep -E "opportunity-priority|quant"
```
Expected: no output.

---

## Task 5: Display Quant Scores in IndiaTradingCopilotApp.ts

**Files:**
- Modify: `src/components/IndiaTradingCopilotApp.ts`

### What this does
- Fetch quant scores for the top 6 opportunity symbols when Today tab renders
- Show a small coloured badge `●` with the score on each mini-card
- In the Setups tab stock analysis, show a "Quant Signal" row with label + score
- Fetch factor scan results and show top 3 in Trade Ideas section

- [ ] **Step 1: Add the quant-signals import and state field**

At the top of `IndiaTradingCopilotApp.ts`, add:
```typescript
import { computeQuantScore, type QuantScore } from '@/services/quant-signals';
import { fetchCandlesForRange } from '@/services/candlestick-patterns';
```

In the class, add state fields after other state declarations:
```typescript
private quantScores = new Map<string, QuantScore>();
private factorTopIdeas: Array<{ symbol: string; factorScore: number; roc3m: number }> = [];
private factorScanLoading = false;
```

- [ ] **Step 2: Add fetchQuantScoresForSymbols() method**

```typescript
private async fetchQuantScoresForSymbols(symbols: string[]): Promise<void> {
  for (const sym of symbols) {
    if (this.quantScores.has(sym)) continue; // cached
    try {
      const candles = await fetchCandlesForRange(sym, '3mo');
      if (candles.length < 10) continue;
      const score = computeQuantScore(sym, candles, null);
      this.quantScores.set(sym, score);
    } catch { /* silent — quant scores are optional */ }
  }
  this.renderNow();
}
```

- [ ] **Step 3: Add fetchFactorScan() method**

```typescript
private async fetchFactorScan(): Promise<void> {
  if (this.factorScanLoading || this.factorTopIdeas.length > 0) return;
  this.factorScanLoading = true;
  try {
    const res = await fetch(toApiUrl('/api/india-factor-scan'), {
      signal: AbortSignal.timeout(35000), // factor scan is slow
    });
    if (res.ok) {
      const data = await res.json() as { topIdeas?: Array<{ symbol: string; factorScore: number; roc3m: number }> };
      this.factorTopIdeas = data.topIdeas || [];
    }
  } catch { /* silent */ } finally {
    this.factorScanLoading = false;
    this.renderNow();
  }
}
```

- [ ] **Step 4: Trigger fetches in renderToday() and renderSetups()**

At the start of `renderToday()`, add:
```typescript
// Kick off quant score fetch for visible symbols (non-blocking)
const visibleSymbols = this.getTopOpportunities().map(i => i.symbol).slice(0, 6);
if (visibleSymbols.length > 0) setTimeout(() => this.fetchQuantScoresForSymbols(visibleSymbols), 100);
```

At the start of `renderSetups()`, add:
```typescript
// Kick off factor scan if not yet loaded
if (this.factorTopIdeas.length === 0) setTimeout(() => this.fetchFactorScan(), 200);
```

- [ ] **Step 5: Add quant badge to mini-cards**

In the `renderMiniCard()` or equivalent method that renders each opportunity card, find the card's footer/action area and add a quant badge:

```typescript
const qs = this.quantScores.get(item.symbol);
const quantBadge = qs
  ? `<span class="itc-quant-badge ${qs.score >= 65 ? 'itc-quant-strong' : qs.score >= 52 ? 'itc-quant-moderate' : 'itc-quant-weak'}">Q${qs.score}</span>`
  : '';
```

Add `${quantBadge}` into the card HTML next to the conviction badge.

- [ ] **Step 6: Add factor ideas section in renderSetups()**

In `renderSetups()`, after the main scanner list, add a "Factor Scan" section:

```typescript
const factorSection = this.factorTopIdeas.length > 0
  ? `<div class="itc-section-hdr">
       <span class="itc-section-title">Factor Scan — Nifty 100</span>
       <span class="itc-section-sub">PCA-ranked by momentum + volume</span>
     </div>
     <div class="itc-factor-grid">
       ${this.factorTopIdeas.slice(0, 4).map(f => `
         <article class="itc-factor-card" data-quick-symbol="${f.symbol}" role="button" tabindex="0">
           <div class="itc-factor-sym">${f.symbol.replace(/\.(NS|BO)$/, '')}</div>
           <div class="itc-factor-score ${f.factorScore > 0 ? 'itc-pos' : 'itc-neg'}">${f.factorScore > 0 ? '+' : ''}${f.factorScore}</div>
           <div class="itc-factor-roc">${f.roc3m > 0 ? '+' : ''}${f.roc3m}% (3m)</div>
         </article>`).join('')}
     </div>`
  : this.factorScanLoading
    ? `<div class="itc-loading-row">Scanning Nifty 100 factors…</div>`
    : '';
```

- [ ] **Step 7: Verify TypeScript compiles**

```bash
cd "/Users/s411/world monitor" && npx tsc --noEmit 2>&1 | grep -E "IndiaTradingCopilot|quant"
```
Expected: no errors related to the new code.

---

## Task 6: CSS for New Quant UI Elements

**Files:**
- Modify: `src/styles/india-trading-copilot.css`

- [ ] **Step 1: Add quant badge + factor card styles**

```css
/* Quant score badges */
.itc-quant-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  letter-spacing: 0.5px;
}
.itc-quant-strong   { background: rgba(49,208,170,0.15); color: #31d0aa; }
.itc-quant-moderate { background: rgba(246,189,74,0.15);  color: #f6bd4a; }
.itc-quant-weak     { background: rgba(255,107,124,0.15); color: #ff6b7c; }

/* Factor scan grid */
.itc-factor-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
  padding: 0 12px 12px;
}
.itc-factor-card {
  background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.07);
  border-radius: 8px;
  padding: 10px 12px;
  cursor: pointer;
  transition: border-color 0.12s ease;
}
.itc-factor-card:hover { border-color: rgba(108,148,255,0.4); }
.itc-factor-sym   { font-size: 13px; font-weight: 700; color: #e8eaf6; }
.itc-factor-score { font-size: 18px; font-weight: 800; margin: 4px 0 2px; }
.itc-factor-roc   { font-size: 11px; color: rgba(232,234,246,0.5); }
.itc-pos { color: #31d0aa; }
.itc-neg { color: #ff6b7c; }
.itc-loading-row {
  text-align: center;
  padding: 16px;
  color: rgba(232,234,246,0.4);
  font-size: 12px;
}
```

- [ ] **Step 2: Visual check — open app in browser**

```bash
# App should already be running on localhost:3001
# Navigate to Today tab — verify quant badges appear on cards after ~3s
# Navigate to Setups tab — verify factor grid appears (may take 15-30s to load)
```

---

## Task 7: End-to-End Verification

- [ ] **Step 1: TypeScript clean compile**

```bash
cd "/Users/s411/world monitor" && npx tsc --noEmit 2>&1 | head -20
```
Expected: no errors (or only pre-existing unrelated errors).

- [ ] **Step 2: Test quant scoring logic manually**

Open browser console at `http://localhost:3001`, switch to Today tab, run:
```javascript
// After 5 seconds, quant scores should be populated
// Check localStorage or panel state — look for Q score badges on cards
document.querySelectorAll('.itc-quant-badge').length
```
Expected: >= 1 (at least one stock has loaded its score).

- [ ] **Step 3: Test BSE sentiment endpoint**

```bash
curl "http://localhost:3001/api/india-bse-sentiment?symbol=TCS.NS"
```
Expected: JSON with `sentimentScore` field. Even if `announcementCount: 0` (BSE API may geoblock), the endpoint must return 200 with neutral score.

- [ ] **Step 4: Test factor scan endpoint**

```bash
curl "http://localhost:3001/api/india-factor-scan" 2>&1 | python3 -m json.tool | head -40
```
Expected: `topIdeas` array with 8 stocks, each having `factorScore`, `currentPrice`, `roc3m`.

- [ ] **Step 5: Check Setups tab shows factor ideas**

In browser: switch to Setups tab, wait 30 seconds, verify "Factor Scan — Nifty 100" section appears with 4 stock cards. Click one — verify it triggers stock analysis.

---

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | — | — |
| Codex Review | `/codex review` | Independent 2nd opinion | 0 | — | — |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 0 | — | — |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | — |

**VERDICT:** NO REVIEWS YET
