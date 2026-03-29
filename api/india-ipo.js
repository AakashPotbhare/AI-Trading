// api/india-ipo.js — BSE corporate actions IPO data proxy
import { jsonResponse } from './_json-response.js';

export const config = { runtime: 'edge' };

const BSE_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
  'Referer': 'https://www.bseindia.com/',
  'Accept': 'application/json, */*',
};

function parseIpoItem(item) {
  return {
    name: item.CompanyName || item.issuerName || '',
    priceBand: item.PriceBand || item.issuePriceBand || '',
    gmp: null, // GMP not available from BSE API directly
    subscriptionX: null,
    openDate: item.OpenDate || item.openDate || '',
    closeDate: item.CloseDate || item.closeDate || '',
    lotSize: item.MinBidQuantity || item.lotSize || null,
    issueSize: item.IssueSize || item.issueSize || '',
    category: item.SegmentName || 'Main Board',
    listPrice: item.ListingPrice || null,
    listGain: null,
  };
}

export default async function handler(request) {
  const lastUpdated = new Date().toISOString();

  try {
    // BSE forthcoming IPO endpoint
    const bseUrl = 'https://api.bseindia.com/BseIndiaAPI/api/IPOCorpAction/w?type=forthcoming';
    const resp = await fetch(bseUrl, {
      headers: BSE_HEADERS,
      signal: AbortSignal.timeout(8000),
    });

    if (!resp.ok) throw new Error(`BSE HTTP ${resp.status}`);

    const data = await resp.json();
    const items = Array.isArray(data?.Table) ? data.Table :
                  Array.isArray(data?.table) ? data.table :
                  Array.isArray(data) ? data : [];

    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];

    const open = [];
    const upcoming = [];
    const recentlyListed = [];

    for (const item of items) {
      const parsed = parseIpoItem(item);
      const openDate = parsed.openDate ? new Date(parsed.openDate) : null;
      const closeDate = parsed.closeDate ? new Date(parsed.closeDate) : null;
      const listDate = item.ListingDate ? new Date(item.ListingDate) : null;

      if (listDate && listDate <= today) {
        // Already listed
        parsed.listPrice = item.ListingPrice ? parseFloat(item.ListingPrice) : null;
        if (parsed.listPrice && item.IssuePrice) {
          const issuePrice = parseFloat(item.IssuePrice);
          parsed.listGain = issuePrice > 0 ? Math.round(((parsed.listPrice - issuePrice) / issuePrice) * 10000) / 100 : null;
        }
        recentlyListed.push(parsed);
      } else if (openDate && openDate <= today && closeDate && closeDate >= today) {
        open.push(parsed);
      } else {
        upcoming.push(parsed);
      }
    }

    return jsonResponse({
      open: open.slice(0, 5),
      upcoming: upcoming.slice(0, 8),
      recentlyListed: recentlyListed.slice(0, 8),
      lastUpdated,
    }, 200, { 'Cache-Control': 'public, max-age=3600' });

  } catch (err) {
    // Graceful fallback
    return jsonResponse({
      open: [],
      upcoming: [],
      recentlyListed: [],
      lastUpdated,
      error: String(err.message),
    }, 200);
  }
}
