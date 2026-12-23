import {state} from './shared.js';
import {toast} from './ui.js';
import {managerMonth,selectedMonth,legacyRows} from '../utils/manager-month.mjs';

const picker = document.getElementById('manager-month');
const table = document.getElementById('sched-tbl');
let active = null;
export const currentMonth = () => active;

function closeMonth() {
  active?.stop?.();
  active = null;
  document.getElementById('cell-popup').classList.remove('open');
}

export async function oldRows(cfg) {
  const snapshot = await state.db.collection('schedules').get();
  const parts = [];
  for (const doc of snapshot.docs) {
    const [year,month,range] = doc.id.split('_');
    if (+year !== cfg.year || month?.toLowerCase() !== cfg.month || !range) continue;
    const [start,end] = range.split('-').map(Number);
    parts.push({managers:doc.data().managers,start,end,current:doc.id===state.periodKey});
  }
  // Prefer the active period, then the more specific half over old full-month drafts.
  parts.sort((a,b)=>a.current-b.current || (b.end-b.start)-(a.end-a.start));
  return legacyRows(parts);
}

export function setupMonthSelector(render) {
  const staff = document.getElementById('staff-period');
  const managers = document.getElementById('manager-period');
  function select(monthly) {
    closeMonth();
    staff.setAttribute('aria-pressed',String(!monthly));
    managers.setAttribute('aria-pressed',String(monthly));
    picker.hidden = !monthly;
    if (!monthly) return render();
    if (!picker.value) picker.value = managerMonth(state.appCfg).iso;
    const cfg = selectedMonth(picker.value);
    const ref = state.db.collection('schedules').doc(cfg.key);
    const view = active = {cfg,ref,rows:null,wishes:[]};
    render();
    table.textContent = 'Загрузка…';
    function failed() {
      if (active !== view) return;
      view.rows = null;
      table.textContent = 'Не удалось загрузить месяц. Выбери его заново.';
    }
    const stopSchedule = ref.onSnapshot(async snap=>{
      const revision = view.revision = Symbol();
      try {
        const rows = snap.exists ? snap.data().managers : await oldRows(cfg);
        if (active !== view || revision !== view.revision) return;
        view.rows = rows || {};
        render();
      } catch { failed(); }
    },failed);
    const stopWishes = state.db.collection('wishes').where('period','==',cfg.key).onSnapshot(snap=>{
      if (active !== view) return;
      view.wishes = snap.docs.map(d=>d.data()).filter(w=>w.period===cfg.key);
      render();
    },()=>toast('Не удалось загрузить пожелания менеджеров'));
    view.stop = () => { stopSchedule(); stopWishes(); };
  }
  staff.onclick = () => select(false);
  managers.onclick = picker.onchange = () => select(true);
}

export const managerShifts = ['У','В','Х',''];

export async function saveManagerCell(field,value) {
  if (field === 'days' && !managerShifts.includes(value)) return;
  const view = active;
  if (!view?.rows) return;
  const {popupEmpId:id,popupDay:day} = state;
  try {
    await state.db.runTransaction(async tx=>{
      const snap = await tx.get(view.ref);
      const managers = snap.exists ? snap.data().managers : structuredClone(view.rows);
      const row = managers[id] ??= {};
      (row[field] ??= {})[day] = value;
      tx.set(view.ref,{cells:{},managers});
    });
  } catch { toast('Не удалось сохранить смену менеджера'); }
}
