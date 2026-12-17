import { firebaseConfig } from './config.js';
export { db };
export function usePilot(adapter) { db = adapter; }

let db = null;

try {
  firebase.initializeApp(firebaseConfig);
  db = firebase.firestore();
  db.settings({ experimentalForceLongPolling: true, merge: true });
} catch(e) {
  console.warn('[HiV] Firebase init error:', e.message);
}
