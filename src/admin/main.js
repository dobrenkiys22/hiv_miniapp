import { empSt } from './state.js';
import { saveSetup } from './firebase.js';
import { boot } from './boot.js';
import { np, npDel, checkPin } from './auth.js';
import { goLogin } from './ui.js';
import { openEmpForm, applyQuick, showConfirm, closeConfirm, submitWish } from './wishes-form.js';
import { openPopup, setShift, setZone } from './schedule.js';
import { switchTab } from './navigation.js';
import { filterExceptions, saveException } from './wishes.js';
import { syncSub, savePeriodCfg, saveNorms, publishNextPeriod, unpublishNextPeriod, clearWishes, clearExceptions, clearSched } from './settings.js';
import { editBirthday, unlockCalendar, addEmp, removeEmp, startRenameEmp, changePin, editVac, changeSub, editNote, moveEmp } from './employees.js';
import { addManager, saveMgrCreds, removeManager } from './managers.js';
import { openAchPanel, closeAchPanel, addTask, removeTask, confirmTask, rejectTask, addAch, removeAch } from './achievements.js';
import { sheetCheck, showResponses, editSheet, checkAttendance, addEvent, toggleEventPast, deleteEvent } from './events.js';
import { saveMgrVacInline, clearMgrVacInline, saveVacInline, clearVacInline, clearAllVacations } from './vacations.js';
import { goAfterSuccess } from './employee-view.js';
import { renderHistory, viewHistPeriod } from './history.js';
import { sendAnonReply } from './feedback.js';

// Bridge for inline handlers in static and dynamically rendered markup.
Object.assign(window, {
  empSt,
  saveSetup,
  np,
  npDel,
  checkPin,
  goLogin,
  openEmpForm,
  applyQuick,
  showConfirm,
  closeConfirm,
  submitWish,
  openPopup,
  setShift,
  setZone,
  switchTab,
  filterExceptions,
  saveException,
  syncSub,
  savePeriodCfg,
  saveNorms,
  publishNextPeriod,
  unpublishNextPeriod,
  editBirthday, unlockCalendar, addEmp,
  removeEmp,
  addManager,
  saveMgrCreds,
  removeManager,
  openAchPanel,
  closeAchPanel,
  addTask,
  removeTask,
  confirmTask,
  rejectTask,
  addAch,
  removeAch,
  addEvent,
  toggleEventPast,
  sheetCheck, showResponses, editSheet, checkAttendance, deleteEvent,
  startRenameEmp,
  changePin,
  editVac,
  saveMgrVacInline,
  clearMgrVacInline,
  saveVacInline,
  clearVacInline,
  clearAllVacations,
  clearWishes,
  clearExceptions,
  changeSub,
  editNote,
  clearSched,
  moveEmp,
  goAfterSuccess,
  renderHistory,
  viewHistPeriod,
  sendAnonReply
});

/* ──────────────────────────────────────
   KEYBOARD — LOGIN SCREEN
   ────────────────────────────────────── */
document.addEventListener('keydown', ev => {
  if (!document.getElementById('screen-login').classList.contains('active')) return;
  if (/^\d$/.test(ev.key)) np(ev.key);
  else if (ev.key === 'Backspace') npDel();
});

/* ──────────────────────────────────────
   START
   ────────────────────────────────────── */
const themeButton = document.getElementById('theme-toggle');
function applyTheme(dark) {
  document.documentElement.classList.toggle('admin-dark', dark);
  themeButton.setAttribute('aria-pressed', String(dark));
}
let dark = false;
try { dark = localStorage.getItem('hiv.admin.dark') === 'true'; } catch {}
applyTheme(dark);
themeButton.addEventListener('click', () => {
  dark = !dark;
  applyTheme(dark);
  try { localStorage.setItem('hiv.admin.dark', String(dark)); } catch {}
});

boot();
