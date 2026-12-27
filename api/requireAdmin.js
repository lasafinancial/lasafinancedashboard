// Lets a request through only for a signed-in user whose Firestore profile has the 'admin' tier, the
// same rule as AdminRoute on the site. The browser sends its Firebase ID token as a Bearer token.
import { admin, getAdminDb } from './firebaseAdmin.js';

/** True for an admin. Otherwise sends the 401 / 403 / 503 response and returns false. */
export async function requireAdmin(req, res) {
  // Admin-only data must not be kept by the CDN or a shared cache
  res.setHeader('Cache-Control', 'private, no-store');
  const token = /^Bearer (.+)$/.exec(req.headers?.authorization || '')?.[1];
  if (!token) {
    res.status(401).json({ error: 'Sign in required' });
    return false;
  }
  const db = getAdminDb();
  if (!db) {
    res.status(503).json({ error: 'Admin check unavailable' });
    return false;
  }
  let uid;
  try {
    uid = (await admin.auth().verifyIdToken(token)).uid;
  } catch (e) {
    console.warn('[requireAdmin] Token rejected:', e.code || e.message);
    res.status(401).json({ error: 'Sign in required' });
    return false;
  }
  try {
    const profile = (await db.collection('users').doc(uid).get()).data();
    if (profile?.tier === 'admin' && !profile.isDeactivated) return true;
  } catch (e) {
    console.error('[requireAdmin] Profile read failed:', e.message);
    res.status(503).json({ error: 'Admin check unavailable' });
    return false;
  }
  res.status(403).json({ error: 'Admins only' });
  return false;
}
