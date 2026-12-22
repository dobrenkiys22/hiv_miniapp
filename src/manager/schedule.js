import { DOW } from '../modules/schedule/table.js';
import { db } from '../services/firebase.js';
import { MONTHS_RU, MONTHS_RU_GEN, DAYS_RU, scheduleToday } from '../utils/months.js';
import { state } from '../core/state.js';
import { managerShift, isWork } from '../modules/schedule/composition.js';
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
    const months = [{ month:cfg, row:data.managers?.[state.currentManager.id] }];
    if (db.upcomingManager) months.push(db.upcomingManager);
    cont?.replaceChildren();
    let upcoming = null;
    for (const {month:period, row} of months) {
      const idx = MONTHS_RU[period.month.toLowerCase()];
      const today = scheduleToday(period.year, idx);
      const end = new Date(period.year, idx + 1, 0).getDate();
      const section = document.createElement('div');
      section.className = 'section';
      const title = document.createElement('div');
      title.className = 's-label';
      title.textContent = period.month + ' ' + period.year;
      const list = document.createElement('div');
      list.id = period === cfg ? 'mgr-strip' : 'mgr-next-strip';
      list.className = 'mgr-work-list';
      for (let d = 1; d <= end; d++) {
        const value = row?.days?.[d];
        if (!isWork(value)) continue;
        const shift = managerShift(value);
        const weekday = new Date(period.year, idx, d).getDay();
        const zone = row.zones?.[d];
        if (!upcoming && d >= today) upcoming = { shift, zone, date:DOW[weekday] + ', ' + d + ' ' + MONTHS_RU_GEN[idx] };
        const item = document.createElement('div');
        item.className = 'mgr-work' + (d === today ? ' today' : d < today ? ' past' : '');
        item.innerHTML = '<b></b><span></span><strong></strong>';
        item.firstChild.textContent = d;
        item.children[1].textContent = DAYS_RU[weekday] + (d === today ? ' · сегодня' : '');
        if (zone) {
          const note = document.createElement('small');
          note.textContent = zone;
          item.children[1].append(note);
        }
        item.lastChild.textContent = shift;
        list.append(item);
      }
      if (!list.childElementCount) list.textContent = row ? 'Смен нет' : 'График не составлен';
      section.append(title, list);
      cont?.append(section);
    }
    if (nextShiftCont) {
      if (!upcoming && !months.some(m => m.row)) return noSched();
      nextShiftCont.innerHTML = '<div class="shift-card"><div class="sc-label"></div><div class="sc-shift"></div></div>';
      nextShiftCont.querySelector('.sc-label').textContent = upcoming?.date || 'Смен нет';
      if (upcoming) nextShiftCont.querySelector('.sc-shift').textContent =
        [upcoming.shift, upcoming.zone].filter(Boolean).join(' · ');
    }
  } catch(e) { console.warn('[HiV] loadMgrSchedule error:', e.message); noSched(); }
}
