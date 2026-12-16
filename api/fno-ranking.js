// Alerts page: F&O Ranking from the indices workbook's Stocks_Analysis tab (found by its gid, so a
// rename doesn't break it). Each day's run is a title row, then one section per direction (LONG,
// SHORT, ...), each with its own header row. Returns the latest date's stocks only. Read at most
// once an hour, so a new day's run shows up the same day.
import { google } from 'googleapis';
import { getGoogleCredentialsHelper } from './credentialsHelper.js';
import { parseDate, readWeeklyEmas } from './possible-trades.js';

const SHEET_ID = '1EHB65PXFold-zCt-QkMzI_nfbZTuy4hEeS9G1naXhZQ';
const TAB_GID = 1205935421;
const CACHE_MS = 60 * 60 * 1000;
const NEAR_EMA_PCT = 2; // same as F&O near Weekly EMA

// Field -> header name in the tab
const HEADERS = {
  date: 'DATE',
  rank: 'RANK',
  symbol: 'SYMBOL',
  sector: 'SECTOR',
  direction: 'DIRECTION',
  prob: 'PROB %',
  close: 'CLOSE',
  entry: 'ENTRY',
  stopLoss: 'STOP LOSS',
  target: 'TARGET',
  rr: 'R:R',
  days: 'DAYS',
  reason: 'REASON',
};

let cached = null;
let cachedAt = 0;
let inFlight = null;

const str = (v) => (v ?? '').toString().trim();
const num = (v) => {
  const n = parseFloat(str(v).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** Tab rows -> the latest date's stocks, in sheet order within each direction, ranked. */
export function parseRanking(values) {
  let col = null;
  const all = [];
  for (const r of values || []) {
    const cells = (r || []).map((c) => str(c).toUpperCase());
    if (cells.includes('SYMBOL') && cells.includes('RANK')) {
      col = Object.fromEntries(Object.entries(HEADERS).map(([f, h]) => [f, cells.indexOf(h)]));
      continue;
    }
    if (!col) continue;
    const get = (f) => (col[f] >= 0 ? str(r?.[col[f]]) : '');
    const date = parseDate(get('date'));
    const symbol = get('symbol').toUpperCase().replace(/\.NS$/, '');
    const rank = num(get('rank'));
    // Title and section rows have no numeric rank
    if (!date || rank === null || !/[A-Z]/.test(symbol)) continue;
    all.push({
      dateMs: date.getTime(),
      date: get('date'),
      rank,
      symbol,
      sector: get('sector'),
      direction: get('direction').toUpperCase() || 'OTHER',
      prob: num(get('prob')),
      close: num(get('close')),
      entry: num(get('entry')),
      stopLoss: num(get('stopLoss')),
      target: num(get('target')),
      rr: num(get('rr')),
      days: num(get('days')),
      reason: get('reason'),
    });
  }
  const latest = all.reduce((m, r) => Math.max(m, r.dateMs), 0);
  // If a day was run twice, keep each stock's row from the newer run (runs are added at the top
  // when the tab's first date is its newest, else at the bottom)
  const newestFirst = all.length > 0 && all[0].dateMs === latest;
  const bySymbol = new Map();
  for (const r of all) {
    if (r.dateMs !== latest) continue;
    if (!newestFirst || !bySymbol.has(r.symbol)) bySymbol.set(r.symbol, r);
  }
  const stocks = [...bySymbol.values()]
    .sort((a, b) => a.direction.localeCompare(b.direction) || a.rank - b.rank)
    .map(({ dateMs, ...r }) => r);
  return { date: stocks[0]?.date ?? null, stocks };
}

async function build() {
  const auth = new google.auth.GoogleAuth({
    credentials: getGoogleCredentialsHelper(),
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  });
  const sheets = google.sheets({ version: 'v4', auth });
  const meta = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID, fields: 'sheets.properties(sheetId,title)' });
  const tab = meta.data.sheets?.find((x) => x.properties?.sheetId === TAB_GID)?.properties?.title;
  if (!tab) throw new Error(`Tab with gid ${TAB_GID} not found`);
  const [values, weekly] = await Promise.all([
    sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `'${tab}'!A:N` }).then((r) => r.data.values),
    readWeeklyEmas(sheets),
  ]);
  const ranking = parseRanking(values);
  // Latest weekly EMA 9 / EMA 20 (EOD 'allstocks' BY / BZ) and the close's distance from each
  const stocks = ranking.stocks.map((s) => {
    const ema9 = weekly.byId?.[s.symbol]?.ema9 ?? null;
    const ema20 = weekly.byId?.[s.symbol]?.ema20 ?? null;
    const pct = (ema) => (s.close && ema ? Number((((s.close - ema) / ema) * 100).toFixed(2)) : null);
    const d9 = pct(ema9);
    const d20 = pct(ema20);
    return {
      ...s,
      ema9,
      ema20,
      d9,
      d20,
      near9: d9 !== null && Math.abs(d9) <= NEAR_EMA_PCT,
      near20: d20 !== null && Math.abs(d20) <= NEAR_EMA_PCT,
    };
  });
  return { tab, date: ranking.date, stocks, nearEmaPct: NEAR_EMA_PCT, emasLoaded: !!weekly.byId, checkedAt: new Date().toISOString() };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=600');
  if (cached && Date.now() - cachedAt < CACHE_MS) return res.status(200).json(cached);
  try {
    if (!inFlight) {
      inFlight = build()
        .then((data) => {
          // An empty read means the tab is being rewritten: keep the last good copy
          if (!data.stocks.length) return cached || data;
          // Without the weekly EMAs, show this copy but read again on the next request
          if (!data.emasLoaded) return data;
          cached = data;
          cachedAt = Date.now();
          return data;
        })
        .finally(() => {
          inFlight = null;
        });
    }
    const data = await inFlight;
    if (!data.stocks.length) res.setHeader('Cache-Control', 'public, s-maxage=60');
    return res.status(200).json(data);
  } catch (e) {
    console.error('[fno-ranking] Failed:', e.message);
    if (cached) return res.status(200).json(cached);
    return res.status(500).json({ error: 'F&O ranking unavailable', message: e.message });
  }
}
