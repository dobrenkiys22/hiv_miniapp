export { getSession, saveSession, clearSession, saveMgrSession, clearMgrSession, getMgrSession };

const MGR_SESSION_KEY = 'hiv_mgr_session';

// ── AUTH ──
const SESSION_KEY = 'hiv_session_v1';

function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch(e) { return null; }
}

function saveSession(employee) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ id: employee.id, pin: employee.password, ts: Date.now() }));
  } catch(e) {}
}

function clearSession() {
  try { localStorage.removeItem(SESSION_KEY); } catch(e) {}
}

// ── MANAGER SESSION ──
function saveMgrSession(mgr) {
  try { localStorage.setItem(MGR_SESSION_KEY, JSON.stringify({ id: mgr.id, ts: Date.now() })); } catch(e) {}
}

function clearMgrSession() {
  try { localStorage.removeItem(MGR_SESSION_KEY); } catch(e) {}
}

function getMgrSession() {
  try {
    const s = JSON.parse(localStorage.getItem(MGR_SESSION_KEY) || 'null');
    if (!s) return null;
    if (Date.now() - s.ts > 30 * 24 * 3600 * 1000) { clearMgrSession(); return null; }
    return s;
  } catch(e) { return null; }
}
