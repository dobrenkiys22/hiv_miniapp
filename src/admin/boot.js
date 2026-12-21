import { ownerLogin } from './auth.js';
import { state } from './shared.js';
import { initFb } from './firebase.js';
import { showScr, hide, toast } from './ui.js';
import { applyNorms } from './schedule.js';
import { loadManagers } from './managers.js';
import { resetSchedListener } from './listeners.js';
export { boot, buildPeriodKey };

/* ──────────────────────────────────────
   BOOT
   ────────────────────────────────────── */
async function boot(loadMgr) {
  const ok = await initFb();
  if (!ok) return;
  try {
    if (!await ownerLogin()) return;
    const cfgDoc = await state.db.collection('config').doc('main').get();
    if (!cfgDoc.exists) throw Error('Missing configuration');
    state.appCfg = cfgDoc.data();
    if (state.appCfg.norms) applyNorms(state.appCfg.norms);
    if (!state.appCfg.wishDeadline) state.appCfg.wishDeadline = '';
    buildPeriodKey();
    // Load employees
    const snap = await state.db.collection('employees').get();
    state.employees = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    // Assign order to employees that don't have it yet
    let needsSave = false;
    state.employees.forEach((e, i) => {
      if (e.order === undefined || e.order === null) { e.order = i * 10; needsSave = true; }
    });
    if (needsSave) {
      const batch = state.db.batch();
      state.employees.filter(e => e.order % 10 === 0 && e.order / 10 < state.employees.length)
        .forEach(e => batch.update(state.db.collection('employees').doc(e.id), { order: e.order }));
      batch.commit().catch(err => console.error('order save:', err));
    }
    state.employees.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    // Start realtime schedule listener (used by both manager and employee view)
    resetSchedListener();
    // Load managers
    loadManagers();
  } catch(e) {
    document.querySelector('#loading .loading-text').textContent = 'Доступ к базе закрыт или нет соединения';
    document.querySelector('#loading .spinner').hidden = true;
    return;
  }
  state.isMgr = true;
  await loadMgr();
}

function buildPeriodKey() {
  state.periodKey = `${state.appCfg.year}_${state.appCfg.month}_${state.appCfg.periodStart}-${state.appCfg.periodEnd}`;
}
