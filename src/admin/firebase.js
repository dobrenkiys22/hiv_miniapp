import { firebaseConfig } from '../services/config.js';
import { state } from './shared.js';
import { showScr, hide, toast } from './ui.js';
export { saveSetup, initFb };

/* ──────────────────────────────────────
   FIREBASE SETUP
   ────────────────────────────────────── */
function fbCfgKey() { return 'hv_firebase_config'; }

function saveSetup() {
  const cfg = {
    apiKey:            document.getElementById('fb-ak').value.trim(),
    authDomain:        document.getElementById('fb-ad').value.trim(),
    projectId:         document.getElementById('fb-pid').value.trim(),
    storageBucket:     document.getElementById('fb-sb').value.trim(),
    messagingSenderId: document.getElementById('fb-ms').value.trim(),
    appId:             document.getElementById('fb-ai').value.trim(),
  };
  if (!cfg.apiKey || !cfg.projectId) { toast('Введите хотя бы API Key и Project ID'); return; }
  localStorage.setItem(fbCfgKey(), JSON.stringify(cfg));
  location.reload();
}

async function initFb() {
  const cfg = firebaseConfig;
  if (!cfg) { showScr('screen-setup'); hide('loading'); return false; }
  try {
    if (!firebase.apps.length) firebase.initializeApp(cfg);
    state.db = firebase.firestore();
    return true;
  } catch(e) {
    console.error('Firebase init:', e);
    showScr('screen-setup'); hide('loading'); return false;
  }
}
