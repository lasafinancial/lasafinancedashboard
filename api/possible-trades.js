// Alerts page: possible positional trades from the Weekly-Backtest workbook's backtest trades tab
// (found by its gid, so a rename doesn't break it). Shows columns A, B, D, E, G with their
// header names (not its H / J EMAs, which are frozen at the backtest date), rows from the last 30 days,
// the current price, and each stock's latest weekly EMA 9 / EMA 20 from the EOD 'allstocks' tab
// (columns BY / BZ). Rows whose price is within NEAR_EMA_PCT of either latest EMA are flagged.
// Read once per IST day.
import { google } from 'googleapis';
import { getGoogleCredentialsHelper } from './credentialsHelper.js';
import { getAccumulationData } from './accumulation-v2.js';

const SHEET_ID = '1ZOBJbUIzlzacQXYZX8h9-Rhm_GSJIWIGbYXDFb37SgY';
const TAB_GID = 1127320877;
const COLUMNS = ['A', 'B', 'D', 'E', 'G'];
const NEAR_EMA_PCT = 2;
const DAYS = 30;
const EOD_SHEET_ID = '1zINbPMxpI4qXSFFNuOn6U_dvrSwwPAfxUe2ORPIuj2I'; // 'current' tab: C = ID, E = price

const ALLSTOCKS_SHEET_ID = '1uibGhhv6Zdil2aWk17fcq1U-csYUffBdQv3Relrgfog';
const ALLSTOCKS_GID = 499780776;
const WEEKLY_EMA9_COL = 'BY';
const WEEKLY_EMA20_COL = 'BZ';

let cached = null;
let cachedDayKey = null;
let inFlight = null;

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

/** Latest weekly EMA 9 / EMA 20 per symbol from 'allstocks' (BY / BZ), with those columns' header
 *  names. byId is null if the read fails. */
export async function readWeeklyEmas(sheets) {
  try {
    const read = async (tab) => {
      const header = (await sheets.spreadsheets.values.get({ spreadsheetId: ALLSTOCKS_SHEET_ID, range: `'${tab}'!1:1` })).data.values?.[0] || [];
      const h = header.map((x) => str(x).toUpperCase());
      // Symbol column: same rule as the EOD closes (SYMBOL, else ID, else C)
      const idIdx = h.indexOf('SYMBOL') >= 0 ? h.indexOf('SYMBOL') : h.indexOf('ID') >= 0 ? h.indexOf('ID') : 2;
      const idCol = idIdx < 26 ? String.fromCharCode(65 + idIdx) : 'C';
      const res = await sheets.spreadsheets.values.batchGet({
        spreadsheetId: ALLSTOCKS_SHEET_ID,
        ranges: [idCol, WEEKLY_EMA9_COL, WEEKLY_EMA20_COL].map((c) => `'${tab}'!${c}2:${c}`),
      });
      const [ids = [], e9 = [], e20 = []] = res.data.valueRanges.map((v) => v.values || []);
      const byId = {};
      ids.forEach((row, i) => {
        const id = str(row?.[0]).toUpperCase().replace(/\.NS$/, '');
        const ema9 = num(e9[i]?.[0]);
        const ema20 = num(e20[i]?.[0]);
        if (id && (ema9 || ema20)) byId[id] = { ema9, ema20 };
      });
      return { byId, headers: [str(header[colIdx(WEEKLY_EMA9_COL)]), str(header[colIdx(WEEKLY_EMA20_COL)])] };
    };
    const meta = await sheets.spreadsheets.get({ spreadsheetId: ALLSTOCKS_SHEET_ID, fields: 'sheets.properties(sheetId,title)' });
    const tab = meta.data.sheets?.find((x) => x.properties?.sheetId === ALLSTOCKS_GID)?.properties?.title || 'allstocks';
    return { tab, ...(await read(tab)) };
  } catch (e) {
    console.warn('[possible-trades] Weekly EMAs unavailable:', e.message);
    return { byId: null, headers: [] };
  }
}

/** Latest price per symbol from the EOD workbook's 'current' tab; empty if the read fails */
export function readLivePrices(sheets) {
  return sheets.spreadsheets.values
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
    .catch(() => ({}));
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
  const [live, scan, weekly] = await Promise.all([
    readLivePrices(sheets),
    getAccumulationData().catch(() => ({})),
    readWeeklyEmas(sheets),
  ]);
  const eod = scan.eodById || {};

  const rows = recent.map((r) => {
    const symbol = str(r[colIdx(symbolCol)]).toUpperCase().replace(/\.NS$/, '');
    const price = live[symbol] ?? eod[symbol]?.close ?? null;
    const ema9 = weekly.byId?.[symbol]?.ema9 ?? null;
    const ema20 = weekly.byId?.[symbol]?.ema20 ?? null;
    const pct = (ema) => (price && ema ? Number((((price - ema) / ema) * 100).toFixed(2)) : null);
    const d9 = pct(ema9);
    const d20 = pct(ema20);
    const near9 = d9 !== null && Math.abs(d9) <= NEAR_EMA_PCT;
    const near20 = d20 !== null && Math.abs(d20) <= NEAR_EMA_PCT;
    return {
      cells: COLUMNS.map((c) => str(r[colIdx(c)])),
      symbol,
      currentPrice: price,
      priceSource: live[symbol] ? 'live' : eod[symbol] ? 'eod' : null,
      ema9,
      ema20,
      d9,
      d20,
      near9,
      near20,
      near: near9 || near20,
      dateMs: dateCol ? parseDate(r[colIdx(dateCol)])?.getTime() ?? 0 : 0,
    };
  });
  rows.sort((a, b) => b.dateMs - a.dateMs);

  return {
    tab,
    columns,
    dateColumn: dateCol || null,
    symbolColumn: symbolCol,
    nearEmaPct: NEAR_EMA_PCT,
    emaTab: weekly.tab || null,
    emaHeaders: weekly.headers,
    complete: weekly.byId !== null && Object.keys(weekly.byId).length > 0,
    days: DAYS,
    rows: rows.map(({ dateMs, ...r }) => r),
    checkedAt: new Date().toISOString(),
  };
}

// Live price refresh for the Alerts sections that show a 'current' tab price (this file,
// fno-doubled, possible-daily-trades): during market hours (weekdays 9:15 AM - 3:30 PM IST) the
// copy is rebuilt at every 15-minute mark; outside market hours it's kept for the IST day. The
// first read after the close (a new key) picks up the closing price.
const PRICE_IST_MS = 5.5 * 60 * 60 * 1000;
const PRICE_SLOT_MIN = 15;
const MARKET_OPEN_MIN = 9 * 60 + 15;
const MARKET_CLOSE_MIN = 15 * 60 + 30;

function istParts(now) {
  const ist = new Date(now + PRICE_IST_MS);
  const day = ist.getUTCDay();
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return { dayKey: ist.toISOString().slice(0, 10), minutes, open: day >= 1 && day <= 5 && minutes >= MARKET_OPEN_MIN && minutes < MARKET_CLOSE_MIN };
}

/** Cache key: the IST day, plus the 15-minute slot during market hours (else 'pre' / 'post') */
export function priceRefreshKey(now = Date.now()) {
  const p = istParts(now);
  if (p.open) return `${p.dayKey} ${Math.floor((p.minutes - MARKET_OPEN_MIN) / PRICE_SLOT_MIN)}`;
  // Before the open and after the close get their own keys, so a pre-open copy isn't kept past the close
  return `${p.dayKey} ${p.minutes < MARKET_OPEN_MIN ? 'pre' : 'post'}`;
}

/** Cache-Control for a copy served now: until the next 15-minute mark in market hours, else an hour */
export function priceCacheControl(now = Date.now()) {
  const p = istParts(now);
  if (!p.open) return 'public, s-maxage=3600, stale-while-revalidate=600';
  const nextSlotMin = MARKET_OPEN_MIN + (Math.floor((p.minutes - MARKET_OPEN_MIN) / PRICE_SLOT_MIN) + 1) * PRICE_SLOT_MIN;
  const msToNext = nextSlotMin * 60000 - (((now + PRICE_IST_MS) % 86400000));
  return `public, s-maxage=${Math.max(60, Math.floor(msToNext / 1000))}`;
}

export default async function handler(req, res) {
  const now = Date.now();
  res.setHeader('Cache-Control', priceCacheControl(now));
  if (cached && cachedDayKey === priceRefreshKey(now)) return res.status(200).json(cached);
  try {
    if (!inFlight) {
      inFlight = build()
        .then((data) => {
          cached = data;
          // Without the weekly EMAs, don't keep this copy
          cachedDayKey = data.complete ? priceRefreshKey(Date.now()) : null;
          return data;
        })
        .finally(() => {
          inFlight = null;
        });
    }
    const data = await inFlight;
    if (!data.complete) res.setHeader('Cache-Control', 'public, s-maxage=60');
    return res.status(200).json(data);
  } catch (e) {
    console.error('[possible-trades] Failed:', e.message);
    if (cached) return res.status(200).json(cached);
    return res.status(500).json({ error: 'Possible trades unavailable', message: e.message });
  }
}
