import { welcome } from '../modules/aji/index.js';
import { managerGuide } from '../modules/aji/manager.js';
import { setupWishes } from '../modules/wishes/index.js';
import { db } from '../services/firebase.js';
import { renderReviews } from './reviews.js';
import { exitProfile } from '../core/session.js';
import { EMPLOYEES } from '../services/employees.js';
import { state } from '../core/state.js';
import { DAYS_RU, MONTHS_RU_GEN } from '../utils/months.js';
import { loadMgrSchedule } from './schedule.js';
import { setupTasks, renderMgrTasksTab } from './tasks.js';
import { setupEvents, renderMgrEventsTab, renderMgrMiniEvents } from './events.js';
export { loginManager, doManagerLogout };

function loginManager(mgr) {
  state.currentManager = mgr;
  // Reuse the live calendar and the event sheet for the active profile.
  document.getElementById('mgr-mini-events').closest('.section')
    .before(document.getElementById('bday-card').closest('.section'));
  document.getElementById('manager-app-screen').append(document.getElementById('ev-modal'));
  setupEvents();
  setupTasks();
  if(db.isWork){
    const refresh=()=>{ renderReviews(); renderMgrTasksTab(); loadMgrSchedule(); renderMgrEventsTab(); };
    document.addEventListener('hiv-calendar',refresh);
    renderReviews();
  }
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
  const tab=new URLSearchParams(location.search).get('tab');
  setupWishes(true,tab==='wishes');
  welcome(mgr.id,!tab,managerGuide());
  if(['sched','tasks','events'].includes(tab)){
    document.querySelector(`#mgr-tab-bar [data-mgr-tab="${tab}"]`)?.click();
  }
}

function doManagerLogout() {
  exitProfile();
}
