import { WNDS, empSt } from './state.js';
import { state } from './shared.js';
import { showScr, toast } from './ui.js';
export { monthNum, openEmpForm, applyQuick, showConfirm, closeConfirm, submitWish, isDeadlinePassed };

/* ──────────────────────────────────────
   EMPLOYEE FORM
   ────────────────────────────────────── */
function monthNum(m) {
  const map = {
    'январь':1,'февраль':2,'март':3,'апрель':4,'май':5,'июнь':6,
    'июль':7,'август':8,'сентябрь':9,'октябрь':10,'ноябрь':11,'декабрь':12,
    'января':1,'февраля':2,'марта':3,'апреля':4,'мая':5,'июня':6,
    'июля':7,'августа':8,'сентября':9,'октября':10,'ноября':11,'декабря':12
  };
  return map[m?.toLowerCase()] || 8;
}

/* ── Employee form globals ── */
let empPeriod = {};

// {s, e, mn, yr}
const SHIFT_OPTS_WAITER = ['', 'У', 'Д12', 'В', 'У-Д12', 'Д12-В', 'Любая'];

const SHIFT_OPTS_RUNNER = ['', 'Д12', 'В', 'Д12-В', 'Любая'];

function openEmpForm() {
  if (isDeadlinePassed()) { toast('Приём пожеланий закрыт'); return; }
  const { periodStart:s, periodEnd:e, month, year } = state.appCfg;
  const mn = monthNum(month);
  empPeriod = { s, e, mn, yr: year };
  document.getElementById('emp-period').textContent = `${s}–${e} ${month} ${year}`;
  document.getElementById('emp-name-hdr').textContent = state.curUser.name.split(' ')[0];
  document.getElementById('max-off-lbl').textContent = state.curUser.maxConsecutive ?? 3;
  empSt.off.clear(); empSt.strict.clear(); empSt.shifts.clear();
  document.getElementById('emp-comment').value = '';
  closeConfirm();
  buildOffGrid();
  buildQuickBtns();
  renderShiftList();
  showScr('screen-employee');
}

/* ── Off-days grid ── */
function buildOffGrid() {
  const { s, e, mn, yr } = empPeriod;
  const grid = document.getElementById('off-grid');
  grid.innerHTML = '';
  const vac = new Set(state.curUser.vacationDays || []);
  for (let d = s; d <= e; d++) {
    const dt = new Date(yr, mn-1, d);
    const dw = WNDS[dt.getDay()];
    const isV = vac.has(d);
    const cell = document.createElement('div');
    if (isV) {
      cell.className = 'day-cell vac';
      cell.innerHTML = `<div class="dc-num">${d}</div><div class="dc-day">${dw}</div><div class="dc-lbl">О</div>`;
    } else {
      cell.dataset.d = d;
      renderOffCell(cell, d, mn, yr);
      cell.addEventListener('click', () => toggleOff(d, cell, mn, yr));
    }
    grid.appendChild(cell);
  }
}

function renderOffCell(cell, d, mn, yr) {
  const dt = new Date(yr, mn-1, d);
  const dw = WNDS[dt.getDay()];
  const isWknd = ['пт','сб','вс'].includes(dw);
  const isHard = empSt.strict.has(d);
  const isSoft = empSt.off.has(d);
  cell.className = 'day-cell';
  if (isHard) cell.classList.add('dc-hard');
  else if (isSoft) cell.classList.add('dc-soft');
  const lbl = isHard ? '🔒 выходной' : isSoft ? 'желательно' : '–';
  cell.innerHTML = `<div class="dc-num">${d}</div><div class="dc-day">${dw}</div><div class="dc-lbl" ${(!isHard&&!isSoft)?'style="opacity:0.25"':''}>${lbl}</div>`;
}

function countConsecIfAdd(d) {
  const allOff = new Set([...empSt.off, ...empSt.strict, d]);
  let run = 1;
  let l = d-1; while (allOff.has(l)) { run++; l--; }
  let r = d+1; while (allOff.has(r)) { run++; r++; }
  return run;
}

function toggleOff(d, cell, mn, yr) {
  const maxConsec = state.curUser.maxConsecutive ?? 3;
  const isHard = empSt.strict.has(d);
  const isSoft = empSt.off.has(d);
  if (!isSoft && !isHard) {
    // neutral → soft
    if (countConsecIfAdd(d) > maxConsec) { toast(`Максимум ${maxConsec} выходных подряд`); return; }
    empSt.off.add(d);
  } else if (isSoft) {
    // soft → hard
    empSt.off.delete(d);
    if (countConsecIfAdd(d) > maxConsec) { toast(`Максимум ${maxConsec} выходных подряд`); empSt.off.add(d); return; }
    empSt.strict.add(d);
  } else {
    // hard → neutral
    empSt.strict.delete(d);
  }
  renderOffCell(cell, d, mn, yr);
  renderShiftList();   // update shift list when off-days change
}

/* ── Shift preference list ── */
function buildQuickBtns() {
  const isRunner = state.curUser.dept === 'Ранеры';
  const btns = isRunner
    ? [{lbl:'Всё Д12', val:'Д12'},{lbl:'Всё вечер', val:'В'},{lbl:'Д12/В', val:'alt-Д12-В'},{lbl:'Очистить', val:'clear', cls:'reset-q'}]
    : [{lbl:'Всё утро', val:'У'},{lbl:'Всё Д12', val:'Д12'},{lbl:'Всё вечер', val:'В'},
       {lbl:'У/Д12', val:'alt-У-Д12'},{lbl:'Д12/В', val:'alt-Д12-В'},{lbl:'Очистить', val:'clear', cls:'reset-q'}];
  const wrap = document.getElementById('quick-btns');
  wrap.innerHTML = btns.map(b =>
    `<button class="qbtn ${b.cls||''}" onclick="applyQuick('${b.val}')">${b.lbl}</button>`
  ).join('');
}

function applyQuick(val) {
  const { s, e, mn, yr } = empPeriod;
  const vac = new Set(state.curUser.vacationDays || []);
  const activeDays = [];
  for (let d = s; d <= e; d++) {
    if (!vac.has(d)) activeDays.push(d);
  }
  if (val === 'clear') {
    empSt.shifts.clear();
  } else if (val.startsWith('alt-')) {
    const combined = val.slice(4); // e.g. 'У-Д12' or 'Д12-В'
    activeDays.forEach(d => empSt.shifts.set(d, combined));
  } else {
    activeDays.forEach(d => empSt.shifts.set(d, val));
  }
  renderShiftList();
}

function renderShiftList() {
  const { s, e, mn, yr } = empPeriod;
  const isRunner = state.curUser.dept === 'Ранеры';
  const opts = isRunner ? SHIFT_OPTS_RUNNER : SHIFT_OPTS_WAITER;
  const vac = new Set(state.curUser.vacationDays || []);
  const list = document.getElementById('shift-list');
  let html = '';
  for (let d = s; d <= e; d++) {
    if (vac.has(d)) continue;
    const dt = new Date(yr, mn-1, d);
    const dw = WNDS[dt.getDay()];
    const isWknd = ['пт','сб','вс'].includes(dw);
    const isHard = empSt.strict.has(d);
    const cur = empSt.shifts.get(d) || '';
    const optHtml = opts.map(o => `<option value="${o}" ${o===cur?'selected':''}>${o || '— не выбрано —'}</option>`).join('');
    html += `<div class="shift-row${isHard ? ' is-hard' : ''}" data-d="${d}">
      <span class="shift-row-date">${d}</span>
      <span class="shift-row-dow">${dw}</span>
      <select class="shift-sel" onchange="empSt.shifts.set(${d}, this.value||''); if(!this.value) empSt.shifts.delete(${d})">${optHtml}</select>
    </div>`;
  }
  list.innerHTML = html || '<div style="font-size:0.78rem;color:var(--t-ghost);text-align:center;padding:1rem">Нет доступных дней</div>';
}

/* ── Confirmation screen ── */
function showConfirm() {
  const { s, e, mn, yr } = empPeriod;
  const vac = new Set(state.curUser.vacationDays || []);
  const fmtDay = d => {
    const dw = WNDS[new Date(yr, mn-1, d).getDay()];
    return `<span class="wd-tag ${empSt.strict.has(d)?'wd-strict':'wd-off'}">${d} ${dw}</span>`;
  };
  const offDays = [...empSt.off].sort((a,b)=>a-b);
  const strictDays = [...empSt.strict].sort((a,b)=>a-b);
  const shifts = [...empSt.shifts.entries()].filter(([,v])=>v).sort((a,b)=>a[0]-b[0]);
  document.getElementById('cnf-off').innerHTML = offDays.length ? offDays.map(fmtDay).join('') : '<span class="cnf-empty">нет</span>';
  document.getElementById('cnf-strict').innerHTML = strictDays.length ? strictDays.map(fmtDay).join('') : '<span class="cnf-empty">нет</span>';
  document.getElementById('cnf-shifts').innerHTML = shifts.length
    ? shifts.map(([d,v]) => `<span class="wd-tag" style="background:rgba(26,18,10,0.07);color:var(--t-soft)">${d}→${v}</span>`).join('')
    : '<span class="cnf-empty">нет</span>';
  const comment = document.getElementById('emp-comment').value.trim();
  const cwrap = document.getElementById('cnf-comment-wrap');
  if (comment) { cwrap.style.display = ''; document.getElementById('cnf-comment').textContent = `"${comment}"`; }
  else cwrap.style.display = 'none';
  document.getElementById('emp-confirm').classList.add('open');
}

function closeConfirm() {
  const el = document.getElementById('emp-confirm');
  if (el) el.classList.remove('open');
}

async function submitWish() {
  const comment = document.getElementById('emp-comment').value.trim();
  const data = {
    employeeId  : state.curUser.id,
    name        : state.curUser.name,
    dept        : state.curUser.dept,
    sub         : state.curUser.sub || state.curUser.dept,
    offDays     : [...empSt.off],
    strictDays  : [...empSt.strict],
    dayShifts   : Object.fromEntries(empSt.shifts),
    shiftGroups : [],
    comment,
    submittedAt : new Date().toISOString(),
    period      : state.periodKey
  };
  try {
    await state.db.collection('wishes').doc(`${state.periodKey}_${state.curUser.id}`).set(data);
    showScr('screen-success');
  } catch(e) {
    console.error(e);
    toast('Ошибка отправки — попробуйте ещё раз');
  }
}

/* ──────────────────────────────────────
   DEADLINE
   ────────────────────────────────────── */
function isDeadlinePassed() {
  if (!state.appCfg.wishDeadline) return false;
  return Date.now() > new Date(state.appCfg.wishDeadline).getTime();
}
