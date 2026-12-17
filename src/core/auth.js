import { EMPLOYEES } from '../services/employees.js';
import { state } from './state.js';
import { loadAndRenderSchedule } from '../modules/schedule/load.js';
import { saveSession, clearSession } from './session.js';
import { DAYS_RU, MONTHS_RU_GEN } from '../utils/months.js';
import { renderAchTab } from '../modules/achievements/index.js';
import { loginManager } from '../manager/session.js';
import { startEmpDocListener, startSwapRequestsListener } from '../modules/swaps/index.js';
import { saveTelegramId } from '../services/telegram.js';
export { loginEmployee, doLogout, togglePwd, doLogin };

function loginEmployee(employee) {
  state.currentEmployee = employee;
  saveSession(employee);
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app-screen').style.display = '';
  // Гарантируем видимость таб-бара (может быть скрыт клавиатурой)
  const tb = document.querySelector('.tab-bar');
  if (tb) tb.classList.remove('tb-hidden');
  const greet = document.getElementById('greeting-name');
  if (greet) greet.textContent = 'Привет, ' + employee.name + ' ❤️';
  // Реальная дата
  const now = new Date();
  const dateEl = document.getElementById('greeting-date');
  if (dateEl) dateEl.textContent = DAYS_RU[now.getDay()] + ', ' + now.getDate() + ' ' + MONTHS_RU_GEN[now.getMonth()];
  try { loadAndRenderSchedule(employee.id); } catch(e) { console.warn('[HiV] loadAndRenderSchedule error:', e.message); }
  try { saveTelegramId(employee.id); } catch(e) {}
  try { startSwapRequestsListener(); } catch(e) { console.warn('[HiV] swapListener error:', e.message); }
  try { startEmpDocListener(employee.id); } catch(e) { console.warn('[HiV] empDocListener error:', e.message); }
  try { renderAchTab(employee); } catch(e) { console.warn('[HiV] renderAchTab error:', e.message); }
}

function doLogout() {
  if (state._empDocUnsubscribe) { state._empDocUnsubscribe(); state._empDocUnsubscribe = null; }
  if (state._swapUnsubscribe)   { state._swapUnsubscribe();   state._swapUnsubscribe   = null; }
  clearSession();
  state.currentEmployee = null;
  document.getElementById('app-screen').style.display = 'none';
  document.getElementById('login-screen').style.display = '';
  document.getElementById('login-pwd').value = '';
  document.getElementById('login-err').textContent = '';
}

function togglePwd() {
  const inp = document.getElementById('login-pwd');
  const iconOpen = document.getElementById('eye-icon-open');
  const iconClosed = document.getElementById('eye-icon-closed');
  const isHidden = inp.type === 'password';
  inp.type = isHidden ? 'text' : 'password';
  if (iconOpen) iconOpen.style.display = isHidden ? 'none' : '';
  if (iconClosed) iconClosed.style.display = isHidden ? '' : 'none';
}

function doLogin() {
  const pwd = document.getElementById('login-pwd').value.trim();
  const errEl = document.getElementById('login-err');
  const inputEl = document.getElementById('login-pwd');
  // Check employees first
  const employee = EMPLOYEES.find(e => e.password === pwd);
  if (employee) {
    errEl.textContent = '';
    inputEl.classList.remove('error');
    loginEmployee(employee);
    return;
  }
  // Check managers by PIN
  const mgr = state.MANAGERS.find(m => m.password === pwd);
  if (mgr) {
    errEl.textContent = '';
    inputEl.classList.remove('error');
    loginManager(mgr);
    return;
  }
  errEl.textContent = 'Неверный пин-код — попробуй ещё раз';
  inputEl.classList.remove('error');
  void inputEl.offsetWidth; // reflow for animation
  inputEl.classList.add('error');
  inputEl.value = '';
}
