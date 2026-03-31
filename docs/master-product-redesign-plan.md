# World Monitor — India Trading Copilot: Master Redesign Plan
**Date**: 2026-03-18 | **Status**: Active Development

---

## EXECUTIVE SUMMARY

The current UI has three critical problems:
1. **Scroll UX** — panels don't have enough vertical breathing room; content gets clipped
2. **Information overload** — too many irrelevant panels surfaced in the Finance variant
3. **Missing features** — no portfolio tracking, no news→impact intelligence, no ML chart analysis

This document defines the full redesign: what to keep, what to cut, what to build, and the layout strategy for a best-in-class India trading copilot.

---

## SECTION 1: CURRENT PROBLEMS (Audit)

### 1.1 UI/UX Issues
| Problem | Impact | Fix |
|---------|--------|-----|
| Panels overflow without scroll affordance | Cannot see full content | Add per-panel scroll containers with max-height |
| No visual hierarchy between sections | Hard to know what to focus on | Zone-based layout: critical → watch → reference |
| Dense information with no breathing room | Eye fatigue, hard to parse | Add padding, card separations, section dividers |
| No sticky header / market status bar | User loses context when scrolling | Persistent top bar with live market status |
| Mobile/narrow screen breaks layout | Limited usability | Responsive grid with collapsible panels |
| No dark/light contrast between panel types | All panels look the same | Color-coded panel borders by type (alert=red, opportunity=green, info=blue) |

### 1.2 Useless Panels (Remove from Finance Variant)
- Military movements, conflict events, ACLED, UCDP
- Webcam feeds
- Refugee/displacement data
- Satellite fire detection
- Nuclear/chemical/cyber threat panels
- DarkActivity, GdeltIntel (for trading use case)
- Country Instability Index (CII) — replace with India-specific risk only
- ProBanner (already deleted)
- StockBacktest (deleted, needs replacement with live ML signals)

### 1.3 Missing Features (Must Build)
1. **Portfolio Tracker** — manual entry, live P&L, AI suggestions per holding
2. **News Impact Intelligence** — news headline → affected symbols → buy/sell signal
3. **Lead Generation Engine** — from news events, surface actionable trade opportunities
4. **Chart Analysis Panel** — candle patterns, technical indicators, ML prediction
5. **Price Alert System** — set alerts, get notified in-app
6. **Performance Dashboard** — track prediction accuracy, win/loss rate

---

## SECTION 2: NEW LAYOUT ARCHITECTURE

### 2.1 Layout Zones

```
┌─────────────────────────────────────────────────────────────────────┐
│  ZONE 0: MARKET STATUS BAR (sticky, always visible)                 │
│  Nifty | BankNifty | Sensex | VIX | USDINR | Session Time | Status │
├─────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  ZONE 1: MORNING BRIEF (collapsible after 10am)                    │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │ Finance Morning Cockpit — Stance | Sectors | Risk | Plan    │   │
│  └─────────────────────────────────────────────────────────────┘   │
│                                                                      │
│  ZONE 2: LIVE INTELLIGENCE (3-column, main working area)            │
│  ┌─────────────────┐ ┌──────────────────┐ ┌─────────────────┐     │
│  │ NEWS IMPACT      │ │ TRADE IDEAS       │ │ MARKET PULSE    │     │
│  │ Live news feed   │ │ AI-generated      │ │ Nifty/BankNifty │     │
│  │ Impact tags      │ │ Entry/Stop/Target │ │ Sector map      │     │
│  │ Affected symbols │ │ Confidence score  │ │ India VIX       │     │
│  └─────────────────┘ └──────────────────┘ └─────────────────┘     │
│                                                                      │
│  ZONE 3: OPPORTUNITIES (scan results, ranked)                       │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │ Intraday Opportunities — ranked by score, entry/stop/target │   │
│  │ Market Regime badge | Opportunity count | Top 5 highlighted │   │
│  └─────────────────────────────────────────────────────────────┘   │
│                                                                      │
│  ZONE 4: USER FOCUS (watchlist + portfolio, side by side)           │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │ MY PORTFOLIO          │ MY WATCHLIST                        │   │
│  │ Holdings table        │ Tracked symbols                     │   │
│  │ Live P&L              │ Real-time prices                    │   │
│  │ AI guidance per stock │ Entry signals                       │   │
│  │ Add/edit manually     │ Add/remove manually                 │   │
│  └─────────────────────────────────────────────────────────────┘   │
│                                                                      │
│  ZONE 5: RISK & ALERTS                                              │
│  ┌──────────────────┐ ┌─────────────────┐ ┌────────────────────┐  │
│  │ RISK CONTROLS    │ │ TRADE ALERTS    │ │ SECTOR ROTATION    │  │
│  │ Max positions    │ │ Live alerts     │ │ Strength ranking   │  │
│  │ Exposure limit   │ │ Triggered rules │ │ Leaders/laggards   │  │
│  └──────────────────┘ └─────────────────┘ └────────────────────┘  │
│                                                                      │
│  ZONE 6: MACRO & REFERENCE                                          │
│  ┌──────────────────┐ ┌─────────────────┐ ┌────────────────────┐  │
│  │ MACRO SIGNALS    │ │ COMMODITIES     │ │ ECONOMIC CALENDAR  │  │
│  └──────────────────┘ └─────────────────┘ └────────────────────┘  │
│                                                                      │
│  ZONE 7: SESSION RECAP & JOURNAL (bottom, end-of-day focus)         │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │ Session Recap | Trade Journal | Next Session Plan           │   │
│  └─────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
```

### 2.2 Panel Priority Levels
- **P0 — Always Visible**: Market Status Bar, Risk Controls, Trade Alerts
- **P1 — Default Open**: Morning Cockpit, Trade Ideas, India Market Pulse, Intraday Opportunities, My Portfolio, My Watchlist
- **P2 — Collapsible**: Sector Rotation, News Impact, Macro Signals, Commodities
- **P3 — On Demand**: Session Recap, Trade Journal, Trading Preferences, Economic Calendar

---

## SECTION 3: FEATURE SPECIFICATIONS

### 3.1 Portfolio Tracker (NEW — High Priority)

**Purpose**: Track personal holdings, see live P&L, get AI-driven guidance per stock.

**Fields to Display**:
| Field | Source | Notes |
|-------|--------|-------|
| Symbol | User entry | NSE ticker (e.g., RELIANCE) |
| Buy Price | User entry | Average cost |
| Quantity | User entry | Number of shares |
| Current Price | Yahoo Finance live | Auto-fetched |
| P&L (₹) | Calculated | (Current - Buy) × Qty |
| P&L (%) | Calculated | % change from cost |
| Day Change | Yahoo Finance | Today's % move |
| AI Guidance | AI engine | Hold / Add / Trim / Exit |
| News Impact | News service | Recent relevant news |
| Risk Tag | Risk engine | Low / Medium / High |

**Interactions**:
- Add stock: modal with Symbol, Buy Price, Quantity, Date
- Edit stock: inline or modal
- Remove stock: with confirmation
- Sort by: P&L%, Day Change, Risk, AI Guidance

**AI Guidance Logic**:
- Check market regime → if bearish, bias toward trim/exit
- Check sector strength → if sector weak, add risk tag
- Check news impact → recent bad news = reduce position
- Check technical → if at resistance, trim; at support, add
- Provide one-line rationale for every guidance

### 3.2 News Impact Intelligence Engine (UPGRADE — High Priority)

**Purpose**: Every news headline is automatically scored for its impact on Indian markets, sectors, and specific symbols.

**Data Flow**:
```
Incoming News Article
       ↓
[NLP Keyword Extraction]
  - Entity: company, country, commodity, index
  - Event: rate hike, FDA approval, merger, sanctions
  - Sentiment: positive, negative, neutral
       ↓
[India Market Relevance Scorer]
  - Direct: mentions Indian company/index
  - Indirect: affects upstream (oil → ONGC, USD → IT exporters)
  - Macro: affects entire market (US rate hike → FII flows)
       ↓
[Impact Assessment]
  - Affected sectors (1-N sectors)
  - Affected symbols (1-N stocks)
  - Direction: Bullish / Bearish / Neutral
  - Magnitude: Low / Medium / High / Critical
  - Time horizon: Intraday / Swing / Long-term
       ↓
[Lead Generation]
  - If High/Critical magnitude → generate Trade Idea
  - If multiple articles same sector → amplified signal
  - If contradicts current position → generate Alert
       ↓
[Display in News Impact Panel]
  News headline + impact badge + affected symbols + action tags
```

**News Impact Panel Fields**:
- Headline (truncated to 2 lines)
- Source + timestamp
- Relevance score (0-100)
- Impact direction badge (🟢 Bullish / 🔴 Bearish / 🟡 Neutral)
- Magnitude badge (Low/Medium/High/Critical)
- Affected sectors (chips)
- Affected symbols (clickable chips → navigate to stock)
- Action tag: "Watch" / "Trade Idea Created" / "Alert Triggered"
- Expand arrow → full article summary + AI analysis

**Lead Generation Triggers**:
| Trigger | Action |
|---------|--------|
| Critical impact news | Instant Trade Idea with entry/stop/target |
| High impact + market regime aligned | High-priority opportunity added |
| News reverses existing trend | Alert: "Thesis invalidated for [symbol]" |
| Multiple sources same sector | Sector momentum alert |
| FII/DII data released | Market breadth update |
| RBI/Fed policy change | Full market regime re-evaluation |

### 3.3 Technical Analysis & ML Prediction Engine (NEW — High Priority)

**Purpose**: Analyze candle patterns, chart structures, and use ML to predict next-session outcomes with quantified accuracy.

**Chart Analysis Components**:

#### A. Candle Pattern Recognition
Patterns to detect:
- Single candles: Doji, Hammer, Shooting Star, Marubozu, Spinning Top
- Reversal: Engulfing (bull/bear), Harami, Morning/Evening Star, Piercing, Dark Cloud
- Continuation: Three White Soldiers, Three Black Crows, Rising/Falling Methods
- Indecision: Inside Bar, Outside Bar, NR7

Output per pattern:
- Pattern name
- Reliability score (historical accuracy %)
- Bullish/Bearish bias
- Recommended action

#### B. Chart Structure Analysis
- Trend identification (uptrend, downtrend, sideways)
- Support/Resistance levels (auto-detected from recent price action)
- VWAP position (price above/below VWAP)
- Opening range (first 15-30min range)
- Volume profile (volume at price levels)
- Moving averages (20 EMA, 50 EMA, 200 DMA)

#### C. ML Prediction Model
Architecture:
- Input features: OHLCV (20 bars), volume indicators, RSI, MACD, BB, candle patterns
- Model type: Gradient Boosting (XGBoost) or LSTM for sequence prediction
- Output: probability of up/down/neutral for next N periods
- Confidence intervals: express as % probability, not binary

Training:
- Historical NSE/BSE data for Nifty 50 constituents
- Walk-forward validation (no data leakage)
- Track prediction accuracy per symbol and pattern type
- Continuous retraining as new data arrives (weekly)

Display:
- Prediction: "65% probability of upside in next session"
- Key factors driving prediction
- Historical accuracy of model on this symbol
- Similar patterns in history (pattern library)

### 3.4 Price Alert System (NEW)

**Types of Alerts**:
- Price crosses above/below level
- % move in a day exceeds threshold
- News impact above threshold on watched symbol
- Pattern detected on watched symbol
- Regime change (market switches state)
- Portfolio P&L exceeds loss limit

**Display**: Alert toast (top right) + alert log panel + notification badge on alert panel icon

### 3.5 Market Status Bar (Redesign)

**Always-visible top bar fields**:
```
[Session: PRE-OPEN | OPEN | CLOSED] |
[NIFTY 50: 22,450 ▲ +0.32%] |
[BANK NIFTY: 48,200 ▼ -0.15%] |
[INDIA VIX: 14.2 ▼ -2.1%] |
[USDINR: 83.45] |
[IST: 09:32:15] |
[Regime: TREND-UP] |
[Risk: LOW]
```

---

## SECTION 4: PANELS — KEEP / REMOVE / ADD

### 4.1 Finance Variant — Final Panel List

#### KEEP (Core Trading)
| Panel | Reason |
|-------|--------|
| Finance Morning Cockpit | Pre-session planning |
| India Market Pulse | Live index data |
| Trade Ideas | AI recommendations |
| Intraday Opportunities | Scanner with entry/stop/target |
| Market Regime | Market state classification |
| Sector Rotation | Sector leadership tracking |
| Trade Alerts | Live signal alerts |
| Risk Controls | Position/exposure management |
| Macro Signals | Global macro data |
| Commodities | Oil, Gold, metals affecting India |

#### KEEP (User-specific)
| Panel | Reason |
|-------|--------|
| Watchlist Focus | User's tracked symbols |
| Portfolio Guidance | AI advice on holdings |
| Trading Preferences | User configuration |
| Session Recap | End-of-day analysis |
| Trade Journal | Trade logging |

#### KEEP (Macro Context)
| Panel | Reason |
|-------|--------|
| Live News | Source of trade ideas |
| Economic | Economic calendar/data |
| Insights | AI macro insights |
| Forex | USDINR and major pairs |

#### REMOVE (Irrelevant for Trading)
- Military, ACLED, UCDP, Conflict events
- Webcams, Satellite fires
- Displacement/refugee data
- Nuclear/Chemical/Biological threats
- Cyber threat monitoring
- Country Instability Index
- DarkActivity, GdeltIntel
- Historical conflict panels
- Tech startup / VC / IPO panels (move to Tech variant only)
- Crypto (keep minimal: BTC as risk indicator only)
- Stablecoins panel
- ETF Flows (replace with FII/DII flows)

#### ADD (New Features)
| Panel | Purpose |
|-------|---------|
| My Portfolio | Manual portfolio tracking with live P&L |
| News Impact | News → market impact intelligence |
| Chart Analysis | Candle/pattern/ML prediction viewer |
| FII/DII Flows | Institutional money flow tracking |
| Performance Dashboard | Prediction accuracy + trade history metrics |
| Price Alerts | Alert management panel |

---

## SECTION 5: STYLING & UX RULES

### 5.1 Scrolling Fix
Each panel should have:
```css
.panel {
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - [header-height]);
  overflow: hidden;
}

.panel-body {
  flex: 1;
  overflow-y: auto;
  scrollbar-width: thin;
  scroll-behavior: smooth;
}
```

Full layout should be:
```css
.dashboard {
  height: 100vh;
  overflow-y: auto;
  scroll-snap-type: y proximity;
}
```

### 5.2 Color System (Trading-Specific)
- **Bullish / Gain**: `#00c48c` (green)
- **Bearish / Loss**: `#ff4757` (red)
- **Neutral / No change**: `#a0a0a0` (gray)
- **Warning / Alert**: `#ffa502` (amber)
- **Critical Alert**: `#ff4757` with pulse animation
- **Info**: `#3d7fff` (blue)
- **Panel Background**: `#0f1117` (deep dark)
- **Card Background**: `#1a1d27`
- **Border**: `#2a2d3a`
- **Text Primary**: `#e8eaf0`
- **Text Secondary**: `#8890a4`

### 5.3 Typography Hierarchy
- **Market values**: 18-24px, semibold, monospace font
- **Section headers**: 11px uppercase, letter-spacing 1.2px, secondary color
- **Panel titles**: 13px, semibold, primary color
- **Body text / news**: 12px, regular, secondary color
- **Alert text**: 12px, bold, color-coded

### 5.4 Panel Card Design
```
┌────────────────────────────────────────────────┐
│ PANEL TITLE          [Live] [⚙️] [⬜ Expand]   │  ← Header: 36px
├────────────────────────────────────────────────┤
│                                                │  ← Body: scrollable
│  Content here with proper padding              │
│  16px horizontal padding, 12px vertical        │
│                                                │
└────────────────────────────────────────────────┘
```

### 5.5 Zone Spacing
- Zone-to-zone gap: 16px
- Card-to-card gap: 8px
- Panel internal padding: 16px
- Market status bar height: 44px (sticky)

---

## SECTION 6: INTELLIGENCE ARCHITECTURE

### 6.1 News → Lead Pipeline
```
RSS/News APIs (every 60s)
    ↓
Article deduplication + freshness filter
    ↓
NLP extraction (entity + sentiment + event type)
    ↓
India Relevance Score (0-100)
    ↓
Sector + Symbol mapping
    ↓
Impact assessment (direction + magnitude + horizon)
    ↓
[If magnitude >= HIGH]:
    → Create Trade Idea (entry/stop/target)
    → Add to Opportunity Priority list
    → Fire Alert if portfolio affected
    ↓
Display in:
    - News Impact Panel (all articles, ranked by relevance)
    - Trade Ideas Panel (only HIGH+ impact with clear setup)
    - Trade Alerts Panel (alerts for user's watchlist/portfolio)
```

### 6.2 ML Signal Quality Tracking
- Each prediction tagged with: model version, features used, confidence
- Outcome tracked: predicted vs actual (next session close)
- Running accuracy stats displayed in Performance Dashboard
- Low-accuracy patterns automatically downweighted

### 6.3 Decision Context Engine
State machine for each symbol:
```
IDLE → WATCHING → ALERT_TRIGGERED → TRADE_IDEA_CREATED → IN_POSITION → CLOSED
```
Each symbol's state determines what guidance to show in the UI.

---

## SECTION 7: MULTI-USER READINESS

### 7.1 User Profiles
Each user should have their own:
- Portfolio (holdings with buy price/qty)
- Watchlist (symbols to track)
- Trading preferences (style: intraday/swing, risk tolerance, capital)
- Alert subscriptions
- Trade journal

Store in: localStorage (current) → Supabase (future for cloud sync)

### 7.2 Trading Style Profiles
Pre-built profiles for different user types:

| Profile | Focus | Risk | Capital |
|---------|-------|------|---------|
| Aggressive Day Trader | Intraday momentum | High | Any |
| Conservative Swing Trader | Weekly/monthly setups | Low-Medium | 2L+ |
| Portfolio Investor | F&O hedge, positional | Low | 5L+ |
| Scalper | Sub-15min setups | Very High | Any |
| News Trader | Event-driven | Medium | 1L+ |

Each profile changes:
- Which panels are visible and in what order
- Which alert types are enabled
- Time horizon of trade ideas shown
- Risk parameters in Risk Controls panel

### 7.3 Market Differentiation
What makes this stand out:
1. **News → Trade Lead in < 30 seconds** — faster than any Bloomberg terminal workflow
2. **Context-aware signals** — knows market regime before suggesting trades
3. **Portfolio-aware recommendations** — advice considers what you already hold
4. **India-specific intelligence** — not just global data, India-localized sector maps
5. **Prediction accuracy tracking** — shows you which signals work, which don't
6. **Session-aware UI** — pre-open, live session, and post-market modes automatically

---

## SECTION 8: IMPLEMENTATION ROADMAP

### Phase 1 — UI Fix & Layout (Sprint 1, ~3 days)
- [ ] Fix panel scroll containers (every panel gets scrollable body)
- [ ] Implement sticky Market Status Bar
- [ ] Zone-based layout with proper spacing
- [ ] Color-coded panel borders by type
- [ ] Remove irrelevant panels from Finance variant
- [ ] Responsive grid improvements

### Phase 2 — Portfolio Tracker (Sprint 2, ~4 days)
- [ ] Portfolio data model (localStorage)
- [ ] PortfolioPanel with add/edit/remove stock
- [ ] Live price fetch integration
- [ ] P&L calculation (realized + unrealized)
- [ ] AI guidance per holding (leverage existing services)
- [ ] Portfolio summary stats (total value, day P&L, overall P&L)

### Phase 3 — News Impact Intelligence (Sprint 3, ~4 days)
- [ ] Enhanced NLP entity/sentiment extraction
- [ ] India relevance scoring algorithm
- [ ] Symbol/sector impact mapping (expand existing INDIA_SECTOR_MAPPINGS)
- [ ] Trade lead generation from news events
- [ ] NewsImpactPanel with impact badges and affected symbols
- [ ] Wire alerts when user's portfolio/watchlist is affected

### Phase 4 — Chart Analysis & ML (Sprint 4, ~5 days)
- [ ] Candle pattern recognition library
- [ ] Chart structure analyzer (support/resistance, VWAP, trends)
- [ ] ChartAnalysisPanel with mini-chart viewer
- [ ] ML feature extraction from OHLCV data
- [ ] Prediction model (start with rule-based, upgrade to ML)
- [ ] Accuracy tracking dashboard

### Phase 5 — Polish & Multi-User (Sprint 5, ~3 days)
- [ ] Price alert system (set, manage, fire alerts)
- [ ] Trading style profiles
- [ ] Performance dashboard
- [ ] FII/DII flows panel
- [ ] Final UX polish pass

---

## APPENDIX: KEY FILES TO MODIFY

| Task | Files |
|------|-------|
| Panel scroll fix | `src/components/Panel.ts`, global CSS |
| Layout zones | `src/App.ts`, `src/app/panel-layout.ts` |
| Remove irrelevant panels | `src/config/panels.ts`, `src/config/variants/finance.ts` |
| Portfolio panel | `src/components/PortfolioPanel.ts` (new), `src/services/portfolio.ts` (new) |
| News impact | `src/components/NewsImpactPanel.ts` (new), `src/services/news-impact.ts` (new) |
| Chart analysis | `src/components/ChartAnalysisPanel.ts` (new), `src/services/chart-analysis.ts` (new) |
| ML prediction | `src/services/ml-prediction.ts` (new) |
| Alert system | `src/services/price-alerts.ts` (new), `src/components/AlertsPanel.ts` |
| Market status bar | `src/components/MarketStatusBar.ts` (new), `src/App.ts` |
