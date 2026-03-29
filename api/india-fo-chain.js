// api/india-fo-chain.js — NSE options chain proxy
import { jsonResponse } from './_json-response.js';

export const config = { runtime: 'edge' };

const NSE_BASE = 'https://www.nseindia.com/api';
const NSE_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
  'Referer': 'https://www.nseindia.com/',
  'Accept': 'application/json, */*',
  'Accept-Language': 'en-US,en;q=0.9',
};

function computeMaxPain(chain) {
  if (!chain || chain.length === 0) return null;
  let minPain = Infinity;
  let maxPainStrike = chain[0].strike;
  for (const row of chain) {
    const s = row.strike;
    let totalPain = 0;
    for (const other of chain) {
      const ceIntrinsic = Math.max(0, other.strike - s);
      const peIntrinsic = Math.max(0, s - other.strike);
      totalPain += (other.ceOI || 0) * ceIntrinsic + (other.peOI || 0) * peIntrinsic;
    }
    if (totalPain < minPain) { minPain = totalPain; maxPainStrike = s; }
  }
  return maxPainStrike;
}

export default async function handler(request) {
  const url = new URL(request.url);
  const index = (url.searchParams.get('index') || 'NIFTY').toUpperCase();

  const allowed = ['NIFTY', 'BANKNIFTY', 'FINNIFTY'];
  if (!allowed.includes(index)) {
    return jsonResponse({ error: 'Invalid index. Use NIFTY, BANKNIFTY, or FINNIFTY' }, 400);
  }

  try {
    const nseUrl = `${NSE_BASE}/option-chain-indices?symbol=${encodeURIComponent(index)}`;
    const resp = await fetch(nseUrl, {
      headers: NSE_HEADERS,
      signal: AbortSignal.timeout(8000),
    });

    if (!resp.ok) {
      throw new Error(`NSE HTTP ${resp.status}`);
    }

    const data = await resp.json();
    const records = data?.records;
    if (!records) throw new Error('Unexpected NSE response shape');

    const spot = records.underlyingValue || 0;
    const allExpiries = records.expiryDates || [];
    const nearestExpiry = allExpiries[0] || '';

    // Filter to nearest expiry
    const filteredData = (records.data || []).filter(d => d.expiryDate === nearestExpiry);

    // Find ATM strike
    const atmStrike = filteredData.reduce((prev, curr) =>
      Math.abs((curr.strikePrice || 0) - spot) < Math.abs((prev.strikePrice || 0) - spot) ? curr : prev,
      filteredData[0] || { strikePrice: 0 }
    )?.strikePrice || Math.round(spot / 50) * 50;

    // Take ~10 strikes around ATM
    const strikes = [...new Set(filteredData.map(d => d.strikePrice))].sort((a, b) => a - b);
    const atmIdx = strikes.findIndex(s => s >= atmStrike);
    const startIdx = Math.max(0, atmIdx - 5);
    const endIdx = Math.min(strikes.length, atmIdx + 6);
    const selectedStrikes = new Set(strikes.slice(startIdx, endIdx));

    const chain = filteredData
      .filter(d => selectedStrikes.has(d.strikePrice))
      .map(d => ({
        strike: d.strikePrice,
        ceOI: d.CE?.openInterest || 0,
        ceChangeOI: d.CE?.changeinOpenInterest || 0,
        ceLTP: d.CE?.lastPrice || 0,
        peOI: d.PE?.openInterest || 0,
        peChangeOI: d.PE?.changeinOpenInterest || 0,
        peLTP: d.PE?.lastPrice || 0,
      }))
      .sort((a, b) => a.strike - b.strike);

    // Compute PCR
    const totalCeOI = chain.reduce((s, r) => s + r.ceOI, 0);
    const totalPeOI = chain.reduce((s, r) => s + r.peOI, 0);
    const pcr = totalCeOI > 0 ? Math.round((totalPeOI / totalCeOI) * 100) / 100 : 0;
    const maxPain = computeMaxPain(chain);

    return jsonResponse({
      index,
      spot,
      atmStrike,
      pcr,
      maxPain,
      expiry: nearestExpiry,
      chain,
    }, 200, { 'Cache-Control': 'public, max-age=120' });

  } catch (err) {
    // Graceful fallback — return empty chain with error
    return jsonResponse({
      index,
      spot: 0,
      atmStrike: 0,
      pcr: 0,
      maxPain: 0,
      expiry: '',
      chain: [],
      error: String(err.message),
    }, 200);
  }
}
