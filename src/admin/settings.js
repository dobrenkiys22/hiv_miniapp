import { managerMonth } from '../utils/manager-month.mjs';
import { changeCalendar } from './calendar.js';
import { state } from './shared.js';
import { buildPeriodKey } from './boot.js';
import { toast } from './ui.js';
import { renderMgrPeriodLbl, applyNorms, renderSchedGrid } from './schedule.js';
import { renderWishes, renderStatus, renderExceptions } from './wishes.js';
import { renderAdmin } from './settings-view.js';
import { renderVacations } from './vacations.js';
import { resetSchedListener, resetWishesListener } from './listeners.js';
export { syncSub, savePeriodCfg, saveNorms, publishNextPeriod, unpublishNextPeriod, clearWishes, clearExceptions, clearSched };

function syncSub() {
  const dept = document.getElementById('ne-dept').value;
  const sub  = document.getElementById('ne-sub');
  if (dept === 'Ранеры') sub.value = 'Ранеры';
  else if (sub.value === 'Ранеры') sub.value = 'ПРО';
}

async function savePeriodCfg() {
  const upd = {
    month:        document.getElementById('cfg-month').value.trim(),
    year:         parseInt(document.getElementById('cfg-year').value),
    periodStart:  parseInt(document.getElementById('cfg-start').value),
    periodEnd:    parseInt(document.getElementById('cfg-end').value),
    wishDeadline: document.getElementById('cfg-deadline').value || '',
  };
  if (!upd.month || isNaN(upd.year) || isNaN(upd.periodStart) || isNaN(upd.periodEnd)) {
    toast('Заполните все поля'); return;
  }
  try {
    await state.db.collection('config').doc('main').update(upd);
    void changeCalendar({action:'checkNotices'}).catch(()=>{});
    Object.assign(state.appCfg, upd);
    buildPeriodKey();
    // Перезагружаем данные для нового периода через listeners
    const wSnap = await state.db.collection('wishes').where('period','in',[state.periodKey,managerMonth(state.appCfg).key]).get();
    state.wishesArr = wSnap.docs.map(d => d.data());
    resetSchedListener();
    resetWishesListener();
    renderMgrPeriodLbl();
    renderSchedGrid();
    renderWishes();
    renderStatus();
    renderVacations();
    toast('Настройки сохранены');
  } catch(e) { toast('Ошибка сохранения'); }
}

async function saveNorms() {
  const g = id => parseInt(document.getElementById(id)?.value) || 0;
  const norms = {
    wWdU: g('norm-w-wd-U'), wWdD12: g('norm-w-wd-D12'), wWdV: g('norm-w-wd-V'),
    wWeU: g('norm-w-we-U'), wWeD12: g('norm-w-we-D12'), wWeV: g('norm-w-we-V'),
    rWdD12: g('norm-r-wd-D12'), rWdV: g('norm-r-wd-V'),
    rWeD12: g('norm-r-we-D12'), rWeV: g('norm-r-we-V'),
  };
  try {
    await state.db.collection('config').doc('main').update({ norms });
    state.appCfg.norms = norms;
    applyNorms(norms);
    renderSchedGrid();
    toast('Нормы сохранены ✓');
  } catch(e) { console.error(e); toast('Ошибка сохранения'); }
}

async function publishNextPeriod() {
  const month = document.getElementById('np-month').value.trim();
  const year = parseInt(document.getElementById('np-year').value) || new Date().getFullYear();
  const periodStart = parseInt(document.getElementById('np-start').value);
  const periodEnd = parseInt(document.getElementById('np-end').value);
  if (!month || !periodStart || !periodEnd) {
    document.getElementById('np-status').textContent = '⚠️ Заполни все поля';
    return;
  }
  try {
    await state.db.collection('config').doc('main').update({
      nextPeriod: { month, year, periodStart, periodEnd, published: true }
    });
    void changeCalendar({action:'checkNotices'}).catch(()=>{});
    document.getElementById('np-status').textContent = `✅ Опубликовано: ${month} ${year} (${periodStart}–${periodEnd})`;
  } catch(e) {
    document.getElementById('np-status').textContent = '❌ Ошибка: ' + e.message;
  }
}

async function unpublishNextPeriod() {
  try {
    await state.db.collection('config').doc('main').update({ nextPeriod: firebase.firestore.FieldValue.delete() });
    document.getElementById('np-status').textContent = 'Скрыто от сотрудников';
  } catch(e) {
    document.getElementById('np-status').textContent = '❌ Ошибка: ' + e.message;
  }
}

async function clearWishes() {
  if (!confirm(`Удалить все пожелания за период "${state.periodKey}"?\nЭто не удалит расписание.`)) return;
  try {
    const snap = await state.db.collection('wishes').where('period','==',state.periodKey).get();
    if (snap.empty) { toast('Пожелания уже пусты'); return; }
    const batch = state.db.batch();
    snap.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
    state.wishesArr = state.wishesArr.filter(w=>w.period!==state.periodKey);
    renderWishes();
    renderStatus();
    renderSchedGrid();
    toast(`Удалено ${snap.size} пожеланий`);
  } catch(e) { console.error(e); toast('Ошибка удаления'); }
}

async function clearExceptions() {
  if (!confirm('Сбросить все индивидуальные исключения у всех сотрудников?\n(макс. выходных → 3, заметки → пусто)')) return;
  try {
    const batch = state.db.batch();
    state.employees.forEach(emp => {
      batch.update(state.db.collection('employees').doc(emp.id), { managerNote: '', maxConsecutive: 3 });
      emp.managerNote = '';
      emp.maxConsecutive = 3;
    });
    await batch.commit();
    renderExceptions();
    renderAdmin();
    renderSchedGrid();
    toast('Все исключения сброшены');
  } catch(e) { console.error(e); toast('Ошибка'); }
}

async function clearSched() {
  if (!confirm('Очистить график сотрудников за этот период? Дежурства менеджеров сохранятся.')) return;
  try {
    await state.db.collection('schedules').doc(state.periodKey).set({ cells: {} }, {mergeFields:['cells']});
    state.schedData = {};
    renderSchedGrid();
    toast('Расписание очищено');
  } catch(e) { toast('Ошибка'); }
}
