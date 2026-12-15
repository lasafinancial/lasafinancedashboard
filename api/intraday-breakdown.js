// Intraday Breakdown screener: rows from the EOD workbook's breakdown tab (found by its gid, so a
// rename doesn't break it) for the latest two dates in the tab, newest date first. The tab's own
// header row decides the columns, so a column added in the sheet shows up without a code change.
// Re-read every 5 minutes during market hours, else every hour.
import { google } from 'googleapis';
import { getGoogleCredentialsHelper } from './credentialsHelper.js';
import { parseDate } from './possible-trades.js';

const SHEET_ID = '1zINbPMxpI4qXSFFNuOn6U_dvrSwwPAfxUe2ORPIuj2I';
const TAB_GID = 2099654803;
const DATES_SHOWN = 2;

let cached = null;
let cachedAt = 0;
let inFlight = null;

const str = (v) => (v ?? '').toString().trim();

/** Sheet date cell -> UTC midnight ms, or null. Also takes Sheets serial numbers and "Dec 15, 2026". */
export function dateMs(v) {
  const s = str(v);
  if (!s) return null;
  const d = parseDate(s);
  if (d) return d.getTime();
  if (/^\d{5}(\.\d+)?$/.test(s)) return Math.floor(+s) * 86400000 - 25569 * 86400000;
  if (/[A-Za-z]{3}/.test(s) && /\d{4}/.test(s)) {
    const t = Date.parse(`${s} UTC`);
    if (Number.isFinite(t)) {
      const x = new Date(t);
      return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
    }
  }
  return null;
}

/** "9:45", "09:45:00", "2:15 PM", "2026-12-15 10:05" -> minutes since midnight, else -1 */
function timeMinutes(v) {
  const m = str(v).match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/);
  if (!m) return -1;
  let h = +m[1];
  if (m[3]) h = (h % 12) + (/p/i.test(m[3]) ? 12 : 0);
  return h * 60 + +m[2];
}

/** Tab rows -> header + rows of the latest DATES_SHOWN dates, newest date (then newest time) first. */
export function parseBreakdown(values) {
  const rows = values || [];
  const headerAt = rows.findIndex((r) => {
    const cells = (r || []).map((c) => str(c).toUpperCase());
    return cells.some((c) => c === 'SYMBOL' || c === 'STOCK' || c === 'TICKER') && cells.some((c) => c === 'DATE' || c.startsWith('DATE'));
  });
  if (headerAt < 0) return { headers: [], dates: [], rows: [] };
  const header = rows[headerAt].map(str);
  const up = header.map((h) => h.toUpperCase());
  const dateCol = up.findIndex((h) => h === 'DATE') >= 0 ? up.findIndex((h) => h === 'DATE') : up.findIndex((h) => h.startsWith('DATE'));
  const symCol = ['SYMBOL', 'STOCK', 'TICKER'].map((h) => up.indexOf(h)).find((i) => i >= 0);
  const timeCol = up.findIndex((h) => h === 'TIME' || h.includes('TIME'));

  const parsed = [];
  for (const r of rows.slice(headerAt + 1)) {
    const ms = dateMs(r?.[dateCol]);
    const symbol = str(r?.[symCol]).toUpperCase().replace(/\.NS$/, '').replace(/^NSE:/, '');
    if (ms === null || !/[A-Z]/.test(symbol)) continue;
    parsed.push({ ms, symbol, time: timeCol >= 0 ? timeMinutes(r?.[timeCol]) : -1, cells: header.map((_, i) => str(r?.[i])) });
  }
  const dates = [...new Set(parsed.map((p) => p.ms))].sort((a, b) => b - a).slice(0, DATES_SHOWN);

  // Leave out columns that have no heading and no values in the rows shown
  const kept = parsed.filter((p) => dates.includes(p.ms));
  const cols = header.map((h, i) => i).filter((i) => header[i] || kept.some((p) => p.cells[i]));
  // Same stock at the same date and time twice (a rerun): keep one
  const seen = new Set();
  const out = kept
    .map((p, order) => ({ ...p, order }))
    .sort((a, b) => b.ms - a.ms || b.time - a.time || a.order - b.order)
    .filter((p) => {
      const key = cols.map((i) => p.cells[i]).join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((p) => ({ symbol: p.symbol, date: p.cells[dateCol], dateMs: p.ms, cells: cols.map((i) => p.cells[i]) }));

  return {
    headers: cols.map((i) => header[i] || `Column ${i + 1}`),
    dateIndex: cols.indexOf(dateCol),
    symbolIndex: cols.indexOf(symCol),
    dates: dates.map((ms) => ({ dateMs: ms, label: out.find((r) => r.dateMs === ms)?.date ?? '', count: out.filter((r) => r.dateMs === ms).length })),
    rows: out,
  };
}

function marketHours() {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  const day = ist.getUTCDay();
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return day >= 1 && day <= 5 && mins >= 9 * 60 && mins <= 16 * 60;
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
  const values = (await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `'${tab}'!A:AZ` })).data.values;
  return { tab, ...parseBreakdown(values), checkedAt: new Date().toISOString() };
}

export default async function handler(req, res) {
  const maxAge = marketHours() ? 5 * 60 * 1000 : 60 * 60 * 1000;
  res.setHeader('Cache-Control', `public, s-maxage=${maxAge / 1000}, stale-while-revalidate=60`);
  if (cached && Date.now() - cachedAt < maxAge) return res.status(200).json(cached);
  try {
    if (!inFlight) {
      inFlight = build()
        .then((data) => {
          // An empty read means the tab is being rewritten: keep the last good copy
          if (!data.rows.length && cached) return cached;
          cached = data;
          cachedAt = Date.now();
          return data;
        })
        .finally(() => {
          inFlight = null;
        });
    }
    return res.status(200).json(await inFlight);
  } catch (e) {
    console.error('[intraday-breakdown] Failed:', e.message);
    if (cached) return res.status(200).json(cached);
    return res.status(500).json({ error: 'Intraday breakdown unavailable', message: e.message });
  }
}

