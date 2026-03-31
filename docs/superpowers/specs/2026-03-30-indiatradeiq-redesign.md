# IndiaTradeIQ — Full Frontend Redesign Spec
**Date:** 2026-03-30
**Status:** Approved (Backend Audit Complete)

---

## Problem Statement

The existing `IndiaTradingCopilotApp` extends `Panel` and lives inside `finance-app-shell → finance-app-main → finance-app-grid` wrapper divs with no CSS height constraints. After 5+ failed attempts to patch scroll, the root cause is unfixable within the Panel framework. The decision is to delete the entire old implementation and build a standalone Vite page from scratch.

**Secondary problem:** The old implementation surfaced only a fraction of the 25+ analysis layers running in the backend. Most scoring, risk checks, regime playbooks, entry/stop/target levels, and coaching data were either buried or never shown.

---

## Goals

1. Scroll works permanently — by construction, not by patching
2. Light professional UI (TradingView / research report aesthetic)
3. Analyst note + dashboard card style: plain English explanations behind every insight
4. Desktop + laptop optimized (1024px–1440px)
5. Zero references to old implementation remain
6. Light theme only (no dark mode toggle for this version)
7. **Surface ALL analysis layers** — every scoring algorithm, risk check, regime playbook, entry/stop/target level, and coaching data must be visible to the user

---

## What Gets Deleted

- `src/components/IndiaTradingCopilotApp.ts`
- `src/styles/india-trading-copilot.css`
- All imports/registrations of `IndiaTradingCopilotApp` in:
  - `src/app/data-loader.ts`
  - `src/app/panel-layout.ts`
  - `src/components/index.ts`
  - `src/config/panels.ts`
  - Any other file (verify with `grep -r "IndiaTradingCopilotApp" src/`)

---

## New File Structure

```
india.html                    — standalone Vite HTML entry (project root, same level as index.html)
src/india/
  main.ts                     — mounts IndiaApp to #app
  IndiaApp.ts                 — root: topbar + sidebar + router + page swap + data fetch
  router.ts                   — IndiaPage enum + localStorage read/write
  styles/
    india-tokens.css          — CSS custom properties
    india-layout.css          — topbar, sidebar, shell, main scroll
    india-components.css      — card, stat, badge, table, chip, modal, progress bar
    india-pages.css           — page-specific layout overrides
  pages/
    OverviewPage.ts
    TradeIdeasPage.ts
    IntelligencePage.ts
    FOPage.ts
    IPOPage.ts
    PortfolioPage.ts
    WatchlistPage.ts
    JournalPage.ts
    RiskPage.ts
    SettingsPage.ts
  components/
    Topbar.ts
    Sidebar.ts
```

---

## Vite Configuration

Add to existing `build.rollupOptions.input` in `vite.config.ts`:

```typescript
input: {
  main: resolve(__dirname, 'index.html'),
  settings: resolve(__dirname, 'settings.html'),
  liveChannels: resolve(__dirname, 'live-channels.html'),
  india: resolve(__dirname, 'india.html'),   // ADD
},
```

Build output: `/dist/india.html`.

---

## Component Pattern

Vanilla TypeScript template literals — same pattern as the rest of the codebase. No framework.

```typescript
// Every page exports one pure function: state → HTML string
export function renderOverviewPage(state: IndiaAppState): string {
  return `<div class="ia-page" id="ia-overview">...</div>`;
}

// IndiaApp.ts owns state + event delegation + re-render
class IndiaApp {
  private state: IndiaAppState = { ... };

  private render(): void {
    this.container.innerHTML = renderShell(this.state);
    // Re-attach any imperative DOM (chart canvases, etc.) after render
  }
}
```

---

## Router

```typescript
// src/india/router.ts
export type IndiaPage =
  'overview' | 'trade-ideas' | 'intelligence' | 'fo' | 'ipo' |
  'portfolio' | 'watchlist' | 'journal' | 'risk' | 'settings';

const KEY = 'wm-india-page-v1';
const VALID: IndiaPage[] = ['overview','trade-ideas','intelligence','fo','ipo','portfolio','watchlist','journal','risk','settings'];
export function readPage(): IndiaPage { ... }
export function writePage(p: IndiaPage): void { ... }
```

---

## Layout: Scroll Solved by Design

```css
/* india.html */
body { margin: 0; height: 100vh; overflow: hidden; }
#app  { display: flex; flex-direction: column; height: 100vh; }

.ia-topbar  { height: 48px; flex-shrink: 0; }
.ia-shell   { display: flex; flex: 1; overflow: hidden; min-height: 0; }
.ia-sidebar { width: 220px; flex-shrink: 0; overflow-y: auto; }
.ia-main    { flex: 1; overflow-y: auto; }   /* ONLY scroll surface */
```

`overflow-y: auto` on `.ia-main` only. Nothing above it has `overflow: hidden` except `.ia-shell`. Cannot break.

---

## Design System

### Color Tokens
```css
:root {
  --ia-bg:       #f8f9fb;   /* page background */
  --ia-surface:  #ffffff;   /* cards */
  --ia-surface2: #f1f3f7;   /* table rows, inputs */
  --ia-border:   #e2e6ed;
  --ia-border2:  #c8cfd9;
  --ia-text1:    #0f172a;   /* headings */
  --ia-text2:    #475569;   /* body */
  --ia-text3:    #94a3b8;   /* meta */
  --ia-accent:   #2563eb;
  --ia-up:       #16a34a;
  --ia-dn:       #dc2626;
  --ia-warn:     #d97706;
  --ia-mono:     'JetBrains Mono', monospace;
  --ia-sans:     'Inter', system-ui, sans-serif;
}
```

### Typography
| Use | Size | Weight |
|-----|------|--------|
| Page title | 18px | 600 |
| Section header | 11px | 700 uppercase 0.08em |
| Card big value | 22px | 700 mono |
| Analyst note body | 13px | 400 line-height 1.75 |
| Label/meta | 11px | 500 text3 |
| Badge/chip | 10px | 700 uppercase |

### Card Anatomy
```html
<div class="ia-card">
  <div class="ia-card-label">NIFTY 50</div>
  <div class="ia-card-value">24,532 <span class="ia-delta up">+1.2%</span></div>
  <p class="ia-card-note">
    Nifty broke above its 50-day moving average on 2.1× average volume.
    Institutional buying confirmed. Watch 24,600 as next resistance.
  </p>
</div>
```

---

## Full App State

```typescript
interface IndiaAppState {
  // Navigation
  page: IndiaPage;

  // Live market data
  pulse: IndiaMarketPulseQuote[];

  // Morning briefing
  morningCockpit: FinanceMorningCockpitSnapshot | null;

  // Market classification
  regime: MarketRegimeSnapshot | null;

  // Risk budget
  riskControls: RiskControlsSnapshot | null;

  // Ranked opportunities (top 6, cross-source)
  opportunityPriority: OpportunityPrioritySnapshot | null;

  // Intraday setups (top 6, structure-based)
  intraday: IntradayOpportunitySnapshot | null;

  // Portfolio holdings with action guidance
  portfolio: PortfolioGuidanceItem[];

  // User preferences (riskMode, alertSensitivity)
  preferences: TradingPreferencesSnapshot | null;

  // Sector rotation (all 10)
  sectorRotation: SectorRotationSnapshot | null;

  // Trade alerts (all, not just top 5)
  alerts: TradeAlertSnapshot | null;

  // Calendar (market status + events)
  calendar: IndiaMarketCalendarSnapshot | null;

  // Session recap + coaching
  sessionRecap: SessionRecapSnapshot | null;

  // Watchlist focus (12 names)
  watchlistFocus: WatchlistFocusSnapshot | null;

  // Paper trade stats
  paperStats: PaperTradeStats | null;

  // Trade journal
  tradeJournal: TradeJournalSnapshot | null;

  // Quant scores per symbol
  quantScores: Map<string, QuantScore>;

  // BSE sentiment per symbol
  bseSentiment: Map<string, BseSentimentItem>;

  // F&O options chain
  foChainData: FoChainResponse | null;
  foLoading: boolean;
  foIndex: 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY';

  // IPO data
  ipoData: IpoResponse | null;
  ipoLoading: boolean;

  // Stock modal
  modalSymbol: string | null;
  modalLoading: boolean;
  modalPattern: PatternResult | null;
  modalAiResult: StockAnalysisResult | null;
  modalAiLoading: boolean;
}
```

---

## Data Architecture

The new standalone page **imports services directly** — no DataLoader dependency.

```typescript
// IndiaApp.ts — fetch orchestration mirrors data-loader.ts dependency order:
// 1. loadPulse() → fetch /api/india-market-snapshot
// 2. loadCalendar() → buildIndiaMarketCalendarSnapshot()
// 3. loadRegime() → buildMarketRegimeSnapshot(pulse, ...)
// 4. loadSectorRotation() → buildSectorRotationSnapshot(pulse, regime)
// 5. loadTradeIdeas() → buildTradeIdeaSnapshot(...)
// 6. loadAlerts() → buildTradeAlertSnapshot(...)
// 7. loadIntradayOpportunities() → buildIntradayOpportunitySnapshot(...)
// 8. loadWatchlistFocus() → buildWatchlistFocusSnapshot(...)
// 9. loadPortfolio() → buildPortfolioGuidance(...)
// 10. loadRiskControls() → buildRiskControlsSnapshot(...)
// 11. loadOpportunityPriority() → buildOpportunityPrioritySnapshot(...)
// 12. loadPreferences() → getTradingPreferences()
// 13. loadJournal() → buildTradeJournalSnapshot()
// 14. loadSessionRecap() → buildSessionRecapSnapshot(...)
// 15. loadMorningCockpit() → buildFinanceMorningCockpitSnapshot(...)
// After each: this.render()
```

All state fields start as `null`. Pages show loading skeletons until data arrives.

---

## Topbar

Tickers from `state.pulse`: NIFTY | SENSEX | BANKNIFTY | INDIA VIX | USD/INR

Right side: market status badge (from `state.calendar.marketStatus`) + IST time.

---

## Sidebar

**Group: Markets**
- Overview
- Trade Ideas
- Intelligence
- F&O
- IPO

**Group: My Trades**
- Portfolio
- Watchlist
- Journal
- Risk
- Settings

---

## Page Designs

### Overview

**Stat row (4 cards):**
1. Portfolio Value (total from holdings)
2. Today P&L (from riskControls.openRiskRs + pulse prices)
3. Open Positions (count)
4. Risk Used today (riskControls.openRiskRs / riskControls.maxDailyLossRs as %)

**Two-column layout (60% / 40%):**

Left — Trade signals table (from `state.opportunityPriority.items`):
- Columns: Symbol | Action | Setup | Confidence | Quant Score | Conviction
- **Conviction** column shows `high` / `medium` / `watch` badge — this is currently hidden

Right — 3 stacked cards:
1. **Market Regime** — state badge (TREND-UP/DOWN etc.) + posture + playbook (3 bullet rules for today's session)
2. **Risk Budget** — visual bar: daily loss used / remaining / max. Binding constraint label (e.g. "Exposure limit")
3. **Top Alert** — first alert with confidence score + priority shown

### Trade Ideas ← Priority page

Filter chips: All | Buy | Sell | Hold

**Each trade = `ia-trade-card`:**
```
┌─────────────────────────────────────────────────────────┐
│ [BUY]  RELIANCE.NS  · Energy               Quant: 74   │
│        Strong momentum                                   │
│                                                         │
│ WHY THIS TRADE                                          │
│ "Price broke the 20-day moving average on 2.8× average  │
│  volume (breakout state confirmed). RSI momentum is in   │
│  top 15% of all scanned stocks. Intraday: price reclaimed│
│  prior-day high and is above VWAP — confirms direction." │
│                                                         │
│ QUANT BREAKDOWN      ENTRY ZONE                        │
│ Momentum   82/100    ₹2,840 – ₹2,860                   │
│ Breakout   71/100    Stop Loss: ₹2,720                  │
│ Pattern    65/100    Target 1:  ₹3,050                  │
│                      Target 2:  ₹3,200                  │
│ ▓▓▓▓▓▓▓░░  74%                          [▾ Chart + AI]  │
└─────────────────────────────────────────────────────────┘
```

**"Why this trade" text built from:**
- `item.rationale` (intraday opportunity) OR `idea.whyItMatters` (trade idea)
- `quantScore.label` + `quantScore.score`
- `intradayState` translated: `above-vwap` → "price is above VWAP", `orb-breakout` → "broke opening range high"
- `breakoutState` translated: `breakout` → "daily structure shows breakout", `trend-up` → "in confirmed uptrend"

**Entry/Stop/Target from** `symbolDecision.entryLow–entryHigh`, `stopLevel`, `targetOne`, `targetTwo`

**Expand → stock modal:**
- TradingView chart (via `mountTVChart`)
- AI analysis (via `analyzeStock`)
- Pattern detection (via `analyzeStockPattern`)
- Full `whyNow` and `whyNot` from `SymbolDecision`

### Intelligence ← Priority page

6-panel grid (2 columns × 3 rows):

**Panel 1 — Morning Stance** (`morningCockpit`)
- Stance badge: OFFENSIVE / BALANCED / DEFENSIVE (colored)
- `summary` paragraph — plain English pre-market context
- `macroContext` — global backdrop
- `riskChecks[]` — 4 items shown as checklist ✓/⚠ items

**Panel 2 — Today's Action Plan** (`morningCockpit`)
- Opening Bias: `openingBias` text
- Wait For: `waitFor` text
- Invalidation: `invalidation` text (highlighted in amber — this is the stop condition)
- `focusNames[]` — top 2–3 stocks to watch today with their `setup` and `action`

**Panel 3 — Sector Rotation** (`sectorRotation`)
- All 10 sectors ranked by `leadershipScore`
- For each: name, change%, relativeStrength bar (−3 to +3), stance badge (Leading/Improving/Lagging)
- `breakoutState` + `intradayState` labels shown inline — currently invisible
- Color: leading = green, lagging = red, improving = amber

**Panel 4 — Market Regime** (`regime`)
- Current state (TREND-UP / TREND-DOWN / RANGE / ROTATION / HIGH-VOLATILITY) as large badge
- `posture` (Offensive/Balanced/Defensive) + `confidence` %
- `breadthPercent` — "67% of stocks advancing"
- `leaders[]` and `laggards[]` — top/bottom 3 symbols
- **`playbook`** — the per-regime rule set (currently completely hidden):
  - trend-up: "Favor strongest sectors, continuation setups"
  - trend-down: "Reduce weak holdings, do not average down"
  - high-vol: "Demand cleaner confirmation, avoid fast reversals"
  - etc.
- `riskFlag` — risk narrative in amber

**Panel 5 — Risk Guardrails** (`riskControls`)
- Account capital → trading capital (50%) → daily max loss (2%)
- Visual bar: Risk used today (openRiskRs / maxDailyLossRs)
- Visual bar: Exposure used (openExposureRs / maxGrossExposureRs)
- `remainingTradeSlots` — "3 of 5 slots open"
- `guardrails[]` — 5 rules as a checklist (currently hidden)
- `noTradeConditions[]` — if any triggered, shown as red ⛔ warnings

**Panel 6 — BSE Sentiment + Calendar**
- BSE Sentiment: top 5 sectors, score bar (−1 to +1), announcement count, latest headline
- Calendar events from `state.calendar.events[]`:
  - FII/DII flow event
  - RBI policy window
  - Earnings window
  - Holidays
- `eventHeadline` text

### F&O

Stat row: PCR | ATM Strike | Max Pain | VIX (from pulse)

Index chips: NIFTY | BANKNIFTY | FINNIFTY

Options chain table — ATM row highlighted:
```
CE OI | CE ΔOI | CE LTP | STRIKE | PE LTP | PE ΔOI | PE OI
```
OI formatted as "X.XL" (divide by 100,000).

Expiry: read-only label from API response (nearest expiry).

Data from `/api/india-fo-chain?index={foIndex}`.

### IPO

Three sections: **Open Now** | **Upcoming** | **Recently Listed**

Each IPO card: Name | Price Band | GMP badge | Subscription bar | Dates | Lot Size

Recently Listed: Issue Price → Listing Price → Gain%
`gainPct = ((listPrice - issuePrice) / issuePrice) * 100`

Data from `/api/india-ipo`.

### Portfolio

Stat row: Total Value | Total P&L | Win Rate | Best Performer

Holdings table:
- Symbol | Qty | Avg Price | Current | Value | P&L | P&L%
- **Action column** from `portfolioGuidanceItem.action`: HOLD / ADD / TRIM / REDUCE / WAIT
- Color coded: add = green, trim/reduce = red, hold/wait = neutral

**Next Trigger column** — `portfolioGuidanceItem.nextTrigger` text — currently hidden.

Export CSV: `indiatradeiq-portfolio-{YYYY-MM-DD}.csv` with all 8 columns.

### Watchlist

Search input + watchlist items from `state.watchlistFocus.items[]`.

For each item: Symbol | Price | Change% | Structure State | Stance badge | Entry Zone | Stop Level

Stance: FOCUS-LONG (green) / WATCH (amber) / AVOID (red) / RISK-OFF (red bold)

Click → stock modal with chart + pattern + AI analysis.

**Quant score shown per item** — computed via `computeQuantScore()`.

### Journal

Stats at top (from `state.tradeJournal`):
- Win Rate | Avg Gain | Avg Loss | Expectancy

**Performance breakdown tabs:**
- By Setup — which pattern worked best
- By Regime — which market regime was most profitable
- By Session — pre-open / opening / midday / closing performance
- By Side — long vs. short breakdown

**Coaching view** (`tradeJournal.coachingView`):
- What to trust (green checkmarks)
- What to avoid (red crosses)
- Evidence

**Session Recap** (`state.sessionRecap`):
- `whatWorked`, `caution`, `tomorrowFocus`
- `morningGamePlan` — opening bias, wait-for, first focus
- `bullets[]` — 5 key takeaways
- `nextSessionChecklist[]`

Trade history table: all closed trades from `getClosedTrades()`.

Filter chips: All | Winners | Losers

### Risk

**3 editable controls (sliders):**
- Max position size: 1–20% of capital, step 1%, persisted via `setRiskSettings()`
- Daily loss limit: 0.5–5%, step 0.5%
- Max open positions: 1–10, step 1

**Risk mode selector** (from preferences): Conservative | Balanced | Aggressive

**Position sizing calculator** (inline):
- Entry price input + SL price input → auto-computes:
  - SL points, risk per share
  - Suggested quantity (from `risk-calculator.calculatePosition()`)
  - Max loss ₹ and max profit ₹
  - Monthly projection (50% win rate × 30 trades)

**Paper trade stats** (`state.paperStats`):
- Win rate | Total P&L | Daily limit used | Best/worst trade

**Risk mode multipliers displayed:**
- Conservative = 0.8× exposure
- Balanced = 1.0×
- Aggressive = 1.15×

**Active guardrails list** from `state.riskControls.guardrails[]` — 5 rules visible always.

### Settings

- Anthropic API key (masked, `setAnthropicKey()` / `getAnthropicKey()`)
- Status badge: "AI Analysis: Active" or "Not configured"
- Alert sensitivity selector: High-only | Balanced | All (from preferences)
- Risk mode selector (duplicated from Risk page for convenience)

---

## Hidden Data — Now Made Visible

The following data is computed in the backend but was hidden in the old UI. The new design surfaces all of it:

| Data | Service | Where Shown |
|------|---------|-------------|
| QuantScore components (momentum/breakout/pattern) | `quant-signals` | Trade card expand |
| Regime playbook per state | `market-regime` | Intelligence panel 4 |
| Risk binding constraint | `risk-controls` | Overview + Risk page |
| Guardrails checklist (5 rules) | `risk-controls` | Intelligence panel 5 |
| No-trade conditions | `risk-controls` | Intelligence panel 5 |
| All 10 sector leadership scores | `sector-rotation` | Intelligence panel 3 |
| Intraday state enum (7 states) | `intraday-structures` | Trade card text |
| Entry/stop/target from decision engine | `symbol-decision-engine` | Trade cards |
| Alert confidence + priority scores | `trade-alerts` | Overview right col |
| Trade-idea setup/trigger/risk narratives | `trade-ideas` | Trade card "Why" |
| Portfolio action (add/trim/reduce/wait) | `portfolio-advisor` | Portfolio table |
| Portfolio next-trigger per holding | `portfolio-advisor` | Portfolio table |
| Opportunity conviction bucketing | `opportunity-priority` | Overview table |
| Market breadth % + leaders/laggards | `market-regime` | Intelligence panel 4 |
| Calendar events detail | `india-market-calendar` | Intelligence panel 6 |
| Session recap coaching + game plan | `session-recap` | Journal page |
| Trade journal by regime/setup/session | `trade-journal` | Journal page |
| Paper trade best/worst trade | `paper-trading` | Risk page |
| Risk mode multipliers | `risk-controls` | Risk page |
| Morning stance riskChecks (4 items) | `finance-morning-cockpit` | Intelligence panel 1 |
| whyNow / whyNot from decision engine | `symbol-decision-engine` | Trade card expand |

---

## Data Source Map

| Service | Import | Data Key in State |
|---------|--------|-------------------|
| `india-market-pulse` | `/api/india-market-snapshot` | `pulse` |
| `india-market-calendar` | `buildIndiaMarketCalendarSnapshot()` | `calendar` |
| `market-regime` | `buildMarketRegimeSnapshot()` | `regime` |
| `sector-rotation` | `buildSectorRotationSnapshot()` | `sectorRotation` |
| `trade-ideas` | `buildTradeIdeaSnapshot()` | implicit in cockpit |
| `trade-alerts` | `buildTradeAlertSnapshot()` | `alerts` |
| `intraday-opportunities` | `buildIntradayOpportunitySnapshot()` | `intraday` |
| `watchlist-focus` | `buildWatchlistFocusSnapshot()` | `watchlistFocus` |
| `portfolio-advisor` | `buildPortfolioGuidance()` | `portfolio` |
| `risk-controls` | `buildRiskControlsSnapshot()` | `riskControls` |
| `opportunity-priority` | `buildOpportunityPrioritySnapshot()` | `opportunityPriority` |
| `trading-preferences` | `getTradingPreferences()` | `preferences` |
| `trade-journal` | `buildTradeJournalSnapshot()` | `tradeJournal` |
| `session-recap` | `buildSessionRecapSnapshot()` | `sessionRecap` |
| `finance-morning-cockpit` | `buildFinanceMorningCockpitSnapshot()` | `morningCockpit` |
| `quant-signals` | `computeQuantScore()` | `quantScores` map |
| `paper-trading` | `getPaperTradeStats()` | `paperStats` |
| `/api/india-fo-chain` | fetch | `foChainData` |
| `/api/india-ipo` | fetch | `ipoData` |
| `/api/india-bse-sentiment` | fetch | `bseSentiment` map |

---

## Success Criteria

1. `npm run dev` → `http://localhost:PORT/india.html` → full-viewport, working scroll on all 10 pages
2. All 10 pages render without JS errors
3. Overview: conviction labels (high/medium/watch) visible in opportunity table; regime playbook visible
4. Trade Ideas: every card shows "WHY THIS TRADE" with non-empty text + quant breakdown (3 components)
5. Intelligence: all 6 panels populated; sector rotation shows all 10 sectors; guardrails checklist visible
6. F&O: real or graceful-fallback data; no `Math.random()` anywhere
7. IPO: three sections render; no hardcoded stock names
8. Portfolio: Action column (HOLD/ADD/TRIM/REDUCE) visible; Next Trigger column visible
9. Journal: coaching view + session recap + performance breakdown by regime/setup visible
10. Risk: position sizing calculator works; paper stats visible; guardrails list visible
11. `npm run build` → zero errors; `/dist/india.html` exists
12. `grep -r "IndiaTradingCopilotApp" src/` → zero results
13. `grep -r "india-trading-copilot.css" src/` → zero results
