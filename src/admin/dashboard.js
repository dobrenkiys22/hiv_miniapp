import { managerMonth } from '../utils/manager-month.mjs';
import { state } from './shared.js';
import { showScr, toast } from './ui.js';
import { renderMgrPeriodLbl, renderSchedGrid } from './schedule.js';
import { renderWishes, renderStatus, renderExceptions } from './wishes.js';
import { renderAdmin } from './settings-view.js';
import { renderVacations } from './vacations.js';
import { resetWishesListener } from './listeners.js';
export { loadMgr };

/* ──────────────────────────────────────
   MANAGER — LOAD
   ────────────────────────────────────── */
async function loadMgr() {
  document.getElementById('loading').classList.remove('hidden');
  try {
    // Initial wishes load (non-fatal — если нет прав на wishes, всё равно входим)
    try {
      const wSnap = await state.db.collection('wishes').where('period','in',[state.periodKey,managerMonth(state.appCfg).key]).get();
      state.wishesArr   = wSnap.docs.map(d => d.data());
    } catch(we) {
      console.warn('wishes load failed (check Firestore Rules):', we);
      state.wishesArr = [];
    }
    const steps = [
      ['renderMgrPeriodLbl', renderMgrPeriodLbl],
      ['renderSchedGrid',    renderSchedGrid],
      ['renderWishes',       renderWishes],
      ['renderAdmin',        renderAdmin],
      ['renderStatus',       renderStatus],
      ['renderExceptions',   renderExceptions],
      ['renderVacations',    renderVacations],
    ];
    for (const [name, fn] of steps) {
      try { fn(); } catch(se) { console.error(`loadMgr step [${name}]:`, se); throw se; }
    }
    showScr('screen-manager');
    resetWishesListener();
  } catch(e) {
    console.error('loadMgr FINAL:', e);
    toast('Ошибка загрузки — открой консоль браузера (F12) и скопируй ошибку');
    showScr('screen-login');
  }
  document.getElementById('loading').classList.add('hidden');
}
