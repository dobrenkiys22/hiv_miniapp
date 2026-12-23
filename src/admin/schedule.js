import {renderPublication} from './publication.js';
import { setupMonthSelector, currentMonth, saveManagerCell, managerShifts } from './manager-month.js';
import { ZONE_CLR, ZONES, RUNNER_ZONES, WNDS } from './state.js';
import { state } from './shared.js';
import { toast } from './ui.js';
import { monthNum } from './wishes-form.js';
export { renderMgrPeriodLbl, NORMS, applyNorms, renderSchedGrid, openPopup, setShift, setZone };

function renderMgrPeriodLbl() {
  const { periodStart:s, periodEnd:e, month, year } = state.appCfg;
  document.getElementById('mgr-period-lbl').textContent = `${s}–${e} ${month} ${year}`;
}

/* ──────────────────────────────────────
   SCHEDULE GRID
   ────────────────────────────────────── */
let NORMS = {
  waiter: { weekday:{У:3,Д12:4,В:3}, weekend:{У:4,Д12:3,В:3} },
  runner: { weekday:{Д12:4,В:2},     weekend:{Д12:4,В:3} }
};

function applyNorms(n) {
  NORMS = {
    waiter: {
      weekday: { У: n.wWdU ?? 3, Д12: n.wWdD12 ?? 4, В: n.wWdV ?? 3 },
      weekend: { У: n.wWeU ?? 4, Д12: n.wWeD12 ?? 3, В: n.wWeV ?? 3 }
    },
    runner: {
      weekday: { Д12: n.rWdD12 ?? 4, В: n.rWdV ?? 2 },
      weekend: { Д12: n.rWeD12 ?? 4, В: n.rWeV ?? 3 }
    }
  };
}

setupMonthSelector(renderSchedGrid);

function renderSchedGrid() {
  const monthly = currentMonth();
  renderPublication();
  if (monthly && !monthly.rows) return;
  const { periodStart:s, periodEnd:e, month, year } = monthly?.cfg || state.appCfg;
  const mn   = monthNum(month);
  const days = [];
  for (let d=s; d<=e; d++) {
    const dt = new Date(year, mn-1, d);
    days.push({ d, name: WNDS[dt.getDay()], wknd: ['пт','сб','вс'].includes(WNDS[dt.getDay()]) });
  }
  const tbl = document.getElementById('sched-tbl');
  // Helper: does employee have runner zone on day d?
  const hasRunnerZone = (empId, d) => RUNNER_ZONES.has(state.schedData[empId]?.zones?.[d]);
  // Helpers for coverage spans
  function normSpan(actual, norm) {
    if (norm === undefined) return '';
    const cls = actual === 0 ? 'tot-neutral' : actual < norm ? 'tot-low' : actual > norm ? 'tot-over' : 'tot-ok';
    return `<span class="${cls}" title="${actual} из ${norm}">${actual}/${norm}</span>`;
  }
  const waiters = state.employees.filter(e => e.dept !== 'Ранеры' && e.sub !== 'Ранеры');
  const runners = state.employees.filter(e => e.dept === 'Ранеры' || e.sub === 'Ранеры');
  // Helper to build a single employee row (shared between groups)
  function empRow(emp) {
    const es    = state.schedData[emp.id] || { days:{}, zones:{} };
    const wish  = state.wishesArr.find(w => w.employeeId === emp.id);
    const wOff    = new Set(wish?.offDays    || []);
    const wStrict = new Set(wish?.strictDays || []);
    const wShifts = wish?.dayShifts || {};
    const vac   = new Set(emp.vacationDays  || []);
    let row = '<tr>';
    const noteTitle  = emp.managerNote ? `${emp.name}\n📝 ${emp.managerNote}` : emp.name;
    const noteMarker = emp.managerNote ? ' <span style="color:var(--gold);font-size:0.5rem;vertical-align:top">●</span>' : '';
    row += `<td class="td-name" title="${noteTitle}">${emp.name}${noteMarker}</td>`;
    let shiftCount = 0;
    days.forEach(({d,wknd}) => {
      if (vac.has(d)) {
        row += `<td class="cell cell-vacation${wknd?' col-wknd':''}" data-empid="${emp.id}" data-day="${d}" data-shift="" data-zone="" data-dept="${emp.dept}" onclick="openPopup(this,event)">`;
        row += `<span class="cell-vac-s">О</span></td>`;
        return;
      }
      const shift = es.days?.[d] || '';
      const zone  = es.zones?.[d] || '';
      if (shift) shiftCount++;
      const shCls = shift==='У'?'sh-U':shift==='Д12'?'sh-D12':shift==='В'?'sh-V':shift==='Х'?'sh-X':'';
      const zClr  = zone ? ZONE_CLR[zone] : '';
      const isConflict = !!shift && wStrict.has(d);
      const isSoftConf = !!shift && !wStrict.has(d) && wOff.has(d);
      let wishCls = '';
      if (!shift) {
        if (wStrict.has(d)) wishCls = ' wish-strict';
        else if (wOff.has(d)) wishCls = ' wish-soft';
      }
      const conflictCls = isConflict ? ' cell-conflict' : isSoftConf ? ' cell-soft-conflict' : '';
      let wishTitle = '';
      if (wStrict.has(d))   wishTitle = shift ? '⚠ Конфликт: просил выходной' : 'Просит: обязательно выходной';
      else if (wOff.has(d)) wishTitle = shift ? '⚡ Просил желательно выходной' : 'Просит: желательно выходной';
      else if (wShifts[d])  wishTitle = `Просит смену: ${wShifts[d]}`;
      row += `<td class="cell ${shCls}${wishCls}${conflictCls}${wknd?' col-wknd':''}" style="position:relative"
        data-empid="${emp.id}" data-day="${d}" data-shift="${shift}" data-zone="${zone}"
        data-dept="${emp.dept}" data-wish="${wishTitle.replace(/"/g,'&quot;')}"
        onclick="openPopup(this,event)">`;
      if (isConflict) row += `<span class="conflict-icon">⚠</span>`;
      if (shift) {
        row += `<span class="cell-s">${shift}</span>`;
        if (zone) row += `<span class="cell-z" style="color:${zClr}">${zone}</span>`;
      } else if (wStrict.has(d)) {
        row += `<span class="cell-s" style="font-size:0.55rem;color:rgba(200,60,80,0.7)">ВЫХОД</span>`;
      } else if (wOff.has(d)) {
        row += `<div class="wish-dot"></div>`;
      }
      row += '</td>';
    });
    row += `<td class="td-shifts">${shiftCount || ''}</td>`;
    row += '</tr>';
    return row;
  }
  // Norm row builder
  function waiterNormRow() {
    let row = '<tr class="norm-row">';
    row += '<td class="tot-lbl">Зал</td>';
    days.forEach(({d, wknd}) => {
      const norms = NORMS.waiter[wknd ? 'weekend' : 'weekday'];
      const c = {У:0,Д12:0,В:0};
      waiters.forEach(emp => {
        const vac = new Set(emp.vacationDays || []);
        if (!vac.has(d) && !hasRunnerZone(emp.id, d)) {
          const sh = state.schedData[emp.id]?.days?.[d]; if (sh && c[sh]!==undefined) c[sh]++;
        }
      });
      row += `<td class="tot-cell">${normSpan(c.У,norms.У)}<br>${normSpan(c.Д12,norms.Д12)}<br>${normSpan(c.В,norms.В)}</td>`;
    });
    row += '<td class="td-shifts"></td></tr>';
    return row;
  }
  function runnerNormRow() {
    let row = '<tr class="norm-row">';
    row += '<td class="tot-lbl">Ранеры</td>';
    days.forEach(({d, wknd}) => {
      const norms = NORMS.runner[wknd ? 'weekend' : 'weekday'];
      const c = {Д12:0,В:0};
      runners.forEach(emp => {
        const vac = new Set(emp.vacationDays || []);
        if (!vac.has(d)) { const sh = state.schedData[emp.id]?.days?.[d]; if (sh && c[sh]!==undefined) c[sh]++; }
      });
      // Официанты с зоной ранера тоже считаются
      waiters.forEach(emp => {
        const vac = new Set(emp.vacationDays || []);
        if (!vac.has(d) && hasRunnerZone(emp.id, d)) {
          const sh = state.schedData[emp.id]?.days?.[d]; if (sh && c[sh]!==undefined) c[sh]++;
        }
      });
      row += `<td class="tot-cell">${normSpan(c.Д12,norms.Д12)}<br>${normSpan(c.В,norms.В)}</td>`;
    });
    row += '<td class="td-shifts"></td></tr>';
    return row;
  }
  // Header
  let h = '<thead><tr>';
  h += '<th class="th-name">Сотрудник</th>';
  days.forEach(({d,name,wknd}) => {
    h += `<th style="${wknd?'color:rgba(160,80,0,0.8)':''}">${d}<br><span style="font-size:0.58em;font-weight:400;">${name}</span></th>`;
  });
  h += '<th class="th-shifts">Смен</th>';
  h += '</tr></thead>';
  h += '<tbody>';
  // ── Менеджеры (вверху) ──
  if (monthly) {
    h += `<tr class="grp-row"><td colspan="${days.length+2}" style="color:#F54029;">— Менеджеры</td></tr>`;
    state.managers.forEach(mgr => {
      const wish = monthly.wishes.find(w=>w.employeeId===mgr.id);
      const ms = monthly.rows[mgr.id] || { days:{}, zones:{} };
      const mgrVacSet = new Set(mgr.vacationDays || []);
      let shiftCount = 0;
      h += '<tr>';
      h += `<td class="td-name" style="font-weight:700;">${mgr.name}</td>`;
      days.forEach(({d, wknd}) => {
        const isVac = mgrVacSet.has(d);
        const shift = isVac ? 'В' : (ms.days?.[d] || '');
        const zone  = isVac ? '' : (ms.zones?.[d] || '');
        if (!isVac && shift) shiftCount++;
        const shCls = shift==='У'?'sh-U':shift==='Д12'?'sh-D12':shift==='В'?'sh-V':shift==='Х'?'sh-X':'';
        const zClr  = zone ? ZONE_CLR[zone] : '';
        const strict = wish?.strictDays?.includes(d);
        const soft = wish?.offDays?.includes(d);
        const wishCls = strict ? ' wish-strict' : soft ? ' wish-soft' : '';
        const vacCls = isVac ? ' cell-vacation' : '';
        h += `<td class="cell ${shCls}${wknd?' col-wknd':''}${vacCls}${wishCls}" style="position:relative"
          data-empid="${mgr.id}" data-day="${d}" data-shift="${shift}" data-zone="${zone}"
          data-dept="manager" data-wish="${soft?'Просит: желательно выходной':''}" onclick="openPopup(this,event)">`;
        if (isVac) {
          h += `<span class="cell-s">В</span><span class="cell-vac-s">отп.</span>`;
        } else if (shift) {
          h += `<span class="cell-s">${shift}</span>`;
          if (zone) h += `<span class="cell-z" style="color:${zClr}">${zone}</span>`;
        }
        if (!isVac && strict) h += shift ? '<span class="conflict-icon">⚠</span>' : '<span class="cell-s">ВЫХОД</span>';
        else if (!isVac && soft) h += '<div class="wish-dot"></div>';
        h += '</td>';
      });
      h += `<td class="td-shifts">${shiftCount || ''}</td>`;
      h += '</tr>';
    });
    tbl.innerHTML = h + '</tbody>';
    return;
  }
  // ── ПРО + Официанты ──
  const waiterGroups = [
    { label:'— ПРО',       filter: e => e.sub==='ПРО' },
    { label:'— Официанты', filter: e => e.sub==='Офики' },
  ];
  waiterGroups.forEach(({label, filter}) => {
    const grpEmps = state.employees.filter(filter);
    if (!grpEmps.length) return;
    h += `<tr class="grp-row"><td colspan="${days.length+2}">${label}</td></tr>`;
    grpEmps.forEach(emp => { h += empRow(emp); });
  });
  // Норма — Зал (после официантов)
  h += waiterNormRow();
  // ── Ранеры ──
  const runnerEmps = state.employees.filter(e => e.sub==='Ранеры' || (e.dept==='Ранеры' && !e.sub));
  if (runnerEmps.length) {
    h += `<tr class="grp-row"><td colspan="${days.length+2}">— Ранеры</td></tr>`;
    runnerEmps.forEach(emp => { h += empRow(emp); });
  }
  // Норма — Ранеры (после ранеров)
  h += runnerNormRow();
  h += '</tbody>';
  tbl.innerHTML = h;
}

/* ──────────────────────────────────────
   CELL POPUP
   ────────────────────────────────────── */
function openPopup(cell, evt) {
  evt.stopPropagation();
  const empId  = cell.dataset.empid;
  const day    = parseInt(cell.dataset.day);
  const popup  = document.getElementById('cell-popup');
  // Toggle: повторный клик по той же ячейке закрывает попап
  if (popup.classList.contains('open') && state.popupEmpId === empId && state.popupDay === day) {
    popup.classList.remove('open');
    return;
  }
  const curSh  = cell.dataset.shift;
  const curZ   = cell.dataset.zone;
  const isRun  = cell.dataset.dept === 'Ранеры';
  const wishInfo = cell.dataset.wish || '';
  state.popupEmpId = empId; state.popupDay = day; state.popupIsMgr = cell.dataset.dept === 'manager';
  const shifts = state.popupIsMgr ? managerShifts : isRun ? ['Д12','В',''] : ['У','Д12','В',''];
  let html = '';
  html += shifts.map(s =>
    `<button class="pop-shift ${s===curSh?'cur':''}" onclick="setShift('${s}')">${s||'Выходной'}</button>`
  ).join('');
  html += '<div class="pop-div"></div>';
  html += '<div class="pop-zone-lbl">Зона</div>';
  html += '<div class="pop-zones">';
  ZONES.forEach(z => {
    html += `<span class="pop-z ${z===curZ?'cur-z':''}"
      style="background:${ZONE_CLR[z]}"
      onclick="setZone('${z}')">${z}</span>`;
  });
  html += `<span class="pop-z clr-z" onclick="setZone('')">✕</span>`;
  html += '</div>';
  popup.innerHTML = html;
  const wish = (currentMonth()?.wishes || state.wishesArr).find(w => w.employeeId === empId);
  const strict = wish?.strictDays?.includes(day);
  if (strict || wishInfo) {
    const info = document.createElement('div');
    info.className = 'pop-wish';
    if (strict) {
      const title = document.createElement('strong');
      title.textContent = 'Просит выходной';
      info.append(title);
      const reason = wish.dayComments?.[day]?.trim();
      if (reason) {
        const comment = document.createElement('div');
        comment.textContent = reason;
        info.append(comment);
      }
    } else info.textContent = wishInfo;
    popup.prepend(info);
  }
  popup.classList.add('open');
  // Position — справа от ячейки, чтобы не перекрывать её
  const r = cell.getBoundingClientRect();
  popup.style.left = '0px';
  popup.scrollTop = 0;
  const pw = popup.offsetWidth;
  const ph = popup.offsetHeight;
  let left = r.right + 4;
  if (left + pw > window.innerWidth - 8) left = r.left - pw - 4;
  if (left < 4) left = 4;
  let top = r.top;
  if (top + ph > window.innerHeight - 8) top = window.innerHeight - ph - 8;
  if (top < 4) top = 4;
  popup.style.left = left + 'px';
  popup.style.top  = top + 'px';
}

document.addEventListener('click', () => {
  document.getElementById('cell-popup').classList.remove('open');
});

document.getElementById('cell-popup').addEventListener('click', e => e.stopPropagation());

async function setShift(shift) {
  document.getElementById('cell-popup').classList.remove('open');
  if (state.popupIsMgr) return saveManagerCell('days',shift);
  if (!state.schedData[state.popupEmpId]) state.schedData[state.popupEmpId] = { days:{}, zones:{} };
  state.schedData[state.popupEmpId].days[state.popupDay] = shift;
  await saveSched();
  renderSchedGrid();
}

async function setZone(zone) {
  document.getElementById('cell-popup').classList.remove('open');
  if (state.popupIsMgr) return saveManagerCell('zones',zone);
  if (!state.schedData[state.popupEmpId]) state.schedData[state.popupEmpId] = { days:{}, zones:{} };
  state.schedData[state.popupEmpId].zones[state.popupDay] = zone;
  await saveSched();
  renderSchedGrid();
}

async function saveSched() {
  try {
    await state.db.collection('schedules').doc(state.periodKey).set({ cells: state.schedData }, {mergeFields:['cells']});
  } catch(e) {
    console.error('saveSched:', e);
    toast('Ошибка сохранения');
  }
}
