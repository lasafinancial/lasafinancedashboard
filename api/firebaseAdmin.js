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

export { admin };
