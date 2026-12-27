// Weekly Screener (admin): a tab of the Weekly-Backtest workbook, found by its gid so a rename doesn't
// break it. Shows columns B, C, E, F, G, H, J, S, V under the tab's own header names, for the latest week in
// the tab only. Column H's value is replaced by the latest price: the EOD workbook's 'current' tab,
// else the latest EOD close, else the tab's own close from the scan week (marked as such).
import { google } from 'googleapis';
import { getGoogleCredentialsHelper } from './credentialsHelper.js';
import { readEodCloses } from './accumulation-v2.js';
import { parseDate, priceCacheControl, priceRefreshKey, readLivePrices } from './possible-trades.js';

const SHEET_ID = '1ZOBJbUIzlzacQXYZX8h9-Rhm_GSJIWIGbYXDFb37SgY';
const TAB_GID = 426713145;
const COLUMNS = ['B', 'C', 'E', 'F', 'G', 'H', 'J', 'S', 'V'];
const PRICE_COLUMN = 'H';
const BASE_LOW_COLUMN = 'J';
const NEAR_BASE_PCT = 2; // rows whose current price is this close to the base low, above or below, are flagged
const SORT_COLUMNS = ['S', 'V']; // obv_pos_52w, fno
const LAST_COLUMN = 'V';
const DAY_MS = 24 * 60 * 60 * 1000;

let cached = null;
let cachedKey = null;
let inFlight = null;

const str = (v) => (v ?? '').toString().trim();
const colIdx = (c) => c.charCodeAt(0) - 65;
const cleanSymbol = (v) => str(v).toUpperCase().replace(/^(NSE|BSE):/, '').replace(/\.(NS|BO)$/, '');

/** A cell's date in UTC ms, else null. Real date cells come as serial numbers in the raw values, which
 *  avoids day/month mix-ups; text dates are read day first. */
function cellDate(raw, shown) {
  const s = str(shown);
  if (typeof raw === 'number') {
    // Serial number shown as a date (not a plain number such as a price)
    const isDate = raw > 36526 && raw < 73050 && /[-/\s][A-Za-z\d]/.test(s);
    return isDate ? Date.UTC(1899, 11, 30) + Math.floor(raw) * DAY_MS : null;
  }
  const text = s.replace(/^(\d{1,2})[-.](\d{1,2})[-.](\d{4})/, '$1/$2/$3').replace(/[T\s]+\d{1,2}:\d{2}.*$/, '');
  return parseDate(text)?.getTime() ?? null;
}

/** Header name for display: base_low -> base low, fno -> F&O */
const label = (h) => (/^fno$/i.test(str(h)) ? 'F&O' : str(h).replace(/_/g, ' '));

/** Monday of the date's week, UTC ms */
const weekStart = (ms) => ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS;

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Tab values (as shown, and raw) -> column labels and the latest week's rows, in sheet order */
export function parseWeekly(shown, raw, now = Date.now()) {
  // Header: the first row with text in both the first and last shown columns (skips any title rows)
  const isText = (v) => str(v) !== '' && !/\d/.test(str(v).replace(/[A-Za-z].*/, ''));
  const found = shown.slice(0, 20).findIndex((r) => isText(r?.[colIdx(COLUMNS[0])]) && isText(r?.[colIdx(LAST_COLUMN)]));
  const headerRow = Math.max(0, found);
  const header = shown[headerRow] || [];
  const data = shown
    .map((cells, i) => ({ cells: cells || [], raw: raw[i] || [] }))
    .slice(headerRow + 1)
    .filter((r) => r.cells.some((c) => str(c)));

  // Date column: one whose cells are mostly dates; a WEEK header wins, then DATE, then the leftmost
  const all = Array.from({ length: colIdx(LAST_COLUMN) + 1 }, (_, i) => i);
  const dateCols = all.filter((i) => {
    const filled = data.filter((r) => str(r.cells[i]));
    return filled.length >= data.length * 0.5 && filled.filter((r) => cellDate(r.raw[i], r.cells[i]) !== null).length > filled.length * 0.8;
  });
  const named = (re) => dateCols.find((i) => re.test(str(header[i])));
  const dateIdx = named(/WEEK/i) ?? named(/DATE/i) ?? dateCols[0];
  if (data.length && dateIdx === undefined) throw new Error('No date column found in the tab, so the latest week is unknown');

  const symbolIdx = all.find((i) => /SYMBOL|STOCK|TICKER|^ID$/i.test(str(header[i]))) ?? colIdx(COLUMNS[0]);

  // Dates more than a week ahead are typos, not the latest week
  const dated = data
    .map((r) => ({ ...r, dateMs: cellDate(r.raw[dateIdx], r.cells[dateIdx]) }))
    .filter((r) => r.dateMs !== null && r.dateMs <= now + 7 * DAY_MS);
  const latest = dated.reduce((m, r) => Math.max(m, r.dateMs), -Infinity);
  const week = dated.filter((r) => weekStart(r.dateMs) === weekStart(latest));
  // Sort by number when every filled cell is one, else as text (e.g. the YES / NO of 'fno')
  const toNum = (v) => (typeof v === 'number' ? v : Number(str(v).replace(/[₹,%\s]/g, '') || NaN));
  const numeric = Object.fromEntries(
    SORT_COLUMNS.map((c) => [c, week.every((r) => !str(r.raw[colIdx(c)]) || Number.isFinite(toNum(r.raw[colIdx(c)])))])
  );
  const sortValue = (r, c) => {
    const i = colIdx(c);
    if (!str(r.raw[i])) return null;
    return numeric[c] ? toNum(r.raw[i]) : str(r.cells[i]).toUpperCase();
  };
  const rows = week.map((r) => ({
    symbol: cleanSymbol(r.cells[symbolIdx]),
    scanClose: toNum(r.raw[colIdx(PRICE_COLUMN)]) || null,
    scanDate: isoDay(r.dateMs),
    baseLow: toNum(r.raw[colIdx(BASE_LOW_COLUMN)]) || null,
    cells: COLUMNS.map((c) => str(r.cells[colIdx(c)])),
    sortValues: Object.fromEntries(SORT_COLUMNS.map((c) => [c, sortValue(r, c)])),
  }));

  return {
    columns: COLUMNS.map((c) => ({
      col: c,
      label: c === PRICE_COLUMN ? 'Current Price' : label(header[colIdx(c)]) || `Column ${c}`,
    })),
    symbolColumn: String.fromCharCode(65 + symbolIdx),
    dateColumn: dateIdx === undefined ? null : str(header[dateIdx]) || String.fromCharCode(65 + dateIdx),
    latestDate: rows.length ? isoDay(latest) : null,
    rows,
  };
}

/** Current price within NEAR_BASE_PCT of the base low. A scan close is not a current price, so never near. */
export const isNearBase = (price, baseLow) => !!price && !!baseLow && Math.abs(price - baseLow) / baseLow <= NEAR_BASE_PCT / 100;

async function build() {
  const auth = new google.auth.GoogleAuth({
    credentials: getGoogleCredentialsHelper(),
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  });
  const sheets = google.sheets({ version: 'v4', auth });
  const meta = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID, fields: 'sheets.properties(sheetId,title)' });
  const tab = meta.data.sheets?.find((x) => x.properties?.sheetId === TAB_GID)?.properties?.title;
  if (!tab) throw new Error(`Tab with gid ${TAB_GID} not found`);

  const read = (valueRenderOption) =>
    sheets.spreadsheets.values
      .get({ spreadsheetId: SHEET_ID, range: `'${tab.replace(/'/g, "''")}'!A:${LAST_COLUMN}`, valueRenderOption, dateTimeRenderOption: 'SERIAL_NUMBER' })
      .then((r) => r.data.values || []);
  const [shown, raw, live, eod] = await Promise.all([
    read('FORMATTED_VALUE'),
    read('UNFORMATTED_VALUE'),
    readLivePrices(sheets),
    readEodCloses(sheets),
  ]);
  const { rows, ...parsed } = parseWeekly(shown, raw);

  return {
    tab,
    ...parsed,
    priceColumn: PRICE_COLUMN,
    sortColumns: SORT_COLUMNS,
    // Without the 'current' tab's prices, or with an empty tab (mid-rewrite), read again soon
    complete: rows.length > 0 && Object.keys(live).length > 0,
    nearBasePct: NEAR_BASE_PCT,
    rows: rows.map(({ scanClose, scanDate, baseLow, ...r }) => {
      if (live[r.symbol]) return { ...r, currentPrice: live[r.symbol], priceSource: 'live', priceDate: null, nearBase: isNearBase(live[r.symbol], baseLow) };
      const close = eod[r.symbol];
      if (close) return { ...r, currentPrice: close.close, priceSource: 'eod', priceDate: close.date, nearBase: isNearBase(close.close, baseLow) };
      return { ...r, currentPrice: scanClose, priceSource: scanClose ? 'scan' : null, priceDate: scanClose ? scanDate : null, nearBase: false };
    }),
    checkedAt: new Date().toISOString(),
  };
}

// On top of the shared price refresh, the sheets are read again at 9, 10 and 11 PM IST every day, so
// an evening scan shows up the same night.
const EVENING_HOURS = [21, 22, 23];
const HOUR_MS = 60 * 60 * 1000;
const istMs = (now) => now + 5.5 * HOUR_MS;
const istHour = (now) => new Date(istMs(now)).getUTCHours();

export function refreshKey(now = Date.now()) {
  const h = istHour(now);
  return EVENING_HOURS.includes(h) ? `${priceRefreshKey(now)} ${h}h` : priceRefreshKey(now);
}

/** As the shared one, but a copy served in the hour before an evening read expires at that read */
export function cacheControl(now = Date.now()) {
  if (!EVENING_HOURS.includes(istHour(now) + 1)) return priceCacheControl(now);
  return `public, s-maxage=${Math.max(60, Math.floor((HOUR_MS - (istMs(now) % HOUR_MS)) / 1000))}`;
}

export default async function handler(req, res) {
  const now = Date.now();
  res.setHeader('Cache-Control', cacheControl(now));
  if (cached && cachedKey === refreshKey(now)) return res.status(200).json(cached);
  try {
    if (!inFlight) {
      inFlight = build()
        .then((data) => {
          // Keep the last good copy over an empty read
          if (!data.rows.length && cached) return { ...cached, complete: false };
          cached = data;
          cachedKey = data.complete ? refreshKey(Date.now()) : null;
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
    console.error('[weekly-screener] Failed:', e.message);
    res.setHeader('Cache-Control', 'no-store');
    if (cached) return res.status(200).json(cached);
    return res.status(500).json({ error: 'Weekly screener unavailable', message: e.message });
  }
}
