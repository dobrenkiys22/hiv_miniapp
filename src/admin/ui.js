import { lockCalendar } from './calendar.js';
export { showScr, hide, toast, goLogin };

/* ──────────────────────────────────────
   SCREEN HELPERS
   ────────────────────────────────────── */
function showScr(id) {
  if(id==='screen-login')lockCalendar();
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function hide(id) { document.getElementById(id).classList.add('hidden'); }

function show(id) { document.getElementById(id).classList.remove('hidden'); }

/* ──────────────────────────────────────
   TOAST
   ────────────────────────────────────── */
let _toastTm;

function toast(msg, dur=2500) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(_toastTm);
  _toastTm = setTimeout(() => el.classList.remove('show'), dur);
}

function goLogin() { showScr('screen-login'); }
