import { welcome } from '../modules/aji/index.js';
import { exitProfile } from './session.js';
export { loginEmployee, doLogout };
import { state } from './state.js';
import { loadAndRenderSchedule } from '../modules/schedule/load.js';
import { DAYS_RU, MONTHS_RU_GEN } from '../utils/months.js';
import { renderAchTab } from '../modules/achievements/index.js';
import { startEmpDocListener, startSwapRequestsListener } from '../modules/swaps/index.js';

function loginEmployee(employee) {
  state.currentEmployee = employee;
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app-screen').style.display = '';
  // Гарантируем видимость таб-бара (может быть скрыт клавиатурой)
  const tb = document.querySelector('.tab-bar');
  if (tb) tb.classList.remove('tb-hidden');
  const greet = document.getElementById('greeting-name');
  if (greet) greet.textContent = 'Привет, ' + employee.name + ' ❤️';
  welcome(employee.id);
  // Реальная дата
  const now = new Date();
  const dateEl = document.getElementById('greeting-date');
  if (dateEl) dateEl.textContent = DAYS_RU[now.getDay()] + ', ' + now.getDate() + ' ' + MONTHS_RU_GEN[now.getMonth()];
  try { loadAndRenderSchedule(employee.id); } catch(e) { console.warn('[HiV] loadAndRenderSchedule error:', e.message); }
  try { startSwapRequestsListener(); } catch(e) { console.warn('[HiV] swapListener error:', e.message); }
  try { startEmpDocListener(employee.id); } catch(e) { console.warn('[HiV] empDocListener error:', e.message); }
  try { renderAchTab(employee); } catch(e) { console.warn('[HiV] renderAchTab error:', e.message); }
}

function doLogout() {
  exitProfile();
}
