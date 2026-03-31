# India Trading Copilot Plan

## Goal

Refocus this repository from a broad world-monitoring product into an India-market trading copilot that:

- watches worldwide news and macro developments,
- translates them into Indian market implications,
- suggests trades during live market sessions,
- helps users manage their own portfolio and watchlist decisions,
- avoids unrelated product surface that does not improve Indian trading decisions.

This should become a trading decision system first, and a world map second.

## Product Positioning

The right first version is not "AI trades fully autonomously."

The right first version is:

1. `Observe`
   Ingest world news, macro data, and Indian market data.
2. `Interpret`
   Score relevance for Indian indices, sectors, and watchlist symbols.
3. `Recommend`
   Produce structured trade ideas with entry, stop, target, time horizon, and confidence.
4. `Guide`
   Present buy, hold, trim, add, and wait guidance clearly inside the platform.
5. `Review`
   Help the user reassess positions and missed trades during and after the session.

This first version should remain an advisory platform, not an execution platform.

## End-User Preview Readiness

The fastest credible end-user preview should happen in phases:

1. `Preview build`
   A working local build with India market pulse, market regime, intraday scanner, portfolio guidance, and decision board.
2. `Trader alpha`
   A cleaned-up version with stronger intraday structure, clearer watchlist workflows, and better explanation quality.
3. `Decision platform beta`
   A daily-usable version with journaling, alerting, and post-trade feedback loops.

Right now the product is moving from `preview build` toward `trader alpha`.

To make it feel like something an end user can really try, we still need:

- a stable local/dev build path
- a more opinionated home screen layout
- manual watchlist editing
- cleaner explanation hierarchy
- alerting for important market triggers
- a session recap / trade journal loop

## Why This Repo Is A Good Starting Point

The repo already contains the right primitives:

- finance variant support in `src/config/panels.ts`
- news ingestion and feed digesting in `server/worldmonitor/news/v1/list-feed-digest.ts`
- market analysis in `server/worldmonitor/market/v1/analyze-stock.ts`
- advisory workflow scaffolding in `src/services/trade-ideas.ts` and `src/services/portfolio-advisor.ts`
- variant-aware UI and panel system in `src/App.ts`

That means we should specialize the existing finance path instead of trying to preserve the full multi-theme product.

## What To Remove Or Deprioritize

These areas should be hidden from the main product unless they directly improve Indian trading decisions:

- military/conflict dashboards
- webcams
- happy/positive news mode
- commodity-only variant
- broad startup/tech-only surfaces
- world-clock and ambient panels
- non-trading desktop packaging work
- unrelated geo layers that do not materially affect Indian market decisions

Keep only what helps answer:

- What matters for NSE/BSE today?
- Which Indian sectors or symbols are affected?
- What action should the trader take now?

## Target User Experience

### Main screen

The home screen should become a trading cockpit with:

- `Market Pulse`
  Nifty 50, Bank Nifty, Sensex, India VIX, GIFT Nifty, USDINR, Brent, Gold, key global indices.
- `Global To India Impact`
  Live worldwide headlines ranked by likely impact on Indian markets.
- `Sector Heat`
  Banking, IT, Pharma, Energy, Auto, Metals, FMCG, Realty, Defence, Capital Goods.
- `Watchlist`
  User-selected Indian stocks and indices.
- `Trade Ideas`
  Structured long/short/wait recommendations with reasons and risk.
- `Portfolio`
  Manual holdings with guidance on hold, add, trim, or reduce risk.

### Live session workflow

During market hours, the system should do this continuously:

1. ingest headline,
2. classify event type,
3. map it to impacted Indian sectors/symbols,
4. validate with live price/volume/market breadth,
5. produce either:
   - `trade candidate`,
   - `watch only`,
   - `ignore`.

The LLM should not freewheel. It should fill a structured decision template.

## Intraday Structure Layer

The scanner should not score ideas from news and daily trend alone. It also needs session structure:

- opening-range breakout / breakdown
- above or below VWAP
- prior-day high reclaim
- prior-day low loss
- relative strength versus Nifty during the session
- regime-aware filters for trend day vs choppy day vs high-volatility day

This should drive whether the platform says:

- `trade now`
- `watch for confirmation`
- `avoid`

## Recommended Modes

### Mode 1: Advisory

No order placement.

The app only suggests:

- symbol
- side
- thesis
- urgency
- entry zone
- stop loss
- target
- invalidation reason
- position size suggestion

This is the safest and best first production mode.

### Mode 2: Portfolio Coaching

The app uses the user's manually entered holdings to guide:

- when to hold,
- when to add carefully,
- when to trim gains,
- when to reduce risk.

This should be the next focus after the core advisory mode.

## Manual Portfolio Guidance Design

### What we need

Use manual user-entered holdings as the portfolio layer:

- symbol
- quantity
- average price
- horizon
- conviction

### Guidance flow

1. User enters current holdings.
2. The app matches them against live India market pulse and trade ideas.
3. The app outputs:
   - hold,
   - add on strength,
   - trim,
   - reduce risk,
   - wait.
4. The app highlights the next review trigger for each holding.

The portfolio layer should eventually distinguish between:

- intraday holdings that need tighter structure and VWAP awareness
- swing holdings that need daily support/resistance and sector context
- long-term holdings that need thesis review and staged profit/risk actions

## Intelligence Layer For Indian Trading

The core value is not raw news. The core value is impact translation.

### New pipeline

`world event -> event classification -> India relevance -> sector impact -> symbol impact -> trade setup`

### Event categories that matter

- oil and gas shocks
- USD and rates
- US Fed / ECB / BOJ surprises
- China demand or stimulus
- war or shipping disruptions affecting crude or logistics
- semiconductor restrictions
- pharma regulation
- metals and mining supply shocks
- INR-sensitive macro events
- domestic policy, RBI, budget, inflation, IIP, PMI
- block deals, management changes, earnings, guidance

### Output schema

Each candidate should be structured like:

- `headline`
- `event_type`
- `geography`
- `india_relevance_score`
- `affected_sectors`
- `affected_symbols`
- `expected_direction`
- `time_horizon`
- `confidence`
- `evidence`
- `tradeable_now`
- `why_not_trade`

This is better than free-form summaries.

## Suggested Next Additions

To make the platform more versatile and dynamic, the highest-value additions are:

- editable watchlists with sector grouping
- alerting for breakout, breakdown, VWAP reclaim, and risk-off conditions
- trade journal with entry, exit, mistake tags, and review notes
- outcome tracking to measure which signal types actually work
- sector rotation board for Indian market leadership changes
- event calendar for RBI, inflation, earnings, and macro data
- stronger stop-loss and target logic from recent candle structure
- user preference modes: conservative, balanced, aggressive

## Indian Market Specialization

The current repo looks global-first. We should make it India-first.

### Core market universe

Start with:

- Nifty 50
- Bank Nifty
- Sensex
- India VIX
- GIFT Nifty
- USDINR
- Brent crude
- Gold
- top 8 to 12 sector leaders
- user watchlist stocks

### Suggested sector starter set

- HDFC Bank
- ICICI Bank
- SBI
- Reliance
- TCS
- Infosys
- Larsen & Toubro
- Sun Pharma
- Tata Motors
- Bharti Airtel
- Tata Steel
- Power Grid

### Session-aware behavior

The app should behave differently by time in IST:

- `08:00-09:00`
  Overnight digest and pre-open plan.
- `09:00-09:15`
  Gap/opening volatility mode.
- `09:15-11:00`
  Trend confirmation mode.
- `11:00-14:00`
  Lower-conviction, event-driven mode.
- `14:00-15:30`
  Closing momentum and hedge mode.
- `After close`
  Review, journaling, and next-day prep.

## Smart Guardrails

This part matters more than the model.

### Mandatory hard controls

- per-trade max risk in rupees
- max daily realized plus unrealized loss
- max number of orders per day
- max slippage threshold
- block list for illiquid symbols
- block list for result days if desired
- order cooldown after loss streak
- no duplicate entries within cooldown window
- no market order unless explicitly allowed
- stop placing trades if data confidence is low

### Mandatory logging

Log every step:

- headline received
- classification result
- trade intent
- rule pass/fail
- approval event
- fill status
- exit reason

This is non-negotiable if the app ever places orders.

## Proposed Repo Restructure

### Keep

- finance variant foundations
- news ingestion pipeline
- market analysis services
- panel/layout system
- API/server split

### Add

- `trading/*` domain for signals, risk, execution, journaling
- India-specific feeds and symbol metadata
- session clock and market-state service

### Phase out from primary UI

- full variant navigation
- happy variant
- commodity variant
- most geopolitical map-first surfaces
- non-India-first content categories

## Recommended Phased Build

### Phase 1: India Trading Advisory

Build first:

- India-only finance dashboard
- global-news-to-India relevance scoring
- manual portfolio input
- portfolio guidance cards
- trade recommendation cards
- no execution

Success means the app gives useful intraday suggestions without touching the account.

### Phase 2: Assisted Execution

Add:

- better portfolio heuristics
- decision explanations per holding
- alerting on trigger levels
- session-aware portfolio review

## Practical Recommendation

For a personal system, the smartest path is:

- keep the best parts of this repo's finance and news stack,
- strip the UI to India trading essentials,
- use the AI as a copilot, not a free agent,
- make portfolio guidance and decision quality the product center.

That gives you something actually usable instead of something flashy but dangerous.

## Implementation Priority In This Repo

If we continue building this repo toward that goal, the next implementation order should be:

1. create an `india-trading` product mode from the current finance variant,
2. hide unrelated panels and layers,
3. add India watchlist and sector mapping,
4. add structured trade recommendation engine,
5. add manual portfolio guidance,
6. add journaling and review loops.
- SEBI circular on safer retail algo participation dated February 4, 2025:
  https://www.sebi.gov.in/legal/circulars/feb-2025/safer-participation-of-retail-investors-in-algorithmic-trading_91614.html
- SEBI implementation timeline extension dated September 30, 2025:
  https://www.sebi.gov.in/legal/circulars/sep-2025/extension-of-timeline-for-implementation-of-sebi-circular-dated-february-04-2025-on-safer-participation-of-retail-investors-in-algorithmic-trading-_96979.html
- NSE retail algo / decision support framework page:
  https://www.nseindia.com/trade/platform-services-non-neat-decision-support-tools-algorithm-trading
