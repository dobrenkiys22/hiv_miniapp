import { state } from './shared.js';
import { loadMgr } from './dashboard.js';
import { openEmpView } from './employee-view.js';
import { subscribeEmployeePush } from './push.js';
export { np, npDel, checkPin };

/* ──────────────────────────────────────
   LOGIN
   ────────────────────────────────────── */
let pin = '';

function np(d) {
  pin += d;
  refreshDots();
}

function npDel() { if (pin.length) { pin = pin.slice(0,-1); refreshDots(); } }

function refreshDots(err) {
  const row = document.getElementById('pin-row');
  if (!pin.length) {
    row.innerHTML = '<div class="pin-dot"></div><div class="pin-dot"></div><div class="pin-dot"></div><div class="pin-dot"></div>';
    return;
  }
  row.innerHTML = Array.from({length: pin.length}, (_,i) =>
    `<div class="pin-dot${err ? ' err' : ' on'}"></div>`
  ).join('');
}

async function checkPin() {
  if (!pin.length) return;
  const entered = pin;
  pin = ''; refreshDots();
  // Manager
  if (state.appCfg.managerPin && entered === String(state.appCfg.managerPin)) {
    state.isMgr = true; state.curUser = null;
    await loadMgr();
    return;
  }
  // Employee
  const emp = state.employees.find(e => e.pin === entered);
  if (emp) {
    state.isMgr = false; state.curUser = emp;
    openEmpView();
    subscribeEmployeePush(emp); // Register for push notifications
    return;
  }
  // Wrong
  const hint = document.getElementById('login-hint');
  hint.textContent = 'Неверный PIN';
  refreshDots(true);
  setTimeout(() => { hint.textContent=''; refreshDots(); }, 1800);
}
