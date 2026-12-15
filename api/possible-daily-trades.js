// Alerts page: possible daily trades. Reads columns A (date), B (ID) and E (close) of a tab in the
// indices workbook (found by its gid, written in daily blocks), keeping rows from the last DAYS days. The page adds daily
// EMA 9 / EMA 20 from each stock's EOD daily closes. Read once per IST day.
import { google } from 'googleapis';
import { getGoogleCredentialsHelper } from './credentialsHelper.js';
import { parseDate } from './possible-trades.js';
import { getAccumulationData } from './accumulation-v2.js';

const SHEET_ID = '1EHB65PXFold-zCt-QkMzI_nfbZTuy4hEeS9G1naXhZQ';
const TAB_GID = 2140531838;
const DAYS = 15;
const NEAR_EMA_PCT = 2;
// EOD workbook 'current' tab: C = ID, E = price, CB = daily EMA 9, CC = daily EMA 20
const EOD_SHEET_ID = '1zINbPMxpI4qXSFFNuOn6U_dvrSwwPAfxUe2ORPIuj2I';
const EOD_RANGES = ["'current'!C2:C", "'current'!E2:E", "'current'!CB2:CB", "'current'!CC2:CC"];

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
  const auth = new google.auth.GoogleAuth({
    credentials: getGoogleCredentialsHelper(),
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  });
  const sheets = google.sheets({ version: 'v4', auth });
  const meta = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID, fields: 'sheets.properties(sheetId,title)' });
  const tab = meta.data.sheets?.find((x) => x.properties?.sheetId === TAB_GID)?.properties?.title;
  if (!tab) throw new Error(`Tab with gid ${TAB_GID} not found`);

  const values = (await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `'${tab}'!A:E` })).data.values || [];
  const cutoff = Date.now() - DAYS * 24 * 60 * 60 * 1000;

  // The tab is written in daily blocks: column A holds the date on a block's first row only, the
  // stock rows below it leave A empty. Carry each block's date down to its rows. Stock rows are the
  // ones whose B looks like a symbol and whose E (close) is a number; section headings are skipped.
  const rows = [];
  let blockDate = null;
  let blockLabel = '';
  for (const r of values) {
    const d = parseDate(r?.[0]);
    if (d) {
      blockDate = d;
      blockLabel = str(r?.[0]);
    }
    const id = str(r?.[1]).toUpperCase().replace(/\.NS$/, '');
    const close = num(r?.[4]);
    // A symbol has at least one letter (rank / score rows in the blocks are plain numbers)
    if (!blockDate || blockDate.getTime() < cutoff || !close || !/^[A-Z0-9][A-Z0-9&_.-]{0,24}$/.test(id) || !/[A-Z]/.test(id)) continue;
    rows.push({ date: blockLabel, dateMs: blockDate.getTime(), id, close });
  }
  // Daily EMA 9 / EMA 20 and price from the EOD 'current' tab; latest EOD close when the price is blank
  const [eodRes, scan] = await Promise.all([
    sheets.spreadsheets.values.batchGet({ spreadsheetId: EOD_SHEET_ID, ranges: EOD_RANGES }),
    getAccumulationData().catch(() => ({})),
  ]);
  const [ids = [], px = [], e9 = [], e20 = []] = eodRes.data.valueRanges.map((v) => v.values || []);
  const eod = {};
  ids.forEach((row, i) => {
    const id = str(row?.[0]).toUpperCase();
    if (id) eod[id] = { price: num(px[i]?.[0]), ema9: num(e9[i]?.[0]), ema20: num(e20[i]?.[0]) };
  });
  const closes = scan.eodById || {};

  const out = rows.map(({ dateMs, ...r }) => {
    const e = eod[r.id] || {};
    const price = e.price ?? closes[r.id]?.close ?? null;
    const d9 = price && e.ema9 ? ((price - e.ema9) / e.ema9) * 100 : null;
    const d20 = price && e.ema20 ? ((price - e.ema20) / e.ema20) * 100 : null;
    const near9 = d9 !== null && Math.abs(d9) <= NEAR_EMA_PCT;
    const near20 = d20 !== null && Math.abs(d20) <= NEAR_EMA_PCT;
    return {
      ...r,
      currentPrice: price,
      priceSource: e.price ? 'live' : closes[r.id] ? 'eod' : null,
      ema9: e.ema9 ?? null,
      ema20: e.ema20 ?? null,
      d9: d9 === null ? null : Number(d9.toFixed(2)),
      d20: d20 === null ? null : Number(d20.toFixed(2)),
      near9,
      near20,
      near: near9 || near20,
      dateMs,
    };
  });
  // Near an EMA first (closest first), then the rest newest first
  const closest = (r) => Math.min(Math.abs(r.d9 ?? 99), Math.abs(r.d20 ?? 99));
  out.sort((a, b) => (a.near === b.near ? (a.near ? closest(a) - closest(b) : b.dateMs - a.dateMs) : a.near ? -1 : 1));

  return {
    tab,
    days: DAYS,
    nearEmaPct: NEAR_EMA_PCT,
    rows: out.map(({ dateMs, ...r }) => r),
    checkedAt: new Date().toISOString(),
  };
}

export default async function handler(req, res) {
  const now = Date.now();
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=600');
  if (cached && cachedDayKey === istDayKey(now)) return res.status(200).json(cached);
  try {
    if (!inFlight) {
      inFlight = build()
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
    console.error('[possible-daily-trades] Failed:', e.message);
    if (cached) return res.status(200).json(cached);
    return res.status(500).json({ error: 'Possible daily trades unavailable', message: e.message });
  }
}
