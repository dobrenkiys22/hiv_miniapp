import { renderFullTable } from './table.js';
import { renderNextShiftComposition } from './team.js';
import { db } from '../../services/firebase.js';
import { MONTHS_RU } from '../../utils/months.js';
import { state } from '../../core/state.js';
import { renderMyStripFirebase } from './personal.js';
import { renderNextShift, renderMiniEvents } from '../home/index.js';
export { loadAndRenderSchedule };

// Загружаем и рендерим расписание текущего периода из Firestore (с real-time обновлением)
async function loadAndRenderSchedule(employeeDocId) {
  // Отписываемся от предыдущего listener
  if (state._scheduleUnsubscribe) { state._scheduleUnsubscribe(); state._scheduleUnsubscribe = null; }

  const shiftContainer = document.getElementById('next-shift-container');
  if (!db) {
    if (shiftContainer) shiftContainer.innerHTML = `<div class="shift-card"><div class="sc-label" style="color:rgba(255,255,255,0.4);">Нет связи с сервером</div></div>`;
    renderMiniEvents();
    return;
  }

  try {
    const cfgSnap = await db.collection('config').doc('main').get();
    if (!cfgSnap.exists) {
      if (shiftContainer) shiftContainer.innerHTML = `<div class="shift-card"><div class="sc-label" style="color:rgba(255,255,255,0.4);">Расписание не настроено</div></div>`;
      renderMiniEvents();
      return;
    }
    const cfg = cfgSnap.data();
    const { month, year, periodStart, periodEnd } = cfg;
    const nextPeriod = cfg.nextPeriod || null;
    const monthIdx = MONTHS_RU[month.toLowerCase()] ?? 8;
    const schedId = `${year}_${month}_${periodStart}-${periodEnd}`;

    // Two-period logic
    const todayForPeriod = new Date().getDate();
    const todayMonth = new Date().getMonth(); // 0-indexed
    const curMonthIdx = MONTHS_RU[month.toLowerCase()] ?? todayMonth;
    let showNextPeriod = null;
    if (nextPeriod && nextPeriod.published) {
      const npMonthIdx = MONTHS_RU[(nextPeriod.month||'').toLowerCase()] ?? -1;
      // Next period is in the future: show both if today < nextPeriod.periodStart (same month)
      // or if current month hasn't ended yet and next period is in a different month
      const sameMonth = npMonthIdx === curMonthIdx;
      const nextStarted = sameMonth ? (todayForPeriod >= nextPeriod.periodStart) : (todayMonth >= npMonthIdx || (todayMonth > curMonthIdx));
      if (!nextStarted) {
        showNextPeriod = nextPeriod; // show both
      }
      // If next period has started, don't show current (admin should update config.main)
    }

    const labelEl = document.getElementById('sched-period-label');
    const empName = state.currentEmployee ? state.currentEmployee.name : '';
    if (labelEl) labelEl.textContent = `${month} ${year} (${periodStart}–${periodEnd}) — ${empName}`;

    // onSnapshot — обновление в реальном времени
    state._scheduleUnsubscribe = db.collection('schedules').doc(schedId).onSnapshot(snap => {
      const snapData = snap.exists ? snap.data() : {};
      const cells = snapData.cells || {};
      // Сохраняем для функции обмена сменами
      state._swapSchedCells = cells;
      state._swapSchedManagerData = snapData.managers || {};
      state._swapSchedId = schedId;
      state._swapSchedMeta = { year, monthIdx, periodStart, periodEnd, month };
      const empData = cells[employeeDocId] || {};
      const days = empData.days || {};
      const zones = empData.zones || {};
      function dowFn(d) { return new Date(year, monthIdx, d).getDay(); }
      renderMyStripFirebase('my-strip', days, zones, dowFn, periodStart, periodEnd);
      renderNextShift(days, year, monthIdx, periodStart, periodEnd);
      // Next period rendering
      const npSection = document.getElementById('next-period-section');
      if (showNextPeriod && npSection) {
        npSection.style.display = '';
        const npLabel = document.getElementById('next-period-label');
        if (npLabel) npLabel.textContent = `${showNextPeriod.month} ${showNextPeriod.year} (${showNextPeriod.periodStart}–${showNextPeriod.periodEnd})`;
        // Load next period schedule
        const npSchedId = `${showNextPeriod.year}_${showNextPeriod.month}_${showNextPeriod.periodStart}-${showNextPeriod.periodEnd}`;
        if (db) {
          db.collection('schedules').doc(npSchedId).get().then(npSnap => {
            const npCells = npSnap.exists ? (npSnap.data().cells || {}) : {};
            const npEmpData = npCells[employeeDocId] || {};
            const npDays = npEmpData.days || {};
            const npZones = npEmpData.zones || {};
            const npMonthIdx = MONTHS_RU[(showNextPeriod.month||'').toLowerCase()] ?? 8;
            function npDowFn(d) { return new Date(showNextPeriod.year, npMonthIdx, d).getDay(); }
            renderMyStripFirebase('my-strip-next', npDays, npZones, npDowFn, showNextPeriod.periodStart, showNextPeriod.periodEnd);
          }).catch(e => console.warn('[HiV] next period load error:', e.message));
        }
      } else if (npSection) {
        npSection.style.display = 'none';
      }
      // Live-обновление открытых вкладок "Весь зал" и "Состав смены"
      const activeSub = ['mine','next','all'].find(id => {
        const el = document.getElementById('sub-' + id);
        return el && el.style.display !== 'none';
      });
      if (activeSub === 'all')  renderFullTable();
      if (activeSub === 'next') renderNextShiftComposition();
    }, err => console.log('[HiV] onSnapshot error:', err.message));

    const prevSection = document.getElementById('sched-prev-section');
    if (prevSection) prevSection.style.display = 'none';

  } catch(e) {
    console.log('[HiV] Schedule load error:', e.message);
    if (shiftContainer) shiftContainer.innerHTML = `<div class="shift-card"><div class="sc-label" style="color:rgba(255,255,255,0.4);">Ошибка загрузки</div></div>`;
    const labelEl = document.getElementById('sched-period-label');
    if (labelEl) labelEl.textContent = 'Ошибка загрузки расписания';
    renderMiniEvents();
  }
}
