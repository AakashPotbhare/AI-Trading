/**
 * AI Analysis Service — Phase 2
 *
 * Direct Anthropic API calls from the browser (user provides their own key).
 * Uses claude-haiku-4-5 for per-stock analysis, claude-sonnet-4-6 for morning briefing.
 * Caches all responses for 30 minutes to stay within ~$2/month budget.
 */

import type { PatternResult }           from './candlestick-patterns';
import type { PaperTrade }              from './paper-trading';
import type { IndiaMarketPulseQuote }   from './india-market-pulse';
import type { MarketRegimeSnapshot }    from './market-regime';
import type { MacroEnvironment }        from './decision-engine';

// ── API key management ────────────────────────────────────────────────────────

const KEY_STORAGE = 'wm-copilot-anthropic-key';

export function setAnthropicKey(key: string): void {
  if (key.trim()) localStorage.setItem(KEY_STORAGE, key.trim());
  else            localStorage.removeItem(KEY_STORAGE);
}

export function getAnthropicKey(): string | null {
  return localStorage.getItem(KEY_STORAGE) || null;
}

export function hasAnthropicKey(): boolean {
  const k = getAnthropicKey();
  return !!k && k.startsWith('sk-ant-');
}

// ── Response cache (30 minutes) ───────────────────────────────────────────────

const CACHE_KEY = 'wm-ai-cache';
const CACHE_TTL = 30 * 60_000;

interface CacheEntry { result: string; ts: number; }

function loadCache(): Record<string, CacheEntry> {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}'); } catch { return {}; }
}

function saveCache(c: Record<string, CacheEntry>): void {
  // Keep only entries within TTL, cap at 50 entries
  const now = Date.now();
  const clean = Object.fromEntries(
    Object.entries(c)
      .filter(([, v]) => now - v.ts < CACHE_TTL)
      .slice(-50),
  );
  localStorage.setItem(CACHE_KEY, JSON.stringify(clean));
}

function getCached(key: string): string | null {
  const c = loadCache();
  const entry = c[key];
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL) return null;
  return entry.result;
}

function setCached(key: string, result: string): void {
  const c = loadCache();
  c[key] = { result, ts: Date.now() };
  saveCache(c);
}

// ── Anthropic API call ────────────────────────────────────────────────────────

const SYSTEM_PROMPT =
  'You are an AI trading assistant for Indian retail investors. ' +
  'Respond ONLY in simple Hinglish (natural mix of Hindi and English). ' +
  'Never use complex financial jargon without a simple Hindi explanation. ' +
  'Always give a clear action: kharido / becho / ruko / hold karo. ' +
  'Keep responses under 150 words unless asked for full analysis. ' +
  'Use ₹ for rupees. Be friendly and encouraging.';

async function callClaude(
  model: string,
  userPrompt: string,
  maxTokens = 300,
): Promise<string> {
  const key = getAnthropicKey();
  if (!key) throw new Error('Anthropic API key nahi mili — Settings mein daalo');

  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key':                               key,
      'anthropic-version':                       '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
      'content-type':                            'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system:     SYSTEM_PROMPT,
      messages:   [{ role: 'user', content: userPrompt }],
    }),
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({})) as { error?: { message?: string } };
    const msg = err?.error?.message ?? resp.statusText;
    if (resp.status === 401) throw new Error('API key invalid hai — Settings mein sahi key daalo');
    if (resp.status === 429) throw new Error('API limit exceed ho gayi — thodi der baad try karo');
    throw new Error(`API error: ${msg}`);
  }

  const data = await resp.json() as { content: { type: string; text: string }[] };
  const textBlock = data.content.find(b => b.type === 'text');
  return textBlock?.text ?? '';
}

// ── Regime helper ─────────────────────────────────────────────────────────────

export function regimeFromSnapshot(snap: MarketRegimeSnapshot | null): MacroEnvironment {
  if (!snap) return 'sideways';
  if (snap.state === 'trend-up')                                  return 'bull';
  if (snap.state === 'trend-down' || snap.state === 'high-volatility') return 'bear';
  return 'sideways';
}

// ── Sentiment from recent news ────────────────────────────────────────────────

/** Coarse sentiment from news headlines in the panel store */
export function guessNewsSentiment(symbol: string): 'positive' | 'negative' | 'neutral' {
  // Look for cached news sentiment stored by news-impact or trade-ideas panels
  // Fallback to neutral if no data
  const key = `wm-news-sentiment-${symbol.replace(/\./g, '_')}`;
  const val = localStorage.getItem(key);
  if (val === 'positive' || val === 'negative') return val;
  return 'neutral';
}

/** Store sentiment so decision engine can read it */
export function storeNewsSentiment(symbol: string, sentiment: 'positive' | 'negative' | 'neutral'): void {
  localStorage.setItem(`wm-news-sentiment-${symbol.replace(/\./g, '_')}`, sentiment);
}

// ── Stock Analysis ────────────────────────────────────────────────────────────

export interface StockAnalysisParams {
  pattern:  PatternResult;
  pulse:    IndiaMarketPulseQuote[];
  regime:   MarketRegimeSnapshot | null;
  avgCost?: number;
  question?: string;          // free-text question, else default
}

export interface StockAnalysisResult {
  analysis:    string;
  fromCache:   boolean;
  sentiment:   'positive' | 'negative' | 'neutral';
}

export async function analyzeStock(params: StockAnalysisParams): Promise<StockAnalysisResult> {
  const { pattern, pulse, regime, avgCost, question } = params;

  const nifty  = pulse.find(q => q.symbol === '^NSEI');
  const usdInr = pulse.find(q => q.symbol === 'USDINR=X');
  const brent  = pulse.find(q => q.symbol === 'BZ=F');
  const vix    = pulse.find(q => q.symbol === '^INDIAVIX');

  const sym       = pattern.symbol.replace(/\.NS$|\.BO$/, '');
  const regimeTxt = regime ? `${regime.state} (${regime.posture})` : 'unknown';
  // Derive change% from last two candles if available
  const lastCandles = pattern.candles.slice(-2);
  const changePercent = lastCandles.length === 2 && lastCandles[0]!.close > 0
    ? ((lastCandles[1]!.close - lastCandles[0]!.close) / lastCandles[0]!.close) * 100
    : 0;
  const pnlTxt    = avgCost && avgCost > 0 && pattern.currentPrice > 0
    ? `Portfolio avg cost: ₹${avgCost.toFixed(0)}, P&L: ${(((pattern.currentPrice - avgCost) / avgCost) * 100).toFixed(1)}%`
    : '';

  const userQ = question ?? `Aaj ${sym} mein kya karna chahiye? Entry price, SL, aur target bhi bolo.`;

  const prompt = `Stock: ${pattern.symbol} (${sym})
Current Price: ₹${pattern.currentPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })} (${changePercent >= 0 ? '+' : ''}${changePercent.toFixed(2)}%)

Candlestick Pattern: ${pattern.pattern} — Confidence: ${pattern.confidence}
Signal: ${pattern.signal}
${pattern.atSupport ? 'At Support Level: YES ✅' : ''}${pattern.atResistance ? 'At Resistance Level: YES ⚠️' : ''}
Pattern explanation: ${pattern.explanation ?? 'N/A'}

Nifty 50: ${nifty?.price?.toFixed(0) ?? 'N/A'} (${(nifty?.change ?? 0) >= 0 ? '+' : ''}${(nifty?.change ?? 0).toFixed(2)}%)
India VIX: ${vix?.price?.toFixed(1) ?? 'N/A'}
USD/INR: ₹${usdInr?.price?.toFixed(2) ?? 'N/A'}
Brent Crude: $${brent?.price?.toFixed(1) ?? 'N/A'}
Market Regime: ${regimeTxt}
${pnlTxt}

Question: ${userQ}`;

  const cacheKey = `stock:${pattern.symbol}:${Math.floor(Date.now() / CACHE_TTL)}:${question ?? 'default'}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return { analysis: cached, fromCache: true, sentiment: extractSentiment(cached) };
  }

  const result = await callClaude('claude-haiku-4-5', prompt, 350);
  setCached(cacheKey, result);

  const sentiment = extractSentiment(result);
  storeNewsSentiment(pattern.symbol, sentiment);

  return { analysis: result, fromCache: false, sentiment };
}

function extractSentiment(text: string): 'positive' | 'negative' | 'neutral' {
  const t = text.toLowerCase();
  const bullishWords = ['kharido', 'buy', 'bullish', 'strong', 'upar', 'achha', '✅', '🟢', 'support', 'breakout'];
  const bearishWords = ['becho', 'sell', 'bearish', 'weak', 'neeche', 'avoid', '❌', '🔴', 'resistance', 'breakdown'];
  const bull = bullishWords.filter(w => t.includes(w)).length;
  const bear = bearishWords.filter(w => t.includes(w)).length;
  if (bull > bear + 1) return 'positive';
  if (bear > bull + 1) return 'negative';
  return 'neutral';
}

// ── Morning Briefing ──────────────────────────────────────────────────────────

const BRIEFING_CACHE_KEY = 'wm-ai-morning-briefing';
const BRIEFING_DATE_KEY  = 'wm-ai-briefing-date';

export interface MorningBriefingResult {
  briefing:  string;
  fromCache: boolean;
  date:      string;
}

export async function generateMorningBriefing(
  pulse: IndiaMarketPulseQuote[],
  regime: MarketRegimeSnapshot | null,
  force = false,
): Promise<MorningBriefingResult> {
  const today = new Date().toDateString();

  if (!force) {
    const savedDate    = localStorage.getItem(BRIEFING_DATE_KEY);
    const savedBriefing = localStorage.getItem(BRIEFING_CACHE_KEY);
    if (savedDate === today && savedBriefing) {
      return { briefing: savedBriefing, fromCache: true, date: today };
    }
  }

  const nifty   = pulse.find(q => q.symbol === '^NSEI');
  const bank    = pulse.find(q => q.symbol === '^NSEBANK');
  const sensex  = pulse.find(q => q.symbol === '^BSESN');
  const vix     = pulse.find(q => q.symbol === '^INDIAVIX');
  const usdInr  = pulse.find(q => q.symbol === 'USDINR=X');
  const brent   = pulse.find(q => q.symbol === 'BZ=F');
  const gold    = pulse.find(q => q.symbol === 'GC=F');

  const dateStr = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const prompt = `Aaj ki market briefing banao — date: ${dateStr}

Market Data:
- Nifty 50: ${nifty?.price?.toFixed(0) ?? 'N/A'} (${(nifty?.change ?? 0) >= 0 ? '+' : ''}${(nifty?.change ?? 0).toFixed(2)}%)
- Bank Nifty: ${bank?.price?.toFixed(0) ?? 'N/A'} (${(bank?.change ?? 0) >= 0 ? '+' : ''}${(bank?.change ?? 0).toFixed(2)}%)
- Sensex: ${sensex?.price?.toFixed(0) ?? 'N/A'} (${(sensex?.change ?? 0) >= 0 ? '+' : ''}${(sensex?.change ?? 0).toFixed(2)}%)
- India VIX: ${vix?.price?.toFixed(1) ?? 'N/A'}
- USD/INR: ₹${usdInr?.price?.toFixed(2) ?? 'N/A'}
- Brent Crude: $${brent?.price?.toFixed(1) ?? 'N/A'} (${(brent?.change ?? 0) >= 0 ? '+' : ''}${(brent?.change ?? 0).toFixed(2)}%)
- Gold: $${gold?.price?.toFixed(0) ?? 'N/A'}
${regime ? `\nMarket Regime: ${regime.state} | ${regime.summary}\nPlaybook: ${regime.playbook}` : ''}

Aaj ke liye ek short morning briefing likho (200 words max) in Hinglish. Include:
1. 🌅 Market ka overall mood (bull/bear/sideways)
2. 📊 Kya dekh rahe hain (key levels, sectors)
3. ⚠️ Top 2 risks aaj ke
4. ✅ 1-2 actionable tips for intraday/swing traders
5. 🎯 Ek key rule yaad rakhne ke liye

Format mein likho — use emojis and bullet points.`;

  const result = await callClaude('claude-sonnet-4-6', prompt, 500);
  localStorage.setItem(BRIEFING_CACHE_KEY, result);
  localStorage.setItem(BRIEFING_DATE_KEY, today);

  return { briefing: result, fromCache: false, date: today };
}

// ── Post-trade Analysis ───────────────────────────────────────────────────────

export interface PostTradeAnalysis {
  analysis:  string;
  savedAt:   string;
}

const TRADE_ANALYSIS_KEY = 'wm-ai-trade-analyses';

export function getTradeAnalysis(tradeId: string): PostTradeAnalysis | null {
  try {
    const store = JSON.parse(localStorage.getItem(TRADE_ANALYSIS_KEY) ?? '{}') as Record<string, PostTradeAnalysis>;
    return store[tradeId] ?? null;
  } catch { return null; }
}

function saveTradeAnalysis(tradeId: string, analysis: PostTradeAnalysis): void {
  try {
    const store = JSON.parse(localStorage.getItem(TRADE_ANALYSIS_KEY) ?? '{}') as Record<string, PostTradeAnalysis>;
    store[tradeId] = analysis;
    // Keep last 30 analyses
    const entries = Object.entries(store).slice(-30);
    localStorage.setItem(TRADE_ANALYSIS_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch { /* silent */ }
}

export async function analyzeClosedTrade(
  trade: PaperTrade,
  pattern?: PatternResult | null,
): Promise<string> {
  // Check if already analysed
  const existing = getTradeAnalysis(trade.id);
  if (existing) return existing.analysis;

  const pnl      = trade.pnl ?? 0;
  const won      = pnl > 0;
  const exitRsn  = trade.exitReason ?? 'Manual exit';
  const pnlPct   = trade.entryPrice > 0 ? ((pnl / (trade.entryPrice * trade.quantity)) * 100).toFixed(1) : '?';
  const duration = trade.exitDate && trade.entryDate
    ? Math.round((new Date(trade.exitDate).getTime() - new Date(trade.entryDate).getTime()) / (1000 * 60 * 60))
    : 0;

  const prompt = `Mere paper trade ka post-analysis karo:

Trade Details:
- Stock: ${trade.symbol} | Direction: ${trade.direction}
- Entry: ₹${trade.entryPrice} | Exit: ₹${trade.exitPrice ?? '?'}
- SL: ₹${trade.stopLoss} | Target: ₹${trade.target}
- Quantity: ${trade.quantity} shares
- Result: ${won ? '✅ PROFIT' : '❌ LOSS'} — ₹${Math.abs(pnl).toFixed(0)} (${pnlPct}%)
- Exit reason: ${exitRsn}
- Duration: ~${duration} hours
${trade.patternName ? `- Setup: ${trade.patternName} (${trade.patternSignal ?? 'unknown'} signal)` : ''}
${pattern ? `- Pattern confidence: ${pattern.confidence} | At Support: ${pattern.atSupport ? 'Yes' : 'No'}` : ''}

Hinglish mein short analysis do (100 words max):
1. ${won ? '🎉 Yeh trade kyon kaamyab rahi?' : '📚 Yeh trade kyon fail hui?'}
2. Agle baar kya differently karna chahiye?
3. Ek key lesson in one line.`;

  const result = await callClaude('claude-haiku-4-5', prompt, 250);

  saveTradeAnalysis(trade.id, { analysis: result, savedAt: new Date().toISOString() });
  return result;
}
