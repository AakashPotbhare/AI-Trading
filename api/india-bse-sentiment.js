// api/india-bse-sentiment.js
import { jsonResponse } from './_json-response.js';

export const config = { runtime: 'edge' };

// Subset of Loughran-McDonald financial sentiment dictionary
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
    return jsonResponse({ symbol, sentimentScore: 0, announcementCount: 0, source: 'bse', error: String(err) }, 200);
  }
}
