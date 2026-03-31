export type ImpactDirection = 'bullish' | 'bearish' | 'neutral';
export type ImpactMagnitude = 'critical' | 'high' | 'medium' | 'low' | 'none';
export type ImpactHorizon = 'intraday' | 'swing' | 'macro';

export interface NewsImpactScore {
  headline: string;
  source: string;
  url: string;
  publishedAt: number; // timestamp
  relevanceScore: number; // 0-100, how relevant to India markets
  direction: ImpactDirection;
  magnitude: ImpactMagnitude;
  horizon: ImpactHorizon;
  affectedSectors: string[]; // e.g. ["Banks", "IT", "Energy"]
  affectedSymbols: string[]; // e.g. ["HDFCBANK", "TCS", "RELIANCE"]
  summary: string; // 1-line explanation of impact
  leadGenerated: boolean; // true if a trade lead was created from this
}

interface ImpactRule {
  keywords: string[];
  sectors: string[];
  symbols: string[];
  direction: ImpactDirection;
  magnitude: ImpactMagnitude;
  horizon: ImpactHorizon;
  summary: string;
}

const MAGNITUDE_ORDER: ImpactMagnitude[] = ['none', 'low', 'medium', 'high', 'critical'];

function magnitudeRank(m: ImpactMagnitude): number {
  return MAGNITUDE_ORDER.indexOf(m);
}

// Impact rules — each rule defines what to look for and what it affects
const IMPACT_RULES: ImpactRule[] = [
  // Macro / Broad Market
  {
    keywords: ['fed rate', 'federal reserve', 'rate hike', 'rate cut', 'fomc', 'jerome powell'],
    sectors: ['Banks', 'IT', 'Real Estate'],
    symbols: ['HDFCBANK', 'ICICIBANK', 'INFY', 'TCS'],
    direction: 'bearish',
    magnitude: 'high',
    horizon: 'swing',
    summary: 'Fed rate changes affect FII flows and IT sector USD earnings',
  },
  {
    keywords: ['rbi rate', 'rbi policy', 'repo rate', 'monetary policy india', 'rbi governor'],
    sectors: ['Banks', 'Real Estate', 'Auto'],
    symbols: ['HDFCBANK', 'SBIN', 'ICICIBANK', 'TATAMOTORS', 'MARUTI'],
    direction: 'neutral',
    magnitude: 'critical',
    horizon: 'swing',
    summary: 'RBI policy directly impacts Indian banking and credit markets',
  },
  {
    keywords: ['us inflation', 'cpi data', 'pce data', 'us jobs', 'nonfarm payroll'],
    sectors: ['IT', 'Metals'],
    symbols: ['TCS', 'INFY', 'WIPRO', 'TATASTEEL'],
    direction: 'bearish',
    magnitude: 'medium',
    horizon: 'intraday',
    summary: 'US macro data drives Nasdaq and dollar, affecting IT and metals',
  },
  {
    keywords: ['gdp india', 'india gdp', 'india inflation', 'iip data', 'india pmi'],
    sectors: ['All'],
    symbols: [],
    direction: 'bullish',
    magnitude: 'high',
    horizon: 'swing',
    summary: 'India macro data affects broad market sentiment',
  },

  // Oil / Energy
  {
    keywords: ['oil price', 'crude oil', 'brent', 'opec', 'oil supply', 'petroleum', 'wti crude'],
    sectors: ['Energy', 'Aviation', 'Paints'],
    symbols: ['RELIANCE', 'ONGC', 'INDIGO', 'ASIANPAINT'],
    direction: 'bearish',
    magnitude: 'medium',
    horizon: 'intraday',
    summary: 'Rising oil hurts Indian importers; benefits ONGC, hurts aviation',
  },
  {
    keywords: ['oil falls', 'oil drops', 'crude down', 'opec cut reduced'],
    sectors: ['Energy', 'Aviation', 'Paints'],
    symbols: ['INDIGO', 'ASIANPAINT', 'RELIANCE'],
    direction: 'bullish',
    magnitude: 'medium',
    horizon: 'intraday',
    summary: 'Falling oil is positive for India — reduces import bill',
  },

  // Banking / Finance
  {
    keywords: ['npa', 'bad loans', 'credit growth', 'banking sector india', 'nbfc'],
    sectors: ['Banks'],
    symbols: ['HDFCBANK', 'ICICIBANK', 'SBIN', 'AXISBANK', 'KOTAKBANK'],
    direction: 'bearish',
    magnitude: 'high',
    horizon: 'swing',
    summary: 'Banking sector stress or credit events affect Nifty Bank heavily',
  },
  {
    keywords: ['bank merger', 'rbi approval', 'banking license', 'microfinance'],
    sectors: ['Banks'],
    symbols: ['HDFCBANK', 'ICICIBANK', 'SBIN'],
    direction: 'bullish',
    magnitude: 'medium',
    horizon: 'swing',
    summary: 'Positive regulatory moves for Indian banks',
  },

  // IT / Technology
  {
    keywords: ['nasdaq', 'us tech', 'ai stocks', 'tech layoffs', 'tech earnings', 'microsoft', 'google', 'meta', 'nvidia', 'apple results'],
    sectors: ['IT'],
    symbols: ['TCS', 'INFY', 'WIPRO', 'HCLTECH', 'TECHM'],
    direction: 'neutral',
    magnitude: 'medium',
    horizon: 'intraday',
    summary: 'US tech sentiment directly impacts Indian IT sector ADR and sentiment',
  },
  {
    keywords: ['dollar rises', 'dollar strengthens', 'usd higher', 'rupee falls', 'inr weak'],
    sectors: ['IT', 'Pharma'],
    symbols: ['TCS', 'INFY', 'SUNPHARMA', 'DRREDDY'],
    direction: 'bullish',
    magnitude: 'medium',
    horizon: 'intraday',
    summary: 'Weak rupee benefits IT and pharma exporters',
  },
  {
    keywords: ['rupee rises', 'rupee strengthens', 'inr strong', 'dollar weak'],
    sectors: ['IT', 'Pharma'],
    symbols: ['TCS', 'INFY', 'SUNPHARMA'],
    direction: 'bearish',
    magnitude: 'low',
    horizon: 'intraday',
    summary: 'Strong rupee reduces export revenue for IT and pharma in INR terms',
  },

  // Pharma / Healthcare
  {
    keywords: ['fda approval', 'drug approval', 'usfda', 'who approval', 'clinical trial success', 'drug launch'],
    sectors: ['Pharma'],
    symbols: ['SUNPHARMA', 'DRREDDY', 'CIPLA', 'DIVISLAB', 'AUROPHARMA'],
    direction: 'bullish',
    magnitude: 'high',
    horizon: 'swing',
    summary: 'FDA approvals are major positive catalysts for Indian pharma exporters',
  },
  {
    keywords: ['fda warning', 'import alert', 'drug recall', 'plant shutdown', 'usfda inspection'],
    sectors: ['Pharma'],
    symbols: ['SUNPHARMA', 'DRREDDY', 'CIPLA', 'AUROPHARMA'],
    direction: 'bearish',
    magnitude: 'high',
    horizon: 'swing',
    summary: 'FDA warning letters are severe negatives for Indian pharma',
  },

  // Metals / Commodities
  {
    keywords: ['china steel', 'china economy', 'chinese pmi', 'china stimulus', 'china growth'],
    sectors: ['Metals'],
    symbols: ['TATASTEEL', 'HINDALCO', 'JSWSTEEL', 'VEDL', 'COALINDIA'],
    direction: 'bullish',
    magnitude: 'medium',
    horizon: 'intraday',
    summary: 'China demand is the key driver for Indian metals companies',
  },
  {
    keywords: ['steel price', 'aluminum price', 'copper price', 'iron ore', 'nickel price'],
    sectors: ['Metals'],
    symbols: ['TATASTEEL', 'HINDALCO', 'JSWSTEEL', 'VEDL'],
    direction: 'bullish',
    magnitude: 'medium',
    horizon: 'swing',
    summary: 'Commodity price moves directly impact Indian metals producers',
  },

  // Auto / EV
  {
    keywords: ['ev sales', 'electric vehicle', 'ev demand', 'lithium price', 'battery supply'],
    sectors: ['Auto'],
    symbols: ['TATAMOTORS', 'MARUTI', 'MAHINDRA', 'M&M'],
    direction: 'bullish',
    magnitude: 'medium',
    horizon: 'swing',
    summary: 'EV transition creates opportunities for TATA Motors and M&M',
  },
  {
    keywords: ['auto sales india', 'vehicle sales', 'two wheeler sales', 'passenger vehicle'],
    sectors: ['Auto'],
    symbols: ['TATAMOTORS', 'MARUTI', 'HEROMOTOCO', 'BAJAJ-AUTO', 'M&M'],
    direction: 'bullish',
    magnitude: 'medium',
    horizon: 'intraday',
    summary: 'Monthly auto sales data is a key sector catalyst',
  },

  // Telecom / Infra
  {
    keywords: ['jio', 'airtel', '5g india', 'spectrum auction', 'telecom tariff'],
    sectors: ['Telecom'],
    symbols: ['BHARTIARTL', 'RELIANCE'],
    direction: 'bullish',
    magnitude: 'medium',
    horizon: 'swing',
    summary: 'Indian telecom sector driven by Jio/Airtel competition and 5G',
  },

  // Market Structure
  {
    keywords: ['fii buying', 'fii inflow', 'foreign buying', 'dii buying', 'institutional buying'],
    sectors: ['All'],
    symbols: [],
    direction: 'bullish',
    magnitude: 'high',
    horizon: 'intraday',
    summary: 'FII/DII inflows are strong positive signals for Indian markets',
  },
  {
    keywords: ['fii selling', 'fii outflow', 'foreign selling', 'capital outflow'],
    sectors: ['All'],
    symbols: [],
    direction: 'bearish',
    magnitude: 'high',
    horizon: 'intraday',
    summary: 'FII outflows put broad selling pressure on Indian markets',
  },
  {
    keywords: ['nifty support', 'nifty resistance', 'market breadth', 'advance decline'],
    sectors: ['All'],
    symbols: ['^NSEI', '^NSEBANK'],
    direction: 'neutral',
    magnitude: 'medium',
    horizon: 'intraday',
    summary: 'Market technical levels and breadth are key intraday signals',
  },

  // Geopolitical (India-specific)
  {
    keywords: ['india pakistan', 'border tension', 'india china', 'india conflict', 'war risk india'],
    sectors: ['Defence', 'All'],
    symbols: ['BEL', 'HAL', 'BHEL'],
    direction: 'bearish',
    magnitude: 'critical',
    horizon: 'swing',
    summary: 'Geopolitical risk near India creates broad market risk-off',
  },
  {
    keywords: ['budget india', 'union budget', 'fiscal deficit', 'tax policy india', 'gst'],
    sectors: ['All'],
    symbols: [],
    direction: 'neutral',
    magnitude: 'critical',
    horizon: 'swing',
    summary: 'Budget announcements have broad sectoral impacts across markets',
  },
];

const INDIA_RELEVANCE_KEYWORDS = [
  'india', 'nse', 'bse', 'nifty', 'bse sensex', 'sensex', 'inr', 'rbi',
];

const NEGATIVE_WORDS = [
  'falls', 'drops', 'plunges', 'crashes', 'slumps', 'decline', 'declines',
  'loses', 'loss', 'down', 'lower', 'weak', 'weakens', 'cut', 'cuts',
  'warning', 'alert', 'recall', 'shutdown', 'outflow', 'selling', 'sell-off',
  'ban', 'sanction', 'crisis', 'default', 'bankrupt', 'fear', 'risk',
];

const POSITIVE_WORDS = [
  'rises', 'rises', 'gains', 'surges', 'jumps', 'rallies', 'climbs',
  'up', 'higher', 'strong', 'strengthens', 'approval', 'approved',
  'inflow', 'buying', 'growth', 'boost', 'record', 'beat', 'beats',
];

export function scoreNewsImpact(article: {
  title: string;
  source: string;
  url: string;
  pubDate?: string;
}): NewsImpactScore {
  const normalized = (article.title || '').toLowerCase();
  const publishedAt = article.pubDate ? new Date(article.pubDate).getTime() : Date.now();

  // Collect all matching rules
  const matchedRules: ImpactRule[] = [];
  for (const rule of IMPACT_RULES) {
    if (rule.keywords.some((kw) => normalized.includes(kw))) {
      matchedRules.push(rule);
    }
  }

  // Default when no rules match
  if (matchedRules.length === 0) {
    return {
      headline: article.title || '',
      source: article.source || '',
      url: article.url || '',
      publishedAt,
      relevanceScore: 0,
      direction: 'neutral',
      magnitude: 'none',
      horizon: 'intraday',
      affectedSectors: [],
      affectedSymbols: [],
      summary: '',
      leadGenerated: false,
    };
  }

  // Union of sectors (deduplicated)
  const sectorsSet = new Set<string>();
  for (const rule of matchedRules) {
    for (const s of rule.sectors) {
      sectorsSet.add(s);
    }
  }
  const affectedSectors = [...sectorsSet];

  // Union of symbols (deduplicated, max 6)
  const symbolsSet = new Set<string>();
  for (const rule of matchedRules) {
    for (const sym of rule.symbols) {
      symbolsSet.add(sym);
    }
  }
  const affectedSymbols = [...symbolsSet].slice(0, 6);

  // Determine magnitude (max across matches)
  let topMagnitude: ImpactMagnitude = 'none';
  let topMagnitudeRule: ImpactRule = matchedRules[0]!;
  for (const rule of matchedRules) {
    if (magnitudeRank(rule.magnitude) > magnitudeRank(topMagnitude)) {
      topMagnitude = rule.magnitude;
      topMagnitudeRule = rule;
    }
  }

  // Determine direction
  const hasNegativeWord = NEGATIVE_WORDS.some((w) => normalized.includes(w));
  const hasPositiveWord = POSITIVE_WORDS.some((w) => normalized.includes(w));
  const hasBearishRule = matchedRules.some((r) => r.direction === 'bearish');
  const hasBullishRule = matchedRules.some((r) => r.direction === 'bullish');

  let direction: ImpactDirection;
  if (hasBearishRule && hasNegativeWord) {
    direction = 'bearish';
  } else if (hasBullishRule && hasPositiveWord) {
    direction = 'bullish';
  } else if (hasBearishRule) {
    direction = 'bearish';
  } else if (hasBullishRule) {
    direction = 'bullish';
  } else {
    direction = matchedRules[0]!.direction;
  }

  // Horizon from top-magnitude rule
  const horizon: ImpactHorizon = topMagnitudeRule.horizon;

  // Summary from highest-magnitude match
  const summary = topMagnitudeRule.summary;

  // Relevance score calculation
  let relevanceScore = 30; // base for any match

  // +30 if mentions India-specific terms
  const hasIndiaKeyword = INDIA_RELEVANCE_KEYWORDS.some((kw) => normalized.includes(kw));
  if (hasIndiaKeyword) relevanceScore += 30;

  // +20 if critical, +10 if high
  if (topMagnitude === 'critical') relevanceScore += 20;
  else if (topMagnitude === 'high') relevanceScore += 10;

  // +5 per matching rule, max +20
  relevanceScore += Math.min(matchedRules.length * 5, 20);

  // Cap at 100
  relevanceScore = Math.min(100, relevanceScore);

  // Lead generated if score >= 70 and high/critical magnitude
  const leadGenerated = relevanceScore >= 70 && (topMagnitude === 'high' || topMagnitude === 'critical');

  return {
    headline: article.title || '',
    source: article.source || '',
    url: article.url || '',
    publishedAt,
    relevanceScore,
    direction,
    magnitude: topMagnitude,
    horizon,
    affectedSectors,
    affectedSymbols,
    summary,
    leadGenerated,
  };
}

export function filterAndRankArticles(
  articles: NewsImpactScore[],
  options: { minRelevance?: number; maxCount?: number } = {},
): NewsImpactScore[] {
  const minRelevance = options.minRelevance ?? 30;
  const maxCount = options.maxCount ?? 20;

  return articles
    .filter((a) => a.relevanceScore >= minRelevance)
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, maxCount);
}
