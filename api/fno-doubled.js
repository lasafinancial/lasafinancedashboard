// Alerts page: F&O stocks trading at 2x or more of their 52-week low.
// F&O list: Weekly-Backtest 'Observation' tab (IN_FNO). 52-week low/high and live price: the EOD
// workbook's 'current' tab (columns C = ID, E = CLOSE_PRICE, FS = 52W high, FU = 52W low, the same
// columns the 52 Week High/Low screeners use). When the live price is blank (outside market hours)
// the latest 'allstocks' close is used. Read once per IST day.
import { google } from 'googleapis';
import { getGoogleCredentialsHelper } from './credentialsHelper.js';
import { getAccumulationData } from './accumulation-v2.js';

const EOD_SHEET_ID = '1zINbPMxpI4qXSFFNuOn6U_dvrSwwPAfxUe2ORPIuj2I';
const MIN_MULTIPLE = 2;
const COLS = { id: 'C', price: 'E', high52: 'FS', low52: 'FU' };

let cached = null;
let cachedDayKey = null;
let inFlight = null;

const istDayKey = (ms) => new Date(ms + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
const str = (v) => (v ?? '').toString().trim();
const num = (v) => {
  const n = parseFloat(str(v).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

async function build() {
  const scan = await getAccumulationData();
  const fno = new Set(scan.fnoSymbols || []);
  const eod = scan.eodById || {};

  const auth = new google.auth.GoogleAuth({
    credentials: getGoogleCredentialsHelper(),
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  });
  const sheets = google.sheets({ version: 'v4', auth });
  const res = await sheets.spreadsheets.values.batchGet({
    spreadsheetId: EOD_SHEET_ID,
    ranges: Object.values(COLS).map((c) => `'current'!${c}2:${c}`),
  });
  const [ids = [], prices = [], highs = [], lows = []] = res.data.valueRanges.map((v) => v.values || []);

  const stocks = [];
  ids.forEach((row, i) => {
    const id = str(row?.[0]).toUpperCase();
    if (!id || !fno.has(id)) return;
    const low52 = num(lows[i]?.[0]);
    const high52 = num(highs[i]?.[0]);
    const live = num(prices[i]?.[0]);
    const price = live ?? eod[id]?.close ?? null;
    if (!price || !low52) return;
    const multiple = price / low52;
    if (multiple < MIN_MULTIPLE) return;
    stocks.push({
      id,
      price,
      priceSource: live ? 'live' : 'eod',
      priceDate: live ? null : eod[id]?.date ?? null,
      low52,
      high52,
      multiple: Number(multiple.toFixed(2)),
      fromHighPct: high52 ? Number((((price - high52) / high52) * 100).toFixed(2)) : null,
    });
  });
  stocks.sort((a, b) => b.multiple - a.multiple);
  return { minMultiple: MIN_MULTIPLE, fnoCount: fno.size, complete: !!scan.complete, stocks, checkedAt: new Date().toISOString() };
}

export default async function handler(req, res) {
  const now = Date.now();
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=600');
  if (cached && cachedDayKey === istDayKey(now)) return res.status(200).json(cached);
  try {
    if (!inFlight) {
      inFlight = build()
        .then((data) => {
          // Keep it for the day only if the F&O list loaded (the scan's sheet can be mid-rewrite)
          if (data.complete && data.fnoCount > 0) {
            cached = data;
            cachedDayKey = istDayKey(Date.now());
          }
          return data;
        })
        .finally(() => {
          inFlight = null;
        });
    }
    return res.status(200).json(await inFlight);
  } catch (e) {
    console.error('[fno-doubled] Failed:', e.message);
    if (cached) return res.status(200).json(cached);
    return res.status(500).json({ error: 'F&O list unavailable', message: e.message });
  }
}
