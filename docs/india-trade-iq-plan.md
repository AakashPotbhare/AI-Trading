# IndiaTradeIQ — Full Platform Plan
> Reference document. Consult before every new phase.
> Last updated: 28 Mar 2026

---

## 1. What This Is

IndiaTradeIQ is a real-time AI-powered trading intelligence platform for Indian markets (NSE/BSE). It is **not a standalone app** — it is a panel/module integrated into World Monitor.

It gives users:
- Live stock data with real charts
- AI-generated buy/sell/hold recommendations with full reasoning
- Pattern detection calculated from real OHLCV data (not drawn hypothetically)
- News + fundamentals + technical synthesis in one place
- Risk-calculated position sizing
- A chatbot that answers questions about any stock, IPO, or index

---

## 2. What Was Built (HTML Prototype)

Location: `/world monitor/.superpowers/brainstorm/53164-1774572765/dashboard-pro-v2.html`

This file is a **UI prototype only**. All data in it is fictional/hardcoded:
- Charts are hand-drawn SVGs illustrating patterns, not real price data
- Portfolio values are made up
- IPO data is example data
- Signals are hardcoded text

**It is a reference for UI/UX decisions only.** It must not be used for any trading decisions.

---

## 3. Tech Stack Decision

| Layer | Technology | Why |
|---|---|---|
| Frontend | Preact + TypeScript + Vite | Already in World Monitor — don't add a new framework |
| Backend | Convex | Already in World Monitor — handles real-time, scheduled jobs, HTTP actions |
| Charts | TradingView Lightweight Charts | Free, open source, real candlestick charts, supports OHLCV data |
| Market Data | Yahoo Finance API (unofficial) | Free, covers NSE (.NS) and BSE (.BO) symbols |
| AI Engine | Claude API (Anthropic) | Powers chatbot + stock analysis + pattern insight |
| News | Economic Times RSS + Moneycontrol RSS + NewsAPI | Free RSS feeds, no cost |
| FII/DII | NSE India scraping via Convex scheduled job | No official API exists — parse NSE site |
| User Data | Convex DB | Watchlists, journal, settings, saved analyses |
| Deployment | Vercel | Already configured |
| Desktop | Tauri | Already in World Monitor — works for free |

---

## 4. Data Sources

### 4.1 Live Quotes & OHLCV
- **Yahoo Finance** via `https://query1.finance.yahoo.com/v8/finance/chart/{symbol}`
- NSE format: `RELIANCE.NS`, `HDFCBANK.NS`, `TCS.NS`
- BSE format: `500325.BO`
- Provides: real-time quote, 1d/1wk/1mo/3mo/1y OHLCV data
- Cost: Free (unofficial, no API key needed)
- Reliability: High for Indian markets, used by millions of apps
- Note: Wrap in a Convex HTTP action to avoid CORS issues

### 4.2 Company Fundamentals
- **Yahoo Finance** `v10/finance/quoteSummary/{symbol}?modules=defaultKeyStatistics,financialData,summaryDetail`
- Provides: P/E, EPS, revenue, debt, margins, 52-week high/low
- Cost: Free

### 4.3 News
- **Economic Times**: `https://economictimes.indiatimes.com/markets/rss.cms` (free RSS)
- **Moneycontrol**: RSS feeds per stock (free)
- **Google News**: `https://news.google.com/rss/search?q={company}+stock+NSE` (free)
- Parsed by Convex scheduled job every 30 minutes
- Per-stock news via NewsAPI: `https://newsapi.org/v2/everything?q={symbol}` (100 req/day free)

### 4.4 FII/DII Flow Data
- **NSE India**: `https://www.nseindia.com/api/fiidiiTradeReact` (scraped)
- Updated daily. Fetch via Convex scheduled job at 6pm IST.

### 4.5 Global Indices
- Yahoo Finance for: `^NSEI` (Nifty 50), `^BSESN` (Sensex), `^NSEBANK` (Bank Nifty)
- DXY, Brent Crude (`BZ=F`), USD/INR (`INR=X`) from Yahoo Finance

### 4.6 IPO Data
- **Chittorgarh.com** or **IPO Watch India** — scraped via Convex scheduled job
- Provides: IPO dates, price band, GMP, subscription status

---

## 5. AI Engine Architecture

The AI engine is the core differentiator. It works in layers:

```
User triggers analysis (stock click / chatbot query)
        │
        ▼
Data Collector (Convex action)
  ├── OHLCV last 90 days (Yahoo Finance)
  ├── Technical indicators calculated in-house:
  │   RSI, MACD, Bollinger Bands, 50MA/200MA, Volume trend
  ├── Recent news (last 7 days, top 5 headlines + summaries)
  ├── Fundamentals (P/E, revenue trend, margins)
  └── Global context (Nifty trend, sector performance, FII/DII)
        │
        ▼
Claude API call (claude-haiku-4-5 for speed, claude-sonnet-4-6 for depth)
  Context: All collected data above
  System prompt: Trading analyst specializing in Indian markets
  Output format: Structured JSON
        │
        ▼
Structured Output:
  {
    recommendation: "BUY" | "SELL" | "HOLD" | "AVOID",
    confidence: 0-100,
    entry: number,
    stopLoss: number,
    target1: number,
    target2: number,
    riskReward: string,
    horizon: "Intraday" | "Swing (3-7d)" | "Positional (2-4w)",
    pattern: string,          // e.g. "Double Bottom confirmed"
    patternStrength: number,  // calculated, not assumed
    reasoning: string,        // 3-4 sentences plain English
    risks: string[],          // 2-3 key risks
    catalysts: string[],      // 2-3 positive catalysts
    technicalSummary: string,
    newsSentiment: "Positive" | "Negative" | "Neutral",
    keyNews: string[]
  }
```

### 5.1 Pattern Detection (Calculated)

Technical indicators are calculated from real OHLCV data using the `technicalindicators` npm package (MIT license, no cost):

- **RSI**: 14-period
- **MACD**: 12/26/9
- **Bollinger Bands**: 20/2
- **EMA**: 9, 21, 50, 200
- **Volume**: SMA(20), OBV
- **ADX**: Trend strength
- **Support/Resistance**: Pivot points from last 20 candles

Pattern detection logic:
- **Double Bottom**: Two troughs within 3% of each other, separated by a peak, neckline breakout
- **Head & Shoulders**: Three peaks, middle highest, neckline break
- **Ascending Triangle**: Higher lows + flat resistance
- **Symmetrical Triangle**: Converging highs and lows
These are calculated algorithmically from real OHLCV data. Not drawn. Not assumed.

### 5.2 Claude System Prompt (Core)

```
You are an expert Indian stock market analyst with deep knowledge of NSE/BSE.
You analyze stocks using technical analysis, fundamental data, news sentiment,
and global macro signals. You give actionable, risk-calculated recommendations.

Rules:
- NEVER give a recommendation without calculating R:R ratio
- NEVER ignore the stop loss — position sizing is based on SL distance
- Always consider the broader market context (Nifty trend, FII/DII flow)
- Be honest about uncertainty — if data is insufficient, say HOLD/AVOID
- Recommendations are for educational purposes; always state the risks

Output: Return valid JSON matching the specified schema. No prose outside JSON.
```

---

## 6. Component Structure (in World Monitor)

```
/src/panels/india-trade-iq/
├── IndiaTradeIQ.tsx          # Main panel entry point
├── components/
│   ├── layout/
│   │   ├── Sidebar.tsx
│   │   ├── Topbar.tsx        # Live ticker strip
│   │   └── PageRouter.tsx    # Client-side page switching
│   ├── pages/
│   │   ├── Overview.tsx
│   │   ├── TradeIdeas.tsx
│   │   ├── StockDetail.tsx   # Full page with TradingView chart
│   │   ├── Portfolio.tsx
│   │   ├── Watchlist.tsx
│   │   ├── Intelligence.tsx
│   │   ├── IPOTracker.tsx
│   │   ├── FOAnalysis.tsx
│   │   ├── RiskCalculator.tsx
│   │   ├── Journal.tsx
│   │   └── Settings.tsx
│   ├── charts/
│   │   └── TVChart.tsx       # TradingView Lightweight Charts wrapper
│   ├── ai/
│   │   ├── AnalysisCard.tsx  # Shows AI recommendation
│   │   └── Chatbot.tsx       # Floating chat panel
│   └── shared/
│       ├── StatCard.tsx
│       ├── TradeRow.tsx
│       └── SignalRow.tsx
├── lib/
│   ├── yahoo-finance.ts      # OHLCV + quote fetching
│   ├── indicators.ts         # Technical indicator calculations
│   ├── pattern-detector.ts   # H&S, double bottom etc from real data
│   └── format.ts             # Indian number formatting (₹1,24,500)
└── convex/
    ├── quotes.ts             # Real-time quote actions
    ├── analysis.ts           # AI analysis actions (Claude API)
    ├── news.ts               # News fetch + cache
    ├── watchlist.ts          # User watchlist CRUD
    └── journal.ts            # Trade journal CRUD
```

---

## 7. Build Phases

### Phase 1 — Foundation (Start Here)
- [ ] Create `/src/panels/india-trade-iq/` directory in World Monitor
- [ ] Build Sidebar + Topbar with live ticker (Yahoo Finance quotes)
- [ ] Build PageRouter (client-side, no full page reload)
- [ ] Port design tokens from HTML prototype (colors, fonts, spacing)
- [ ] Overview page shell with stat cards (real Nifty, Sensex, Bank Nifty data)
- **Deliverable:** Live dashboard opening in World Monitor with real index prices

### Phase 2 — Charts
- [ ] Install TradingView Lightweight Charts (`npm i lightweight-charts`)
- [ ] Build `TVChart.tsx` component
- [ ] Fetch real OHLCV from Yahoo Finance via Convex HTTP action
- [ ] Timeframe buttons (1W/1M/3M/1Y) trigger new data fetch
- [ ] Stock detail page uses real chart
- **Deliverable:** Click RELIANCE → see real NSE price chart with candlesticks

### Phase 3 — AI Analysis Engine
- [ ] Build indicator calculations in `indicators.ts`
- [ ] Build pattern detector in `pattern-detector.ts`
- [ ] Build Claude API action in Convex (`analysis.ts`)
- [ ] Build `AnalysisCard.tsx` — shows BUY/SELL/HOLD with reasoning
- [ ] Wire stock detail page: click → fetch data → run AI → show recommendation
- **Deliverable:** Click any stock → get real AI analysis with entry/SL/target

### Phase 4 — Trade Ideas Page
- [ ] Convex scheduled job: run AI analysis on top 20 NSE stocks daily at 9am
- [ ] Store results in Convex DB
- [ ] Trade Ideas page shows real recommendations with confidence scores
- [ ] Filter by Buy/Sell/Hold
- **Deliverable:** Open app → see today's real trade ideas generated by AI

### Phase 5 — Chatbot
- [ ] Build floating chat panel component
- [ ] Rule-based layer: answers questions from live data
- [ ] Claude API fallback for complex queries
- [ ] Suggested prompts on open
- [ ] "Open stock detail →" action button in responses
- **Deliverable:** Ask "Should I buy HDFC Bank?" → get real AI answer

### Phase 6 — Intelligence Page
- [ ] Real FII/DII data (NSE scraping via Convex job)
- [ ] Real global signals (Crude, DXY, Nifty from Yahoo Finance)
- [ ] News sentiment analysis via Claude API on fetched news
- [ ] Sector performance from Yahoo Finance sector ETFs
- **Deliverable:** Real global macro intelligence panel

### Phase 7 — Watchlist, Portfolio, Journal
- [ ] Watchlist: user-saved stocks from Convex DB, live prices
- [ ] Portfolio: manual entry (broker sync is Phase 10)
- [ ] Journal: trade logging to Convex DB
- **Deliverable:** Personal trading data persisted across sessions

### Phase 8 — IPO + F&O
- [ ] Real IPO data (scraped)
- [ ] Real options chain from NSE API
- [ ] PCR, Max Pain calculated from real OI data
- **Deliverable:** Real F&O and IPO data

### Phase 9 — Risk Calculator (real data)
- [ ] Pre-fill entry/SL from AI recommendation
- [ ] Use real current price as default entry
- [ ] Calculate position sizing live
- **Deliverable:** Risk calc pre-populated from AI analysis

### Phase 10 — Broker Integration (future)
- [ ] Upstox OAuth flow
- [ ] Zerodha Kite Connect
- [ ] Angel One SmartAPI
- [ ] Auto-sync portfolio

---

## 8. Cost Estimate (Monthly)

| Service | Cost | Notes |
|---|---|---|
| Yahoo Finance | $0 | Unofficial, no key needed |
| Claude API (Haiku) | ~$5–15 | ~1000 analysis requests/month |
| Claude API (Sonnet) | ~$5–20 | Deeper analyses, chatbot |
| NewsAPI | $0 | Free tier (100/day dev) or RSS feeds |
| Convex | $0 | Free tier (1M calls/month) |
| Vercel | $0 | Already paid/hobby |
| TradingView LW Charts | $0 | Open source |
| **Total** | **~$10–35/month** | Scales with usage |

---

## 9. Key Decisions Made

1. **No separate React app** — built inside World Monitor as a panel
2. **Preact + Convex** — use what's already there
3. **Yahoo Finance** — primary data source (free, reliable for India)
4. **TradingView Lightweight Charts** — real candlestick charts, not SVGs
5. **Claude API** — AI engine for analysis and chatbot
6. **Pattern detection is algorithmic** — calculated from real OHLCV, never drawn
7. **Broker integration is Phase 10** — not a blocker for useful functionality
8. **Convex scheduled jobs** — handle data fetching, news parsing, daily analysis runs
9. **AI recommendations are educational** — always show risks and reasoning, never just "buy"

---

## 10. What the User Sees (First Launch - Phase 1+2+3 complete)

1. Opens World Monitor → clicks IndiaTradeIQ panel
2. Topbar shows live: Nifty 24,312 (+1.2%), Sensex, Bank Nifty, Crude, USD/INR
3. Overview shows real stat cards: live Nifty, real portfolio value (manual)
4. Clicks "RELIANCE" in Trade Ideas → real NSE candlestick chart loads
5. Chart shows actual price history with volume
6. Timeframe buttons (1W/1M/3M/1Y) work
7. AI analysis panel loads: "SELL — Head & Shoulders forming. Entry ₹2,847, SL ₹2,895, Target ₹2,640. RSI falling from 68→54. Crude up 2.4% is margin headwind. Risk: 82% confidence."

**That is the minimum viable product.**

---

## 11. Files to Reference

- HTML prototype (UI reference only): `.superpowers/brainstorm/53164-1774572765/dashboard-pro-v2.html`
- World Monitor main entry: `/src/` (Preact + Vite)
- Convex backend: `/convex/`
- Shared data (stocks): `/shared/`
- This document: `/docs/india-trade-iq-plan.md`
