import { DOW } from '../modules/schedule/table.js';
import { db } from '../services/firebase.js';
import { MONTHS_RU } from '../utils/months.js';
import { state } from '../core/state.js';
import { renderMyStripFirebase } from '../modules/schedule/personal.js';
export { loadMgrSchedule };

// ── MANAGER SCHEDULE ──
async function loadMgrSchedule() {
  if (!db || !state.currentManager) return;
  const cont = document.getElementById('mgr-sched-content');
  const nextShiftCont = document.getElementById('mgr-next-shift-container');
  const noSched = () => {
    if (nextShiftCont) nextShiftCont.innerHTML = `<div class="shift-card"><div class="sc-label" style="color:rgba(255,255,255,0.4);">График не составлен</div></div>`;
  };
  try {
    const cfgDoc = await db.collection('config').doc('main').get();
    const cfg = cfgDoc.data() || {};
    const { month, year, periodStart, periodEnd } = cfg;
    if (!month) { noSched(); return; }
    // monthIdx needed for date arithmetic (DOW, new Date)
    const monthIdx = MONTHS_RU[(month || '').toLowerCase()];
    // Use exact same key format as admin.html: "2026_Сентябрь_1-15"
    const schedId = `${year}_${month}_${periodStart}-${periodEnd}`;
    const schedDoc = await db.collection('schedules').doc(schedId).get();
    if (!schedDoc.exists) { noSched(); return; }
    const data = schedDoc.data();
    // Populate global schedule vars so composition + full-hall tabs work for managers
    state._swapSchedCells = data.cells || {};
    state._swapSchedManagerData = data.managers || {};
    state._swapSchedMeta = { year, monthIdx, periodStart, periodEnd, month };
    const mgrData = (state._swapSchedManagerData)[state.currentManager.id];
    if (!mgrData) {
      if (cont) cont.innerHTML = '<div class="card" style="padding:1rem;color:rgba(255,255,255,0.4);text-align:center;">График не составлен</div>';
      noSched(); return;
    }
    const days  = mgrData.days  || {};
    const zones = mgrData.zones || {};
    if (cont) {
      cont.innerHTML = `<div class="section"><div class="s-label">${month} ${year} (${periodStart}–${periodEnd})</div><div id="mgr-strip" class="day-grid"></div></div>`;
      const dowFn = (d) => { const dt = new Date(year, monthIdx, d); return DOW[dt.getDay()]; };
      renderMyStripFirebase('mgr-strip', days, zones, dowFn, periodStart, periodEnd);
    }
    if (nextShiftCont) {
      const today = new Date().getDate();
      const todayMonth = new Date().getMonth();
      const isSameMonth = todayMonth === monthIdx;
      let nextDay = null;
      for (let d = isSameMonth ? Math.max(today, periodStart) : periodStart; d <= periodEnd; d++) {
        if (days[String(d)] && days[String(d)] !== 'В') { nextDay = d; break; }
      }
      if (nextDay) {
        const shift = days[String(nextDay)];
        const zone  = zones[String(nextDay)] || '';
        const dt    = new Date(year, monthIdx, nextDay);
        const dow   = DOW[dt.getDay()];
        const zoneBadge = zone ? `<span style="font-size:0.72rem;padding:0.2rem 0.5rem;border-radius:6px;background:rgba(245,168,62,0.2);color:#f5a83e;margin-left:0.5rem;">${zone}</span>` : '';
        nextShiftCont.innerHTML = `<div class="shift-card"><div class="sc-label">${dow}, ${nextDay} ${month}</div><div class="sc-shift">${shift}${zoneBadge}</div></div>`;
      } else {
        nextShiftCont.innerHTML = `<div class="shift-card"><div class="sc-label" style="color:rgba(255,255,255,0.4);">Смен нет</div></div>`;
      }
    }
  } catch(e) { console.warn('[HiV] loadMgrSchedule error:', e.message); noSched(); }
}
