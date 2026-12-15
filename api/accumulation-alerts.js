// Alerts screener (admin only): F&O stocks from Accumulation Scan 2.0 whose current price is
// within NEAR_EMA_PCT of the weekly EMA 9 or EMA 20. Checked once per trading day, on the first
// request after the close (POST_CLOSE IST); each alert is saved in Firestore with the time of the
// check, one per stock per day. No push notifications.
import { google } from 'googleapis';
import { getGoogleCredentialsHelper } from './credentialsHelper.js';
import { getAccumulationData } from './accumulation-v2.js';
import { getAdminDb, admin } from './firebaseAdmin.js';

const NEAR_EMA_PCT = 2;
const POST_CLOSE_MINUTES = 15 * 60 + 45; // 3:45 PM IST
const EOD_SHEET_ID = '1zINbPMxpI4qXSFFNuOn6U_dvrSwwPAfxUe2ORPIuj2I'; // 'current' tab: live / day's close
const ALERTS = 'accumulation_alerts';
const META = 'accumulation_alerts_meta';
const MANUAL_MIN_INTERVAL_MS = 10 * 60 * 1000; // "Check now" at most every 10 minutes

const str = (v) => (v ?? '').toString().trim();
const num = (v) => {
  const n = parseFloat(str(v).replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

function istNow() {
  const d = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return {
    dateKey: d.toISOString().slice(0, 10),
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
    weekday: d.getUTCDay() >= 1 && d.getUTCDay() <= 5,
  };
}

/** Close per symbol from the 'current' tab (ID + CLOSE_PRICE columns only). {} on failure. */
async function readCurrentCloses() {
  try {
    const auth = new google.auth.GoogleAuth({
      credentials: getGoogleCredentialsHelper(),
      scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
    });
    const sheets = google.sheets({ version: 'v4', auth });
    const header = ((await sheets.spreadsheets.values.get({ spreadsheetId: EOD_SHEET_ID, range: "'current'!1:1" })).data.values?.[0] || [])
      .map((h) => str(h).toUpperCase());
    const idIdx = header.indexOf('ID');
    const closeIdx = header.indexOf('CLOSE_PRICE');
    if (idIdx < 0 || closeIdx < 0) return {};
    const col = (i) => {
      let s = '';
      for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
      return s;
    };
    const res = await sheets.spreadsheets.values.batchGet({
      spreadsheetId: EOD_SHEET_ID,
      ranges: [`'current'!${col(idIdx)}2:${col(idIdx)}`, `'current'!${col(closeIdx)}2:${col(closeIdx)}`],
    });
    const [ids = [], closes = []] = res.data.valueRanges.map((v) => v.values || []);
    const out = {};
    ids.forEach((row, i) => {
      const id = str(row?.[0]).toUpperCase();
      const close = num(closes[i]?.[0]);
      if (id && close) out[id] = close;
    });
    return out;
  } catch (e) {
    console.warn('[accumulation-alerts] current closes unavailable:', e.message);
    return {};
  }
}

const pctFrom = (price, ema) => (ema ? ((price - ema) / ema) * 100 : null);

/** Today's check, if it hasn't run yet (claims the day in Firestore so it runs only once).
 *  manual: the "Check now" button, any day, at most every MANUAL_MIN_INTERVAL_MS. */
async function runDailyCheck(db, dateKey, manual = false) {
  const metaRef = db.collection(META).doc('lastRun');
  const claimed = await db.runTransaction(async (tx) => {
    const snap = await tx.get(metaRef);
    const meta = snap.exists ? snap.data() : {};
    if (manual) {
      const last = meta.manualAt?.toMillis?.() ?? 0;
      if (Date.now() - last < MANUAL_MIN_INTERVAL_MS) return false;
      tx.set(metaRef, { manualAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
      return true;
    }
    if (meta.dateKey === dateKey) return false;
    tx.set(metaRef, { dateKey, startedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
    return true;
  });
  if (!claimed) return 0;

  const scan = await getAccumulationData();
  const live = await readCurrentCloses();
  const batch = db.batch();
  let count = 0;
  for (const s of scan.stocks || []) {
    if (!s.inFno) continue;
    const price = live[s.id] ?? s.eodClose ?? null;
    if (!price) continue;
    const d9 = pctFrom(price, s.ema9);
    const d20 = pctFrom(price, s.ema20);
    const near9 = d9 !== null && Math.abs(d9) <= NEAR_EMA_PCT;
    const near20 = d20 !== null && Math.abs(d20) <= NEAR_EMA_PCT;
    if (!near9 && !near20) continue;
    batch.set(db.collection(ALERTS).doc(`${dateKey}_${s.id}`), {
      dateKey,
      symbol: s.id,
      name: s.name || null,
      price,
      priceSource: live[s.id] ? 'current' : 'eod',
      eodDate: live[s.id] ? null : s.eodDate || null,
      ema9: s.ema9 ?? null,
      ema20: s.ema20 ?? null,
      nearEma: near9 && near20 ? 'EMA 9 & EMA 20' : near9 ? 'EMA 9' : 'EMA 20',
      distance9Pct: d9 === null ? null : Number(d9.toFixed(2)),
      distance20Pct: d20 === null ? null : Number(d20.toFixed(2)),
      weekEnding: scan.asOf || null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    count++;
  }
  batch.set(metaRef, { ...(manual ? {} : { dateKey }), alerts: count, finishedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  await batch.commit();
  console.log(`[accumulation-alerts] ${dateKey}: ${count} alerts`);
  return count;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const db = getAdminDb();
  if (!db) {
    return res.status(503).json({ error: 'Alerts need FIREBASE_SERVICE_ACCOUNT_KEY (or FIREBASE_SERVICE_ACCOUNT_KEY_BASE64) to be set in Vercel.' });
  }
  try {
    const ist = istNow();
    const manual = req.query?.run === '1';
    if (manual || (ist.weekday && ist.minutes >= POST_CLOSE_MINUTES)) {
      try {
        await runDailyCheck(db, ist.dateKey, manual);
      } catch (e) {
        console.error('[accumulation-alerts] Daily check failed:', e.message);
        // Let a later request retry today's check
        await db.collection(META).doc('lastRun').set(manual ? { manualAt: null, error: e.message } : { dateKey: null, error: e.message }, { merge: true }).catch(() => {});
      }
    }
    const snap = await db.collection(ALERTS).orderBy('createdAt', 'desc').limit(300).get();
    const alerts = snap.docs.map((d) => {
      const a = d.data();
      return { id: d.id, ...a, createdAt: a.createdAt?.toDate?.().toISOString() ?? null };
    });
    return res.status(200).json({ alerts, nearEmaPct: NEAR_EMA_PCT });
  } catch (e) {
    console.error('[accumulation-alerts] Failed:', e.message);
    return res.status(500).json({ error: 'Failed to load alerts', message: e.message });
  }
}
