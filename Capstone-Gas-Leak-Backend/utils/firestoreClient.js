import admin from 'firebase-admin';
import dotenv from 'dotenv';

dotenv.config();

const useEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST) || process.env.NODE_ENV === 'dev';

if (useEmulator && !process.env.FIRESTORE_EMULATOR_HOST) {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
}

if (!admin.apps.length) {
  if (useEmulator) {
    const projectId = process.env.FIREBASE_PROJECT_ID || 'demo-gasleak';
    admin.initializeApp({ projectId });
    console.log(`Firestore Emulator enabled (${process.env.FIRESTORE_EMULATOR_HOST}, project: ${projectId})`);
  } else {
    const privateKey = process.env.FIREBASE_PRIVATE_KEY
      ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
      : undefined;

    admin.initializeApp({
      credential: admin.credential.cert({
        type: process.env.FIREBASE_TYPE,
        project_id: process.env.FIREBASE_PROJECT_ID,
        private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
        private_key: privateKey,
        client_email: process.env.FIREBASE_CLIENT_EMAIL,
        client_id: process.env.FIREBASE_CLIENT_ID,
        auth_uri: process.env.FIREBASE_AUTH_URI,
        token_uri: process.env.FIREBASE_TOKEN_URI,
        auth_provider_x509_cert_url: process.env.FIREBASE_AUTH_PROVIDER_X509_CERT_URL,
        client_x509_cert_url: process.env.FIREBASE_CLIENT_X509_CERT_URL
      }),
      databaseURL: `https://${process.env.FIREBASE_PROJECT_ID}.firebaseio.com`
    });
  }
}

const db = admin.firestore();
db.settings({ ignoreUndefinedProperties: true });

export default db;
