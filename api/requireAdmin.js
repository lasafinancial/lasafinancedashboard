// Lets a request through only for a signed-in user whose Firestore profile has the 'admin' tier, the
// same rule as AdminRoute on the site. The browser sends its Firebase ID token as a Bearer token: its
// signature is checked against Google's public keys, then the profile is read from Firestore with that
// same token, as the site itself does. No server key is used, as the server's service account can
// belong to another project than the one users sign in to.
import { google } from 'googleapis';

const PROJECT_ID = process.env.VITE_FIREBASE_PROJECT_ID || 'lasa-dashboard-2f21d';
const PROFILE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/`;

const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const CERTS_MS = 60 * 60 * 1000;

let certs = null;
let certsAt = 0;

/** Google's public keys for Firebase ID tokens (they rotate, so kept for an hour) */
async function getCerts() {
  if (!certs || Date.now() - certsAt > CERTS_MS) {
    const r = await fetch(CERTS_URL, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`Google keys HTTP ${r.status}`);
    certs = await r.json();
    certsAt = Date.now();
  }
  return certs;
}

/** User id from a token signed by Google, unexpired and issued for this project; throws otherwise */
async function verifiedUid(token, keys) {
  const ticket = await new google.auth.OAuth2().verifySignedJwtWithCertsAsync(token, keys, PROJECT_ID, [
    `https://securetoken.google.com/${PROJECT_ID}`,
  ]);
  const uid = ticket.getPayload()?.sub;
  if (!uid) throw new Error('No user id in the token');
  return uid;
}

/** True for an admin. Otherwise sends the 401 / 403 / 503 response and returns false. */
export async function requireAdmin(req, res) {
  // Admin-only data must not be kept by the CDN or a shared cache
  res.setHeader('Cache-Control', 'private, no-store');
  const deny = (status, error) => {
    res.status(status).json({ error });
    return false;
  };
  const token = /^Bearer (\S+)$/.exec(req.headers?.authorization || '')?.[1];
  if (!token) return deny(401, 'Sign in required');
  let keys;
  try {
    keys = await getCerts();
  } catch (e) {
    console.error('[requireAdmin]', e.message);
    return deny(503, 'Admin check unavailable');
  }
  let uid;
  try {
    uid = await verifiedUid(token, keys);
  } catch (e) {
    // The library's message can include the token, so keep only its start
    console.warn('[requireAdmin] Token rejected:', String(e.message).slice(0, 40));
    return deny(401, 'Sign in required');
  }
  try {
    const r = await fetch(PROFILE_URL + encodeURIComponent(uid), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    if (r.status === 401) return deny(401, 'Sign in required');
    if (r.status === 403 || r.status === 404) return deny(403, 'Admins only');
    if (!r.ok) throw new Error(`Firestore HTTP ${r.status}`);
    const { fields } = await r.json();
    if (fields?.tier?.stringValue === 'admin' && !fields.isDeactivated?.booleanValue) return true;
  } catch (e) {
    console.error('[requireAdmin] Profile read failed:', e.message);
    return deny(503, 'Admin check unavailable');
  }
  return deny(403, 'Admins only');
}
