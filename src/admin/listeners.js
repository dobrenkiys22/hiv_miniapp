import { managerMonth } from '../utils/manager-month.mjs';
import { state } from './shared.js';
import { renderSchedGrid } from './schedule.js';
import { renderWishes, renderStatus } from './wishes.js';
import { renderEmpScheduleStrip } from './employee-view.js';
export { resetSchedListener, resetWishesListener };

/* ──────────────────────────────────────
   REALTIME LISTENERS
   ────────────────────────────────────── */
function resetSchedListener() {
  if (state.unsubSched) { state.unsubSched(); state.unsubSched = null; }
  state.unsubSched = state.db.collection('schedules').doc(state.periodKey).onSnapshot(snap => {
    const sd = snap.exists ? snap.data() : {};
    state.schedData    = sd.cells    || {};
    state.mgrSchedData = sd.managers || {};
    if (document.getElementById('screen-manager').classList.contains('active') && state.isMgr) renderSchedGrid();
    if (document.getElementById('screen-emp-view').classList.contains('active') && state.curUser) renderEmpScheduleStrip();
  }, e => console.error('sched listener:', e));
}

function resetWishesListener() {
  if (state.unsubWishes) { state.unsubWishes(); state.unsubWishes = null; }
  state.unsubWishes = state.db.collection('wishes').where('period','in',[state.periodKey,managerMonth(state.appCfg).key]).onSnapshot(snap => {
    state.wishesArr = snap.docs.map(d => d.data());
    if (document.getElementById('screen-manager').classList.contains('active') && state.isMgr) {
      renderWishes(); renderStatus(); renderSchedGrid();
    }
  }, e => console.error('wishes listener:', e));
}
