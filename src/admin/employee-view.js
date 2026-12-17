import { WNDS } from './state.js';
import { state } from './shared.js';
import { showScr, goLogin } from './ui.js';
import { monthNum, isDeadlinePassed } from './wishes-form.js';
export { openEmpView, renderEmpScheduleStrip, goAfterSuccess };

/* ──────────────────────────────────────
   EMPLOYEE VIEW SCREEN
   ────────────────────────────────────── */
async function openEmpView() {
  const { periodStart:s, periodEnd:e, month, year } = state.appCfg;
  document.getElementById('ev-period').textContent = `${s}–${e} ${month} ${year}`;
  document.getElementById('ev-name-hdr').textContent = state.curUser.name.split(' ')[0];
  showScr('screen-emp-view');
  renderEmpScheduleStrip();
  // Check if employee already submitted wishes
  let myWish = null;
  try {
    const wDoc = await state.db.collection('wishes').doc(`${state.periodKey}_${state.curUser.id}`).get();
    if (wDoc.exists) myWish = wDoc.data();
  } catch(err) { console.error('wish check:', err); }
  const wishStatusEl = document.getElementById('ev-wish-status');
  if (myWish) {
    const t = new Date(myWish.submittedAt).toLocaleString('ru', { day:'numeric', month:'long', hour:'2-digit', minute:'2-digit' });
    wishStatusEl.innerHTML = `<span style="color:#1a8a1a">✓ Отправлено ${t}</span>`;
  } else {
    wishStatusEl.textContent = 'Пожелания ещё не заполнены';
  }
  const deadlineEl = document.getElementById('ev-deadline-info');
  const wishBtn    = document.getElementById('ev-wish-btn');
  const passed     = isDeadlinePassed();
  if (state.appCfg.wishDeadline) {
    const dt = new Date(state.appCfg.wishDeadline).toLocaleString('ru', { day:'numeric', month:'long', hour:'2-digit', minute:'2-digit' });
    if (passed) {
      deadlineEl.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center"><div class="deadline-badge dl-closed">🔒 Приём пожеланий закрыт — ${dt}</div><div class="deadline-badge" style="background:rgba(0,0,0,0.06);border:1px solid rgba(0,0,0,0.12);color:var(--t-mid)">👤 ${state.curUser.name}</div></div>`;
      wishBtn.textContent = 'Приём закрыт';
      wishBtn.disabled = true;
      wishBtn.style.cssText = 'opacity:0.45;cursor:not-allowed;pointer-events:none';
    } else {
      deadlineEl.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center"><div class="deadline-badge dl-open">⏰ Принимаем пожелания до ${dt}</div><div class="deadline-badge" style="background:rgba(0,0,0,0.06);border:1px solid rgba(0,0,0,0.12);color:var(--t-mid)">👤 ${state.curUser.name}</div></div>`;
      wishBtn.textContent = myWish ? 'Изменить пожелания →' : 'Заполнить пожелания →';
      wishBtn.disabled = false;
      wishBtn.style.cssText = '';
    }
  } else {
    deadlineEl.innerHTML = `<div class="deadline-badge" style="background:rgba(0,0,0,0.06);border:1px solid rgba(0,0,0,0.12);color:var(--t-mid)">👤 ${state.curUser.name}</div>`;
    wishBtn.textContent = myWish ? 'Изменить пожелания →' : 'Заполнить пожелания →';
    wishBtn.disabled = false;
    wishBtn.style.cssText = '';
  }
}

function renderEmpScheduleStrip() {
  if (!state.curUser) return;
  const strip = document.getElementById('ev-sched-strip');
  const desc  = document.getElementById('ev-sched-desc');
  if (!strip) return;
  const { periodStart:s, periodEnd:e, month, year } = state.appCfg;
  const mn  = monthNum(month);
  const es  = state.schedData[state.curUser.id] || { days:{}, zones:{} };
  const vac = new Set(state.curUser.vacationDays || []);
  const assignedCount = Object.values(es.days || {}).filter(Boolean).length;
  if (!assignedCount && !vac.size) {
    strip.innerHTML = '<div class="ev-no-sched">Расписание ещё не составлено</div>';
    if (desc) desc.textContent = 'Менеджер ещё не составил расписание';
    return;
  }
  if (desc) desc.textContent = `${s}–${e} ${month} ${year}`;
  let html = '';
  for (let d = s; d <= e; d++) {
    const dt    = new Date(year, mn-1, d);
    const dw    = WNDS[dt.getDay()];
    const shift = es.days?.[d]  || '';
    const zone  = es.zones?.[d] || '';

    if (vac.has(d)) {
      html += `<div class="ev-day ev-vac">` +
        `<div class="ev-day-dow">${dw}</div>` +
        `<div class="ev-day-num">${d}</div>` +
        `<div class="ev-day-sh">отпуск</div>` +
        `</div>`;
      continue;
    }

    if (!shift) {
      // Day off — red
      html += `<div class="ev-day ev-off">` +
        `<div class="ev-day-dow">${dw}</div>` +
        `<div class="ev-day-num">${d}</div>` +
        `<div class="ev-day-sh">выходной</div>` +
        `</div>`;
    } else {
      // Shift — colored by zone
      const zoneCls = zone === 'мангал' ? 'ev-mangal'
                    : zone === 'печка'  ? 'ev-pechka'
                    : zone === 'лифт'   ? 'ev-lift'
                    : zone === 'бар'    ? 'ev-bar'
                    : 'ev-shift';
      html += `<div class="ev-day ${zoneCls}">` +
        `<div class="ev-day-dow">${dw}</div>` +
        `<div class="ev-day-num">${d}</div>` +
        `<div class="ev-day-sh">${shift}</div>` +
        `</div>`;
    }
  }
  strip.innerHTML = html;
}

function goAfterSuccess() {
  if (state.curUser) openEmpView();
  else goLogin();
}
