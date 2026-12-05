// Firebase Admin, initialised only from the Vercel environment variable
// FIREBASE_SERVICE_ACCOUNT_KEY_BASE64 (the service-account JSON, base64-encoded).
// No key is embedded in code. Returns null when the variable is missing or invalid.
import admin from 'firebase-admin';

export function getAdminDb() {
  if (!admin.apps.length) {
    const b64 = process.env.FIREBASE_SERVICE_ACCOUNT_KEY_BASE64;
    if (!b64) return null;
    try {
      const creds = JSON.parse(Buffer.from(b64, 'base64').toString('utf-8'));
      if (creds?.private_key) creds.private_key = creds.private_key.replace(/\\n/g, '\n').trim();
      admin.initializeApp({ credential: admin.credential.cert(creds), projectId: creds.project_id });
    } catch (e) {
      console.error('[firebaseAdmin] Invalid FIREBASE_SERVICE_ACCOUNT_KEY_BASE64:', e.message);
      return null;
    }
  }
  return admin.firestore();
}

export { admin };
