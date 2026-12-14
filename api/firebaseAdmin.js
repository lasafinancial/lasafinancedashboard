// Firebase Admin, initialised only from a Vercel environment variable. No key is embedded in code.
// Accepts either:
//   FIREBASE_SERVICE_ACCOUNT_KEY         the service-account JSON as plain text
//   FIREBASE_SERVICE_ACCOUNT_KEY_BASE64  the same JSON, base64-encoded
// Returns null when neither is set or valid.
import admin from 'firebase-admin';

function readServiceAccount() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_KEY || '').trim();
  const b64 = (process.env.FIREBASE_SERVICE_ACCOUNT_KEY_BASE64 || '').trim();
  const candidates = [];
  if (raw) {
    // Strip surrounding quotes if the value was pasted with them
    const unquoted = /^(['"]).*\1$/s.test(raw) ? raw.slice(1, -1) : raw;
    candidates.push(unquoted);
    // Also allow base64 pasted under the plain name
    candidates.push(Buffer.from(unquoted, 'base64').toString('utf-8'));
  }
  if (b64) candidates.push(Buffer.from(b64, 'base64').toString('utf-8'));
  for (const text of candidates) {
    try {
      const creds = JSON.parse(text);
      if (creds?.private_key && creds?.client_email) {
        creds.private_key = creds.private_key.replace(/\\n/g, '\n').trim();
        return creds;
      }
    } catch {
      // try the next form
    }
  }
  return null;
}

export function getAdminDb() {
  if (!admin.apps.length) {
    const creds = readServiceAccount();
    if (!creds) {
      console.error('[firebaseAdmin] FIREBASE_SERVICE_ACCOUNT_KEY(_BASE64) is missing or not a valid service-account key.');
      return null;
    }
    admin.initializeApp({ credential: admin.credential.cert(creds), projectId: creds.project_id });
  }
  return admin.firestore();
}

const ADMIN_CHECK_MS = 60 * 1000;
const adminUntil = new Map(); // uid -> time its last successful admin check expires

/** Wraps an API handler so only signed-in users with the 'admin' tier get a response. The caller
 *  sends its Firebase ID token as "Authorization: Bearer <token>". Anything that can't be checked
 *  is refused. Responses are never cached by browsers or the CDN. */
export function requireAdmin(handler) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const db = getAdminDb();
    if (!db) return res.status(503).json({ error: 'Admin check unavailable' });
    const token = (req.headers?.authorization || '').match(/^Bearer (.+)$/)?.[1];
    if (!token) return res.status(401).json({ error: 'Sign in required' });
    let uid;
    try {
      uid = (await admin.auth().verifyIdToken(token)).uid;
    } catch {
      return res.status(401).json({ error: 'Sign in required' });
    }
    if (!((adminUntil.get(uid) ?? 0) > Date.now())) {
      adminUntil.delete(uid);
      try {
        const user = (await db.collection('users').doc(uid).get()).data();
        if (user?.tier !== 'admin' || user.isDeactivated) return res.status(403).json({ error: 'Admins only' });
      } catch (e) {
        console.error('[requireAdmin] Check failed:', e.message);
        return res.status(503).json({ error: 'Admin check unavailable' });
      }
      adminUntil.set(uid, Date.now() + ADMIN_CHECK_MS);
    }
    return handler(req, res);
  };
}

export { admin };
