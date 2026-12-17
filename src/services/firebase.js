import { firebaseConfig } from './config.js';
export { db };

let db = null;

try {
  firebase.initializeApp(firebaseConfig);
  db = firebase.firestore();
  db.settings({ experimentalForceLongPolling: true, merge: true });
} catch(e) {
  console.warn('[HiV] Firebase init error:', e.message);
}
