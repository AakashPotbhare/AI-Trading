# India Trading Intelligence Platform — Design Spec
**Date:** 2026-03-27
**Status:** Approved (v2 — post-review)
**Project:** Standalone web app, deployed on Vercel at its own URL

---

## 1. What We're Building

A standalone AI-powered trading intelligence platform focused entirely on the **Indian stock market (NSE/BSE)**. The app surfaces actionable insights — not raw data — for every type of market decision: swing trades, F&O positions, IPO applications, and long-term investments.

World Monitor runs silently in the background as an intelligence engine. The user never sees the World Monitor dashboard. They only see clean, structured insights derived from it.

**Core value proposition:** You open the app and immediately know — what to buy, what to sell, what IPOs are worth applying for, what global events are about to move your portfolio, and why. Everything is explained, nothing is a black box.

**Target user:** Single user (personal trading tool). No automated execution — insights only, user makes the final call.

---

## 2. Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    IndiaTradeIQ (Standalone App)             │
│  React 18 + TypeScript + Vite · Deployed on Vercel Pro      │
│  Auth: Clerk (single-user email login)                       │
└────────────────────────┬────────────────────────────────────┘
                         │
        ┌────────────────┼────────────────┐
        │                │                │
┌───────▼──────┐  ┌──────▼──────┐  ┌─────▼────────┐
│  Vercel Edge │  │  Upstash    │  │  Convex DB   │
│  Functions   │  │  Redis +    │  │  watchlist,  │
│  (data reads)│  │  Queue      │  │  journal,    │
│              │  │  (bg jobs)  │  │  token store │
└───────┬──────┘  └─────────────┘  └──────────────┘
        │
        ├── Upstox API v3 (live prices, options chain, portfolio, history)
        ├── NSE unofficial web endpoints (IPO listings, corporate events)
        ├── GMP Scraper — Chittorgarh + InvestorGain (dual source)
        ├── Tickertape API (fundamental data — P/E, ROE, margins)
        ├── NSE Holiday Calendar API
        ├── World Monitor Edge Functions (global intelligence)
        ├── Economic Times / Mint RSS (India market news)
        └── Claude API (agent reasoning: Haiku for scoring, Sonnet for deep analysis)
```

---

## 3. Tech Stack

| Layer | Technology | Reason |
|-------|-----------|--------|
| Frontend | React 18 + TypeScript + Vite | Fast, type-safe |
| Styling | Tailwind CSS + CSS custom properties | Dark/light theming |
| Charts | TradingView Lightweight Charts | Professional OHLCV, free |
| Deployment | **Vercel Pro** ($20/month) | 60s Edge Function timeout needed for agents |
| Cache + Queue | Upstash Redis + Upstash QStash | Agent result caching + background job queue |
| Database | Convex | Watchlist, journal, Upstox token storage, settings |
| Auth | Clerk (single user, email login) | Protects portfolio data on public URL |
| AI Engine | Claude Haiku (scoring) + Sonnet (IPO/deep analysis) | Cost-optimised |
| Broker | Upstox API v3 | Live prices, options chain, portfolio sync |
| PDF Parsing | pdf-parse (npm) | DRHP extraction for IPO Agent |

---

## 4. Authentication & Access

**Single-user. Deployed to a private Vercel URL. Protected by Clerk.**

- User logs in with their email (one approved email in Clerk settings)
- All API routes are middleware-protected — no Upstox/portfolio data exposed without auth
- Upstox daily access token stored encrypted in Convex (not localStorage, not env vars)
- Session persists across browser restarts; token is re-verified on each page load

### Upstox Daily Token Renewal (Critical)
Upstox access tokens expire at midnight IST every day. Solution:

1. At 7:50 AM IST, a **Vercel Cron job** (via QStash) checks token freshness in Convex
2. If token is stale (> 23h old), push a browser notification: "Upstox token expired — re-authenticate"
3. User clicks a banner in the app → Upstox OAuth redirect → new token stored in Convex
4. All agents wait for a valid token before running; they show "Token expired — click to re-auth" if token is absent
5. Token stored as: `{ access_token, generated_at_ist, expires_at_midnight_ist }`

---

## 5. Agent Swarm (8 Agents)

All agents run as **background jobs via Upstash QStash** (not synchronous Edge Functions) to avoid Vercel's 10s timeout. Edge Functions are used only for real-time data reads (live price, portfolio snapshot). Agent results are stored in Redis and read by the frontend.

### Agent 1 — Market Intelligence Agent
**Input:** World Monitor Edge Function endpoints (see Section 11 for contract)
**Output:** `{ signals: [{ event, impact_sectors, direction, confidence, summary }] }`
**Examples:**
- `{ event: "Crude +2.4%", impact_sectors: ["Energy"], direction: "bullish", affected_stocks: ["RELIANCE","ONGC"], summary: "..." }`
- `{ event: "Fed hawkish", impact_sectors: ["Banking"], direction: "bearish", summary: "FII outflow risk" }`

**Cadence:** Every 15 minutes during market hours (9:15–15:30 IST, NSE trading days only)
**Cache TTL:** 15 minutes

---

### Agent 2 — Technical Analysis Agent
**Input:** Upstox OHLCV historical (1y daily + 3-month intraday 15-min, max 2 req/sec)
**Output:**
```json
{
  "score": 0-100,
  "trend": "up/down/sideways",
  "chart_pattern": { "name": string, "type": "reversal/continuation", "reliability": "high/medium/low", "completion": "forming/confirmed/broken" },
  "candlestick_patterns": [{ "name": string, "candles": number, "signal": "bullish/bearish", "at": "support/resistance/midrange" }],
  "indicators": { "rsi": number, "macd_signal": "bullish/bearish/neutral", "bb_position": "upper/middle/lower/squeeze", "ma50_vs_price": "above/below", "ma200_vs_price": "above/below", "golden_cross": boolean, "death_cross": boolean },
  "support_levels": [₹, ₹, ₹],
  "resistance_levels": [₹, ₹, ₹],
  "volume_signal": "confirming/diverging/neutral",
  "narrative": "plain-English 2-sentence summary",
  "confidence": "high/medium/low"
}
```

**Chart Pattern Detection (computed algorithmically from OHLCV, then interpreted by Claude):**

*Reversal Patterns — signal trend is ending:*
- **Head & Shoulders** — three peaks, middle highest; neckline break = entry; measured target = neckline − head height
- **Inverse Head & Shoulders** — bullish reversal mirror; neckline breakout = strong buy
- **Double Top (M pattern)** — two equal highs with pullback; confirmed on second peak rejection
- **Double Bottom (W pattern)** — two equal lows; confirmed on breakout above middle high
- **Triple Top / Triple Bottom** — stronger version of double top/bottom
- **Rising Wedge** — narrowing highs+lows tilted up; bearish reversal signal
- **Falling Wedge** — narrowing highs+lows tilted down; bullish reversal signal
- **Rounding Bottom (Saucer)** — slow U-shaped recovery; long-term bullish

*Continuation Patterns — signal trend is pausing, will resume:*
- **Bull Flag / Bear Flag** — sharp move + rectangular consolidation; breakout in original direction
- **Bull Pennant / Bear Pennant** — sharp move + symmetrical triangle consolidation
- **Ascending Triangle** — flat top + rising lows; bullish breakout expected
- **Descending Triangle** — flat bottom + falling highs; bearish breakdown expected
- **Symmetrical Triangle** — converging highs/lows; breakout direction = trend confirmation
- **Cup & Handle** — U-shaped recovery + small pullback handle; bullish continuation
- **Rectangle / Trading Range** — horizontal S/R channels; play breakout direction

*Candlestick Patterns (single and multi-candle):*
- Bullish: Hammer, Inverted Hammer, Bullish Engulfing, Morning Star, Piercing Line, Three White Soldiers, Bullish Harami, Dragonfly Doji at support
- Bearish: Hanging Man, Shooting Star, Bearish Engulfing, Evening Star, Dark Cloud Cover, Three Black Crows, Bearish Harami, Gravestone Doji at resistance
- Neutral/indecision: Doji, Spinning Top, Long-legged Doji

**Detection Method:**
1. Algorithmic detection using OHLCV data (peak/trough identification, swing high/low tagging, volume confirmation checks)
2. Claude Haiku interprets detected patterns, applies context (where in trend? at what S/R level? volume confirming?), assigns reliability rating
3. Pattern only reported if algorithmic detection + Claude interpretation agree

**Chart Display (UI):**
- TradingView Lightweight Chart rendered per stock (candlestick view, OHLCV)
- Detected pattern overlaid with annotation lines (neckline, target, stop zone)
- Support/resistance levels drawn as horizontal lines
- Active pattern highlighted with shaded region
- Indicators shown as separate panes below main chart (RSI, MACD, Volume)
- Timeframe switcher: 1D · 1W · 1M · 3M · 1Y

**Cadence:** 8:00 AM IST batch for all watchlist stocks + on-demand
**Rate limiting:** Request queue, max 2 OHLCV calls/sec (Upstox free tier limit)
**Cache TTL:** 4 hours (intraday re-run at 12:00 PM IST)

---

### Agent 3 — Fundamental Analysis Agent
**Input:** Tickertape API (primary) + NSE corporate filings (secondary)
**Output:** `{ score: 0-100, valuation: "cheap/fair/expensive", pe: number, roe: number, debt_equity: number, revenue_growth: string, flags: string[], verdict: string }`
**Note:** Screener.in replaced with Tickertape (accessible API, no ToS blocking issues)

**Cadence:** Weekly Sunday night refresh for all watchlist stocks
**Cache TTL:** 7 days

---

### Agent 4 — IPO Intelligence Agent
**Input:**
1. NSE unofficial endpoint `/api/allIpo` (session cookie + User-Agent required)
2. Fallback: BSE IPO listing page if NSE endpoint fails
3. GMP from Chittorgarh (primary) + InvestorGain (fallback, automatic rotation)
4. Subscription status from NSE `allIpo` response
5. DRHP PDF: downloaded from SEBI/NSE/BSE, parsed via `pdf-parse`, first 50 pages fed to Sonnet

**Output:** `{ name, sector, issue_price, gmp, gmp_pct, open_date, close_date, subscription, listing_gain_estimate: { low, mid, high }, verdict: "APPLY/AVOID/NEUTRAL", confidence: 0-100, reasoning, risks }`

**DRHP analysis flow:**
- Download DRHP PDF → extract text from pages 1–50 (business overview + financials)
- Feed extracted text to Sonnet with the Fundamental Analysis knowledge base as system prompt
- Output: business summary, peer PE comparison, red flags

**Cadence:** Daily 7:00 AM IST check for new/active IPOs
**Cache TTL:** 1 hour (subscription status updates frequently on open days)

---

### Agent 5 — F&O Intelligence Agent
**Input:** Upstox options chain API (all strikes, OI, IV, bid/ask, lot size per instrument)
**Output:** `{ pcr: number, pcr_interpretation: string, max_pain: ₹, iv: number, iv_percentile: number, unusual_oi: [{ strike, type, oi_change, significance }], suggested_strategy: string, lot_size: number }`

**PCR Interpretation (contrarian):**
- PCR > 1.2: Excessive put buying → contrarian bullish signal (fuel for short squeeze)
- PCR 0.8–1.2: Neutral
- PCR < 0.8: Excessive call buying → contrarian bearish signal (complacency)
- All outputs labelled as "contrarian PCR interpretation" to avoid confusion

**F&O lot sizes:** Read directly from Upstox options chain API `lot_size` field. All position size recommendations in Agent 8 reference lot size for F&O positions.

**Cadence:** Every 5 minutes during market hours for tracked stocks
**Cache TTL:** 5 minutes

---

### Agent 6 — News & Sentiment Agent
**Input:** Economic Times RSS, Mint RSS, World Monitor news clusters (India-tagged)
**Output:** `{ sentiment: "positive/negative/neutral", score: -100 to +100, items: [{ headline, source, impact_stocks, importance: "high/medium/low" }] }`
**Filters:** Only items with direct price relevance (earnings, policy, management, order wins, regulatory)

**Cadence:** Every 10 minutes during market hours
**Cache TTL:** 10 minutes

---

### Agent 7 — Risk Manager Agent
**Input:** Live portfolio from Upstox API + user-logged stop losses from Convex
**Output:** `{ portfolio_health: 0-100, alerts: [{ stock, type, message, urgency }], concentration_risk: string[], drawdown_from_peak: pct }`

**Stop loss handling:**
- User manually logs their SL when entering a trade (stored in Convex per position)
- Agent checks current price vs. logged SL every 60 seconds
- If current price approaches within 2% of SL → alert "SL approaching for {stock}"
- If SL breached → push notification + banner alert "STOP LOSS BREACHED — {stock}"
- For positions without a logged SL → Agent infers from technical support level (Agent 2 output)

**Portfolio rules enforced:**
- Max 2% portfolio risk per trade
- No single sector > 35% of portfolio
- Cash reserve warning if < 20% of portfolio in cash
- Drawdown > 10% from peak → "Consider reducing exposure" alert

**T+1 Settlement:** Portfolio page shows three separate figures:
- Unrealised P&L (current holdings at live price)
- Realised P&L today (closed trades, funds available T+1)
- Cash available now (settled funds only, not T+1 pending)

**Cadence:** 60-second polling during market hours via QStash recurring job
**Cache TTL:** 60 seconds

---

### Agent 8 — Decision Synthesizer
**Input:** Outputs from Agents 1–7 per stock
**Output:** `{ action: "STRONG_BUY/BUY/HOLD/SELL/STRONG_SELL", confidence: 0-100, entry: ₹, stop_loss: ₹, target: ₹, position_size_inr: ₹, lot_size?: number, reasoning: string, key_risks: string[], agent_breakdown: {...} }`

**Weights:**
- Technical: 35%
- Fundamental: 35%
- Sentiment: 20%
- Global macro: 10%

**F&O vs. equity:** If request is for F&O position, position size output uses lot sizes and references options strategy from Agent 5. If equity, outputs share quantity based on 2% risk rule.

**Cadence:** On-demand (user clicks a stock) + 8:30 AM IST batch for watchlist
**Cache TTL:** 30 minutes

---

## 6. App Pages & UI

### Navigation (Left Sidebar, 220px)
```
IndiaTradeIQ                    [🌙/☀️ toggle in topbar]
─── Main ────────────────
 ⬛  Overview
 💡  Trade Ideas        [4]
 🌏  Intelligence       [2]
─── My Trading ──────────
 📁  Portfolio
 📋  Watchlist
 📈  Journal
 🚀  IPO Tracker
 📊  F&O Analysis
─── Tools ───────────────
 🧮  Risk Calculator
 ⚙️  Settings
```

---

### Page: Overview
1. Alert banner — most urgent signal (SL breach, major global event, new IPO)
2. Market stat cards — Nifty 50, Portfolio value, Active trade ideas count, Global risk level
3. Sector heatmap — 8 sectors green/red by day performance
4. Top 3 trade ideas — highest confidence from watchlist
5. Global signals feed — 4 most relevant World Monitor signals
6. Portfolio snapshot — holdings with today's P&L

**Staleness indicators:** Each data card shows "Updated X min ago". If data is > 30 min stale, card shows ⚠️ and grey border.

---

### Page: Trade Ideas
- Full table of AI recommendations for all watchlist stocks
- Columns: Stock · Action · Confidence · Pattern Detected · Entry · SL · Target · R:R · Why
- **Click any row** → slide-open detail panel showing:
  - TradingView Lightweight Chart (candlestick, 3-month daily view by default)
  - Detected chart pattern annotated on the chart (neckline, measured target, stop zone)
  - Detected candlestick patterns flagged at specific candles
  - Support/resistance lines drawn
  - RSI, MACD, Volume panes below the chart
  - Full agent breakdown (tech score, fundamental score, sentiment, macro)
  - Plain-English explanation: "Head & Shoulders confirmed on 15 March — neckline at ₹2,780 broken. Target ₹2,640. Stop above right shoulder at ₹2,860."
- Timeframe switcher on chart: 1D · 1W · 1M · 3M · 1Y
- Filters: BUY only / F&O only / High confidence (>75%) / Pattern confirmed only

---

### Page: Intelligence
- Two-column layout: Global Event (left) → India Market Impact (right)
- Categories: Macro · Geopolitical · Commodity · Currency · Sector
- Sourced from World Monitor, translated into market-actionable language

---

### Page: Portfolio
- Live Upstox holdings with real-time price
- Three P&L rows: Unrealised · Realised today · Cash available (T+1 separated)
- Per-holding: Agent 8 recommendation for existing position (Add / Hold / Trim / Exit)
- Sector allocation donut chart
- Drawdown from peak indicator

---

### Page: Watchlist
- Default seed: Nifty 50 stocks (pre-loaded, user can remove)
- User can add any NSE-listed stock by ticker
- Per stock row: Live price · Day change · Technical score · **Pattern detected** (e.g. "Bull Flag forming") · Agent 8 recommendation
- Click any stock → mini chart popup (7-day candlestick with detected pattern annotated)
- Alert settings per stock: price alerts, score threshold alerts, pattern confirmation alerts ("alert me when H&S neckline breaks for WIPRO")
- Watchlist drives which stocks Agents 2, 3, 6, 8 process in batch runs

---

### Page: IPO Tracker
- Table: Company · Sector · Issue Price · GMP · GMP% · Open · Close · Subscription · Verdict
- Click row → full IPO Intelligence Agent output:
  - Business summary (from DRHP)
  - Valuation vs peers
  - Predicted listing gain range
  - Subscription breakdown (QIB/HNI/Retail)
  - Risks
  - Recommendation: APPLY / AVOID / NEUTRAL + confidence %

---

### Page: F&O Analysis
1. Index snapshot — Nifty/BankNifty PCR, Max Pain, IV percentile
2. Per-stock options view — OI heatmap across strikes (calls blue, puts orange)
3. Unusual OI buildup — ranked by deviation from 5-day average OI
4. Suggested strategies — based on IV and trend

---

### Page: Journal
- Auto-populated from Upstox trade history API (completed trades)
- Per trade: Date · Stock · Action · Entry · Exit · P&L · Duration
- Manual notes field per trade (stored in Convex)
- Monthly summary: Win rate, average winner, average loser, best/worst trade
- AI post-trade analysis: "This trade was closed at a loss because [sentiment shifted 2h before exit]"

---

### Page: Risk Calculator
- Inputs: Portfolio size (auto-filled from Upstox) · Entry price · Stop loss · Risk %
- Output: Share quantity · Position value · Max loss ₹ · R:R ratio at target
- F&O mode: switches to lot-size-aware calculation

---

### Page: Settings
- Upstox token status + manual re-auth button
- Claude API key entry
- World Monitor endpoint configuration
- Notification preferences (email/browser push)
- Default risk % per trade
- Watchlist management

---

## 7. Data Flow

```
NSE Market Holiday Check (on every cron trigger)
  → Fetch NSE holiday list for current year
  → If today is a holiday → skip all market-hours agents
  → Cache holiday list in Redis, refresh monthly

07:50 AM IST — Token Check Cron
  → Check Upstox token freshness in Convex
  → If stale → push "re-auth needed" notification

08:00 AM IST — Pre-Market Batch
  → Technical Agent: run on all watchlist stocks (rate-limited to 2/sec OHLCV)
  → Fundamental Agent: run only if cache > 7 days old
  → IPO Agent: check NSE/BSE for new IPOs, update GMP
  → News Agent: scan overnight news

08:30 AM IST — Decision Synthesis Batch
  → Decision Synthesizer runs for all watchlist stocks
  → Trade Ideas page populated
  → Overview page updated

09:15 AM IST — Market Open
  → F&O Agent: starts 5-min QStash recurring job
  → Risk Manager: starts 60-sec QStash recurring job
  → Market Intelligence Agent: starts 15-min QStash recurring job

Every 10 min (market hours)
  → News Agent runs

Every 15 min (market hours)
  → World Monitor signals refreshed
  → Alert banner updated

03:30 PM IST — Market Close
  → All recurring QStash jobs cancelled
  → Daily summary generated for Journal
  → Risk Manager calculates end-of-day P&L and drawdown

On demand (user clicks a stock)
  → Full agent swarm triggered via QStash (non-blocking)
  → Frontend polls Redis every 3 seconds for result
  → Shows "Analysing..." spinner until result ready (typically 8–15 seconds)
  → Result cached 30 min
```

---

## 8. Error States & Staleness

Every data card in the UI shows:
- ✅ "Updated 3 min ago" — fresh (< 30 min)
- ⚠️ "Updated 47 min ago" — stale (30–120 min), grey border
- ❌ "Data unavailable" — agent failed, red border, last known value shown with strikethrough

**Per-agent failure handling:**

| Agent | Failure Mode | User Experience |
|-------|-------------|----------------|
| Upstox token expired | All agents degrade | Full-page banner: "Re-authenticate Upstox" |
| Technical Agent fails | Score shown as "—" | Tooltip: "Technical data unavailable" |
| Fundamental Agent fails | Score shown as "—" | Falls back to last cached value |
| NSE endpoint fails (IPO) | Falls back to BSE endpoint | Silent fallback, no user impact |
| GMP scrape fails (Chittorgarh) | Tries InvestorGain | Silent fallback |
| GMP scrape fails (both) | Shows "GMP unavailable" | Yellow ⚠️ on IPO card |
| World Monitor down | Intelligence page shows cached signals | ⚠️ "Signal data may be outdated" |
| Claude API down | All recommendations paused | Banner: "AI analysis temporarily unavailable" |

---

## 9. NSE/BSE Data Source Reality

**NSE does not have a documented public API.** The system uses NSE's unofficial JSON endpoints used by their own website:
- Base: `https://www.nseindia.com/api/`
- Requires: `Cookie` header (session), `User-Agent: Mozilla/5.0`, `Referer: https://www.nseindia.com`
- Session acquired by: GET `https://www.nseindia.com` → extract set-cookie headers → reuse for subsequent API calls
- These endpoints are fragile and may change — BSE equivalents serve as fallback for IPO data

**Tickertape** (fundamental data) — provides accessible JSON endpoints, no auth required for basic data. Used as primary for Agent 3.

---

## 10. Build Phases

### Phase 1 — Foundation + Core UI (Week 1–2)
- Scaffold standalone React + Vite + TypeScript app
- Clerk authentication (single-user email login)
- Full sidebar UI (all 10 pages, placeholder content)
- Upstox OAuth + daily token renewal flow
- Live portfolio sync (Upstox API)
- Nifty/Sensex/BankNifty live ticker bar
- Watchlist page (Nifty 50 default, add/remove stocks)
- NSE market holiday calendar integration
- Deploy to Vercel Pro with custom domain

### Phase 2 — Technical + Fundamental Agents (Week 3–4)
- Upstash QStash background job infrastructure
- Technical Analysis Agent (Upstox OHLCV + Claude Haiku)
- Fundamental Analysis Agent (Tickertape + Claude Haiku)
- Trade Ideas page with per-stock scores
- Decision Synthesizer v1 (tech + fundamental only)
- Risk Calculator page (equity mode)
- Staleness indicators on all data cards

### Phase 3 — IPO Intelligence + F&O (Week 5–6)
- IPO Tracker page
- IPO Intelligence Agent (NSE + GMP + DRHP PDF parsing + Claude Sonnet)
- F&O Analysis page
- F&O Intelligence Agent (Upstox options chain + PCR + max pain)
- Risk Calculator F&O mode (lot-size aware)

### Phase 4 — Global Intelligence Integration (Week 7)
- World Monitor intelligence endpoint integration (see Section 11)
- Market Intelligence Agent
- News & Sentiment Agent (ET RSS + Mint RSS)
- Intelligence page
- Alert banner with live World Monitor signals
- Decision Synthesizer v2 (all agents weighted)

### Phase 5 — Full Polish + Journal (Week 8)
- Journal page (Upstox trade history + manual notes + AI post-trade analysis)
- Risk Manager Agent (full SL monitoring, drawdown alerts)
- Browser push notifications + email alerts
- Portfolio page T+1 settlement separation
- Mobile responsiveness
- Performance optimisation

---

## 11. World Monitor Integration Contract

IndiaTradeIQ calls these World Monitor Edge Function endpoints (read-only, no auth currently needed as World Monitor is public):

| Endpoint | Returns | Used By |
|----------|---------|---------|
| `/api/macro` | `{ signals: MacroSignal[] }` | Agent 1 |
| `/api/news?region=india` | `{ items: NewsItem[] }` | Agent 6 |
| `/api/commodity?ids=crude,gold,natgas` | `{ prices: CommodityPrice[] }` | Agent 1 |
| `/api/geopolitical?region=asia` | `{ events: GeoEvent[] }` | Agent 1 |

If World Monitor endpoints change, Agent 1 is the only affected component. All other agents use independent data sources. World Monitor is an enhancement, not a dependency — if it's down, IndiaTradeIQ degrades gracefully (Intelligence page shows "Global data unavailable").

---

## 12. External API Keys Required

| API | Cost | Used For |
|-----|------|---------|
| Upstox API v3 | Free (with demat) | Live prices, options chain, portfolio |
| Anthropic Claude API | ~$30–80/month | All AI agents |
| Vercel Pro | $20/month | 60s function timeout |
| Upstash Redis + QStash | Free tier | Caching + background jobs |
| Convex | Free tier | Persistent user data |
| Clerk | Free tier | Authentication |
| Tickertape | Free (public endpoints) | Fundamentals |
| NSE unofficial / BSE | Free | IPO, events |
| ET / Mint RSS | Free | News |

**Estimated total monthly: $50–100/month** (Vercel Pro $20 + Claude $30–80)

### Claude API Token Budget Per Agent
- Agent 1 (macro): ~500 tokens/call × 25/day = 12,500 tokens/day → ~$0.003/day
- Agent 2 (technical): ~2,000 tokens/call × 50/day = 100,000 tokens/day → ~$0.025/day (Haiku)
- Agent 3 (fundamental): ~3,000 tokens/call × 10/week = negligible
- Agent 4 (IPO): ~10,000 tokens/call (Sonnet) × 3/week → ~$0.45/week
- Agent 5 (F&O): ~1,500 tokens/call × 75/day = 112,500 → ~$0.028/day (Haiku)
- Agent 6 (news): ~800 tokens/call × 40/day = 32,000 → ~$0.008/day (Haiku)
- Agent 7 (risk): rule-based, no Claude calls
- Agent 8 (synthesizer): ~2,500 tokens/call × 50/day = 125,000 → ~$0.031/day (Haiku)
- **Total estimated: ~$2–3/day on active trading days = ~$50–70/month**

---

## 13. Out of Scope (for now)
- Automated trade execution
- Multi-user / SaaS
- US/international stocks
- Crypto
- React Native mobile app (web is responsive)
- Backtesting engine
- Social/community features
