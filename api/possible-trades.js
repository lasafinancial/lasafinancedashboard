// Alerts page: possible positional trades from the Weekly-Backtest workbook's backtest trades tab
// (found by its gid, so a rename doesn't break it). Shows columns A, B, D, E, G, H, J with their
// header names, rows from the last 30 days, and the current price; H is the entry point and rows
// whose price is within NEAR_ENTRY_PCT of it are flagged. Read once per IST day.
import { google } from 'googleapis';
import { getGoogleCredentialsHelper } from './credentialsHelper.js';
import { getAccumulationData } from './accumulation-v2.js';

const SHEET_ID = '1ZOBJbUIzlzacQXYZX8h9-Rhm_GSJIWIGbYXDFb37SgY';
const TAB_GID = 1127320877;
const COLUMNS = ['A', 'B', 'D', 'E', 'G', 'H', 'J'];
const ENTRY_COL = 'H';
const NEAR_ENTRY_PCT = 2;
const DAYS = 30;
const EOD_SHEET_ID = '1zINbPMxpI4qXSFFNuOn6U_dvrSwwPAfxUe2ORPIuj2I'; // 'current' tab: C = ID, E = price

let cached = null;
let cachedDayKey = null;
let inFlight = null;

const istDayKey = (ms) => new Date(ms + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
const str = (v) => (v ?? '').toString().trim();
const num = (v) => {
  const n = parseFloat(str(v).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const colIdx = (c) => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
/** 2026-11-20, 20-Nov-2026, 20 Nov 2026, 20/11/2026 (day first) -> Date, else null */
export function parseDate(v) {
  const s = str(v);
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = s.match(/^(\d{1,2})[-\s/]([A-Za-z]{3})[A-Za-z]*[-\s/,]+(\d{2,4})$/);
  if (m && MONTHS[m[2].toLowerCase()] !== undefined) {
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    return new Date(Date.UTC(y, MONTHS[m[2].toLowerCase()], +m[1]));
  }
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    return new Date(Date.UTC(y, +m[2] - 1, +m[1]));
  }
  return null;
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

  const values = (await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `'${tab}'!A:J` })).data.values || [];
  const header = values[0] || [];
  const columns = COLUMNS.map((c) => ({ col: c, label: str(header[colIdx(c)]) || `Column ${c}` }));
  const data = values.slice(1).filter((r) => r && r.some((x) => str(x)));

  // Date column: the first shown column whose values mostly parse as dates
  const dateCol = COLUMNS.find((c) => {
    const sample = data.slice(-50).map((r) => r[colIdx(c)]).filter((x) => str(x));
    return sample.length > 0 && sample.filter((x) => parseDate(x)).length / sample.length > 0.8;
  });
  // Symbol column: header mentioning symbol/stock/ID, else B
  const symbolCol =
    COLUMNS.find((c) => /SYMBOL|STOCK|TICKER|^ID$/i.test(str(header[colIdx(c)]))) || 'B';

  const cutoff = Date.now() - DAYS * 24 * 60 * 60 * 1000;
  const recent = dateCol ? data.filter((r) => (parseDate(r[colIdx(dateCol)])?.getTime() ?? 0) >= cutoff) : data;

  // Current price: live 'current' tab price, else the latest EOD close (allstocks)
  const [live, scan] = await Promise.all([
    sheets.spreadsheets.values
      .batchGet({ spreadsheetId: EOD_SHEET_ID, ranges: ["'current'!C2:C", "'current'!E2:E"] })
      .then((res) => {
        const [ids = [], px = []] = res.data.valueRanges.map((v) => v.values || []);
        const out = {};
        ids.forEach((row, i) => {
          const id = str(row?.[0]).toUpperCase();
          const p = num(px[i]?.[0]);
          if (id && p) out[id] = p;
        });
        return out;
      })
      .catch(() => ({})),
    getAccumulationData().catch(() => ({})),
  ]);
  const eod = scan.eodById || {};

  const rows = recent.map((r) => {
    const symbol = str(r[colIdx(symbolCol)]).toUpperCase().replace(/\.NS$/, '');
    const entry = num(r[colIdx(ENTRY_COL)]);
    const price = live[symbol] ?? eod[symbol]?.close ?? null;
    const distancePct = price && entry ? Number((((price - entry) / entry) * 100).toFixed(2)) : null;
    return {
      cells: COLUMNS.map((c) => str(r[colIdx(c)])),
      symbol,
      currentPrice: price,
      priceSource: live[symbol] ? 'live' : eod[symbol] ? 'eod' : null,
      distancePct,
      nearEntry: distancePct !== null && Math.abs(distancePct) <= NEAR_ENTRY_PCT,
      dateMs: dateCol ? parseDate(r[colIdx(dateCol)])?.getTime() ?? 0 : 0,
    };
  });
  rows.sort((a, b) => b.dateMs - a.dateMs);

  return {
    tab,
    columns,
    entryColumn: ENTRY_COL,
    dateColumn: dateCol || null,
    symbolColumn: symbolCol,
    nearEntryPct: NEAR_ENTRY_PCT,
    days: DAYS,
    rows: rows.map(({ dateMs, ...r }) => r),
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
    console.error('[possible-trades] Failed:', e.message);
    if (cached) return res.status(200).json(cached);
    return res.status(500).json({ error: 'Possible trades unavailable', message: e.message });
  }
}
