import { EMPLOYEES } from '../services/employees.js';
import { state } from '../core/state.js';
import { DAYS_RU, MONTHS_RU_GEN } from '../utils/months.js';
import { saveMgrSession, clearMgrSession } from '../core/session.js';
import { loadMgrSchedule } from './schedule.js';
import { renderMgrTasksTab } from './tasks.js';
import { renderMgrEventsTab, renderMgrMiniEvents } from './events.js';
import { saveMgrTelegramId } from '../services/telegram.js';
export { loginManager, doManagerLogout };

function loginManager(mgr) {
  state.currentManager = mgr;
  saveMgrSession(mgr);
  // Автоматически сохраняем Telegram ID при входе
  saveMgrTelegramId(mgr.id);
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app-screen').style.display = 'none';
  document.getElementById('manager-app-screen').style.display = '';
  const greet = document.getElementById('mgr-greeting-name');
  if (greet) greet.textContent = 'Привет, ' + mgr.name + ' 👋';
  const now = new Date();
  const dateEl = document.getElementById('mgr-greeting-date');
  if (dateEl) dateEl.textContent = DAYS_RU[now.getDay()] + ', ' + now.getDate() + ' ' + MONTHS_RU_GEN[now.getMonth()];
  try { loadMgrSchedule(); } catch(e) {}
  try { renderMgrTasksTab(); } catch(e) {}
  try { renderMgrEventsTab(); } catch(e) {}
  try { renderMgrMiniEvents(); } catch(e) {}
  try {
    const sel = document.getElementById('mgr-task-emp');
    if (sel && EMPLOYEES.length) {
      sel.innerHTML = '<option value="">— выбери сотрудника —</option>';
      [...EMPLOYEES].sort((a,b) => (a.fullName||a.name).localeCompare(b.fullName||b.name,'ru'))
        .forEach(e => { sel.innerHTML += `<option value="${e.id}">${e.fullName || e.name}</option>`; });
    }
  } catch(e) {}
}

function doManagerLogout() {
  state.currentManager = null;
  clearMgrSession();
  document.getElementById('manager-app-screen').style.display = 'none';
  document.getElementById('login-screen').style.display = '';
}
