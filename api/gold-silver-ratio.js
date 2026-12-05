// Gold/Silver ratio for the admin Alerts screener: gold price ÷ silver price (USD per troy ounce,
// COMEX futures GC=F and SI=F from Yahoo Finance's public chart API). Fetched once per IST day;
// the rest of the day is served from memory and the CDN.
const SYMBOLS = { gold: 'GC=F', silver: 'SI=F' };

let cached = null;
let cachedDayKey = null;
let inFlight = null;

const istDayKey = (ms) => new Date(ms + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

async function quote(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${symbol}: HTTP ${res.status}`);
  const meta = (await res.json())?.chart?.result?.[0]?.meta;
  const price = Number(meta?.regularMarketPrice);
  if (!Number.isFinite(price) || price <= 0) throw new Error(`${symbol}: no price`);
  return { price, time: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null };
}

async function fetchRatio() {
  const [gold, silver] = await Promise.all([quote(SYMBOLS.gold), quote(SYMBOLS.silver)]);
  return {
    ratio: Number((gold.price / silver.price).toFixed(2)),
    gold: gold.price,
    silver: silver.price,
    priceTime: gold.time || silver.time,
    source: 'Yahoo Finance (COMEX GC=F / SI=F)',
    fetchedAt: new Date().toISOString(),
  };
}

export default async function handler(req, res) {
  const now = Date.now();
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=600');
  if (cached && cachedDayKey === istDayKey(now)) return res.status(200).json(cached);
  try {
    if (!inFlight) {
      inFlight = fetchRatio()
        .then((data) => {
          cached = data;
          cachedDayKey = istDayKey(Date.now());
          return data;
        })
        .finally(() => {
          inFlight = null;
        });
    }
    return res.status(200).json(await inFlight);
  } catch (e) {
    console.error('[gold-silver-ratio] Fetch failed:', e.message);
    // Yesterday's value is better than nothing; try again on the next request
    if (cached) return res.status(200).json({ ...cached, stale: true });
    return res.status(502).json({ error: 'Gold/Silver ratio unavailable', message: e.message });
  }
}
