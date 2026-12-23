// Accumulation Scan 2.0: reads the 'Observation' tab of the Weekly-Backtest sheet.
// One row per stock per period (weekly: WEEK_ENDING, or daily: DATE). Returns stocks whose
// latest row is OBV_SIGNAL = ACCUMULATION with an OBV breakout (weekly or daily), with
// period-over-period deltas and the OBV_SLOPE_NORM + CLOSE history for each tile's chart.
// Columns are found by header name, so the sheet's column order can change.
// Read once per day (India time): the first request of each IST day reads the sheet, then that
// copy is served for the rest of the day.
import { google } from 'googleapis';
import { getGoogleCredentialsHelper } from './credentialsHelper.js';

const SHEET_ID = '1ZOBJbUIzlzacQXYZX8h9-Rhm_GSJIWIGbYXDFb37SgY';
// EOD sheet with every stock's latest close ('allstocks' tab), for each tile's current price
const ALLSTOCKS_SHEET_ID = '1uibGhhv6Zdil2aWk17fcq1U-csYUffBdQv3Relrgfog';
const RANGE = "'Observation'!A:Z";

// Field -> accepted header names (first match wins)
const HEADERS = {
  date: ['WEEK_ENDING', 'DATE'],
  id: ['ID'],
  name: ['STOCK_NAME'],
  inFno: ['IN_FNO'],
  close: ['CLOSE'],
  slope: ['OBV_SLOPE_NORM'],
  obvSignal: ['OBV_SIGNAL'],
  breakout: ['OBV_WEEKLY_BREAKOUT', 'OBV_DAILY_BREAKOUT'],
  ema9: ['WEEKLY_EMA9'],
  ema20: ['WEEKLY_EMA20'],
  trend: ['PRICE_SLOPE_TREND_10W', 'PRICE_SLOPE_TREND_10D'],
  weeklyRsi: ['WEEKLY_RSI'],
  dailyRsi: ['DAILY_RSI'],
};

// Debt instruments aren't shown: liquid ETFs, gilt / G-Sec ETFs and government bonds (IDs ending -GS),
// matched on the symbol or the stock name
const EXCLUDE = /LIQUID|GILT|G-?SEC|-GS\b/i;
// ETFs: BEES or ETF in the symbol or the stock name (same test as the scan's "ETF only" filter)
const IS_ETF = /BEES|ETF/i;

let cached = null;
let cachedDayKey = null; // IST date the cached copy was read on
let inFlight = null;
let lastIncompleteRead = 0; // when the last read looked partial (sheet mid-rewrite)
const INCOMPLETE_RETRY_MS = 5 * 60 * 1000;

const num = (v) => {
  const n = parseFloat((v ?? '').toString().replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};
const str = (v) => (v ?? '').toString().trim();

// e.g. "2026-10-10" in India time
const istDayKey = (ms) => new Date(ms + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

function resolveColumns(headerRow) {
  const header = (headerRow || []).map((h) => str(h).toUpperCase());
  const col = {};
  for (const [field, names] of Object.entries(HEADERS)) {
    col[field] = names.map((n) => header.indexOf(n)).find((i) => i >= 0) ?? -1;
  }
  const missing = ['date', 'id', 'close', 'slope', 'obvSignal', 'breakout'].filter((f) => col[f] < 0);
  if (missing.length) throw new Error(`Observation tab is missing columns: ${missing.join(', ')}`);
  col.period = header[col.date] === 'WEEK_ENDING' ? 'weekly' : 'daily';
  return col;
}

export function buildAccumulationV2(values) {
  const col = resolveColumns(values?.[0]);
  const get = (row, field) => (col[field] >= 0 ? row[col[field]] : undefined);
  const qualifies = (row) =>
    str(get(row, 'obvSignal')).toUpperCase() === 'ACCUMULATION' && str(get(row, 'breakout')).toUpperCase() === 'YES';

  const rows = (values || []).slice(1).filter((r) => r && str(get(r, 'id')) && str(get(r, 'date')));
  const bySymbol = new Map();
  for (const row of rows) {
    const id = str(get(row, 'id')).toUpperCase();
    if (!bySymbol.has(id)) bySymbol.set(id, []);
    bySymbol.get(id).push(row);
  }

  const dates = [...new Set(rows.map((r) => str(get(r, 'date'))))].sort();
  const latestDate = dates[dates.length - 1] || null;

  const stocks = [];
  for (const [id, list] of bySymbol) {
    list.sort((a, b) => (str(get(a, 'date')) < str(get(b, 'date')) ? -1 : 1));
    const latest = list[list.length - 1];
    if (str(get(latest, 'date')) !== latestDate || !qualifies(latest)) continue;
    if (EXCLUDE.test(`${id} ${str(get(latest, 'name'))}`)) continue;
    const prev = list.length > 1 ? list[list.length - 2] : null;

    const close = num(get(latest, 'close'));
    const prevClose = prev ? num(get(prev, 'close')) : null;
    const slope = num(get(latest, 'slope'));
    const prevSlope = prev ? num(get(prev, 'slope')) : null;

    stocks.push({
      id,
      name: str(get(latest, 'name')),
      inFno: str(get(latest, 'inFno')).toUpperCase() === 'YES',
      close,
      closeChangePct: close !== null && prevClose ? Number((((close - prevClose) / prevClose) * 100).toFixed(2)) : null,
      slope,
      slopeDelta: slope !== null && prevSlope !== null ? Number((slope - prevSlope).toFixed(2)) : null,
      slopeSeries: list.map((r) => ({ date: str(get(r, 'date')), value: num(get(r, 'slope')), close: num(get(r, 'close')) })),
      obvSignal: str(get(latest, 'obvSignal')).toUpperCase(),
      dailyBreakout: str(get(latest, 'breakout')).toUpperCase(), // breakout for this period (weekly or daily)
      ema9: num(get(latest, 'ema9')),
      ema20: num(get(latest, 'ema20')),
      trend10d: str(get(latest, 'trend')).toUpperCase(), // 10-period price-slope trend
      weeklyRsi: num(get(latest, 'weeklyRsi')),
      dailyRsi: num(get(latest, 'dailyRsi')),
      // Newly qualified this period (didn't qualify the previous one)
      isNew: prev ? !qualifies(prev) : true,
    });
  }

  stocks.sort((a, b) => a.id.localeCompare(b.id));

  // Every ETF in the latest period, whatever its OBV status (for the ETF screener)
  const etfs = [];
  for (const [id, list] of bySymbol) {
    const latest = list[list.length - 1];
    const name = str(get(latest, 'name'));
    if (str(get(latest, 'date')) !== latestDate || !IS_ETF.test(`${id} ${name}`) || EXCLUDE.test(`${id} ${name}`)) continue;
    const prev = list.length > 1 ? list[list.length - 2] : null;
    etfs.push({
      id,
      name,
      close: num(get(latest, 'close')),
      closeSeries: list.map((r) => ({ date: str(get(r, 'date')), close: num(get(r, 'close')) })),
      obvSignal: str(get(latest, 'obvSignal')).toUpperCase(),
      breakout: str(get(latest, 'breakout')).toUpperCase(),
      // OBV signal changed this period (e.g. DISTRIBUTION -> ACCUMULATION)
      signalChanged: prev ? str(get(prev, 'obvSignal')).toUpperCase() !== str(get(latest, 'obvSignal')).toUpperCase() : false,
      ema9: num(get(latest, 'ema9')),
      ema20: num(get(latest, 'ema20')),
      trend10d: str(get(latest, 'trend')).toUpperCase(),
      weeklyRsi: num(get(latest, 'weeklyRsi')),
      dailyRsi: num(get(latest, 'dailyRsi')),
    });
  }
  etfs.sort((a, b) => a.id.localeCompare(b.id));

  // Every F&O symbol in the latest period (for the Alerts page's F&O lists)
  const fnoSymbols = [];
  for (const [id, list] of bySymbol) {
    const latest = list[list.length - 1];
    if (str(get(latest, 'date')) === latestDate && str(get(latest, 'inFno')).toUpperCase() === 'YES') fnoSymbols.push(id);
  }
  fnoSymbols.sort();

  return { asOf: latestDate, period: col.period, dates, totalStocks: bySymbol.size, rowCount: rows.length, stocks, etfs, fnoSymbols };
}

// The tab is rewritten one stock at a time from the top, so a read during a rewrite holds only
// the first stocks (e.g. 81 of 431). Read twice a little apart: if the row count changed, the
// sheet is still being written and the read is marked incomplete.
const SETTLE_MS = 20 * 1000;

// Column index (0-based) -> A1 letters
const colLetter = (i) => {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

/** Latest EOD close per symbol from 'allstocks'. Reads the header row, then only the symbol,
 *  close and date columns. Returns {} if anything fails; the tiles then show no current price. */
export async function readEodCloses(sheets) {
  try {
    let tab = 'allstocks';
    let header;
    try {
      header = (await sheets.spreadsheets.values.get({ spreadsheetId: ALLSTOCKS_SHEET_ID, range: `'${tab}'!1:1` })).data.values?.[0];
    } catch {
      tab = 'all stocks';
      header = (await sheets.spreadsheets.values.get({ spreadsheetId: ALLSTOCKS_SHEET_ID, range: `'${tab}'!1:1` })).data.values?.[0];
    }
    const h = (header || []).map((x) => str(x).toUpperCase());
    const find = (...names) => names.map((n) => h.indexOf(n)).find((i) => i >= 0) ?? -1;
    const idIdx = find('SYMBOL', 'ID') >= 0 ? find('SYMBOL', 'ID') : 2; // column C
    const closeIdx = find('CLOSE_PRICE', 'LTP', 'CLOSE') >= 0 ? find('CLOSE_PRICE', 'LTP', 'CLOSE') : 4; // column E
    const dateIdx = find('DATE');
    const cols = [idIdx, closeIdx, ...(dateIdx >= 0 ? [dateIdx] : [])];
    const res = await sheets.spreadsheets.values.batchGet({
      spreadsheetId: ALLSTOCKS_SHEET_ID,
      ranges: cols.map((i) => `'${tab}'!${colLetter(i)}2:${colLetter(i)}`),
    });
    const [ids = [], closes = [], dates = []] = res.data.valueRanges.map((v) => v.values || []);
    const out = {};
    ids.forEach((row, i) => {
      const id = str(row?.[0]).toUpperCase();
      const close = num(closes[i]?.[0]);
      if (id && close) out[id] = { close, date: str(dates[i]?.[0]) || null };
    });
    return out;
  } catch (e) {
    console.warn('[accumulation-v2] EOD closes unavailable:', e.message);
    return {};
  }
}

async function readSheet() {
  const credentials = getGoogleCredentialsHelper();
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  });
  const sheets = google.sheets({ version: 'v4', auth });
  const read = async () =>
    buildAccumulationV2((await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: RANGE })).data.values);
  const first = await read();
  await new Promise((r) => setTimeout(r, SETTLE_MS));
  const second = await read();
  const settled = first.rowCount === second.rowCount;
  // Fewer stocks than a copy already known to be good: treat as a partial read too
  const shrunk = cached?.complete && second.totalStocks < cached.totalStocks * 0.9;
  const eod = await readEodCloses(sheets);
  const withEod = (s) => ({ ...s, eodClose: eod[s.id]?.close ?? null, eodDate: eod[s.id]?.date ?? null });
  return { ...second, stocks: second.stocks.map(withEod), etfs: second.etfs.map(withEod), eodById: eod, complete: settled && !shrunk };
}

/** The scan's data: today's cached copy, or a fresh read (also used by /api/accumulation-alerts). */
export async function getAccumulationData() {
  const now = Date.now();
  if (cached && cachedDayKey === istDayKey(now)) return cached;
  // Last read was partial: serve it, but only re-read the sheet every few minutes
  if (cached && now - lastIncompleteRead < INCOMPLETE_RETRY_MS) return cached;
  if (!inFlight) {
    inFlight = readSheet()
      .then((data) => {
        if (!data.complete) {
          // Sheet mid-rewrite: don't keep it for the day; try again in a few minutes
          console.warn(`[accumulation-v2] Partial read (${data.totalStocks} stocks, ${data.rowCount} rows); retrying in 5 min.`);
          lastIncompleteRead = Date.now();
          if (!cached || !cached.complete) cached = { ...data, refreshedAt: new Date().toISOString() };
          return cached;
        }
        lastIncompleteRead = 0;
        cached = { ...data, refreshedAt: new Date().toISOString() };
        cachedDayKey = istDayKey(Date.now());
        return cached;
      })
      .catch((error) => {
        if (cached) {
          console.error('[accumulation-v2] Read failed, serving cached copy:', error.message);
          return cached;
        }
        throw error;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=600');
  try {
    // ETFs are served by /api/etf-obv; F&O symbols and EOD closes are for other server routes
    const { etfs, fnoSymbols, eodById, ...data } = await getAccumulationData();
    if (!data.complete) res.setHeader('Cache-Control', 'public, s-maxage=60');
    return res.status(200).json(data);
  } catch (error) {
    console.error('[accumulation-v2] Read failed:', error.message);
    return res.status(500).json({ error: 'Failed to load Accumulation Scan 2.0', message: error.message });
  }
}
