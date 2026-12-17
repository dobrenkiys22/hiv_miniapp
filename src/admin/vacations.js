import { WNDS } from './state.js';
import { state } from './shared.js';
import { toast } from './ui.js';
import { monthNum } from './wishes-form.js';
import { renderSchedGrid } from './schedule.js';
export { renderVacations, saveMgrVacInline, clearMgrVacInline, saveVacInline, clearVacInline, clearAllVacations };

/* ──────────────────────────────────────
   VACATIONS TAB
   ────────────────────────────────────── */
function groupToRanges(days) {
  if (!days.length) return [];
  const sorted = [...days].sort((a,b) => a-b);
  const ranges = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const last = ranges[ranges.length-1];
    if (sorted[i] === last[last.length-1] + 1) last.push(sorted[i]);
    else ranges.push([sorted[i]]);
  }
  return ranges;
}

function vacRangeStr(vd) {
  return groupToRanges(vd).map(r =>
    r.length === 1 ? String(r[0]) : `${r[0]}-${r[r.length-1]}`
  ).join(', ');
}

function parseVacInput(inp) {
  let days = [];
  const parts = (inp||'').split(',').map(s => s.trim()).filter(Boolean);
  for (const part of parts) {
    const m = part.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (m) {
      const from = parseInt(m[1]), to = parseInt(m[2]);
      if (!isNaN(from) && !isNaN(to) && from <= to && from >= 1 && to <= 31)
        for (let d = from; d <= to; d++) days.push(d);
    } else {
      const n = parseInt(part);
      if (!isNaN(n) && n >= 1 && n <= 31) days.push(n);
    }
  }
  return [...new Set(days)].sort((a,b) => a-b);
}

function renderVacations() {
  const { periodStart:s, periodEnd:e, month, year } = state.appCfg;
  const mn = monthNum(month);
  const body = document.getElementById('vac-body');
  const groups = [
    { label:'— ПРО',       filter: emp => emp.sub === 'ПРО' },
    { label:'— Официанты', filter: emp => emp.sub === 'Офики' },
    { label:'— Ранеры',    filter: emp => emp.sub === 'Ранеры' || (emp.dept === 'Ранеры' && !emp.sub) },
  ];
  const totalVac = state.employees.filter(emp =>
    (emp.vacationDays||[]).some(d => d >= s && d <= e)
  ).length;
  const mgrVac = state.managers.filter(m => (m.vacationDays||[]).some(d => d >= s && d <= e)).length;
  let html = `
    <div class="vac-summary">
      <div class="vac-summary-text">
        В отпуске в период <b>${s}–${e} ${month}</b>: <b>${totalVac + mgrVac}</b> чел.&nbsp;
        <span style="font-size:0.7rem;color:var(--t-ghost)">Введите диапазон (17-30) или числа через запятую, затем ✓</span>
      </div>
      <button class="btn-xs red" onclick="clearAllVacations()">Сбросить всё (сотрудники)</button>
    </div>`;

  // ── Менеджеры ──
  if (state.managers.length) {
    html += `<div class="vac-section"><div class="vac-section-title" style="color:#F54029;">— Менеджеры</div>`;
    state.managers.forEach(mgr => {
      const allVac = (mgr.vacationDays || []).sort((a,b)=>a-b);
      const periodVac = allVac.filter(d => d >= s && d <= e);
      const chips = periodVac.length
        ? groupToRanges(periodVac).map(r => {
            const from = r[0], to = r[r.length-1];
            const dw1 = WNDS[new Date(year, mn-1, from).getDay()];
            const dw2 = WNDS[new Date(year, mn-1, to).getDay()];
            const lbl = r.length === 1 ? `${from} ${dw1}` : `${from} ${dw1}–${to} ${dw2}`;
            return `<span class="vac-chip" style="background:rgba(245,64,41,0.12);color:#F54029;border-color:rgba(245,64,41,0.3);">${lbl}</span>`;
          }).join('')
        : '<span class="vac-none">нет</span>';
      const curVal = vacRangeStr(periodVac);
      html += `<div class="vac-row">
        <div class="vac-name" style="font-weight:700;">${mgr.name}</div>
        <div class="vac-days">${chips}</div>
        <div class="vac-edit-row">
          <input class="vac-input" id="mvi-${mgr.id}" value="${curVal}" placeholder="напр. 17-30"
            onkeydown="if(event.key==='Enter') saveMgrVacInline('${mgr.id}')">
          <button class="vac-save" onclick="saveMgrVacInline('${mgr.id}')" title="Сохранить">✓</button>
          ${periodVac.length ? `<button class="vac-clr" onclick="clearMgrVacInline('${mgr.id}')" title="Убрать отпуск">✕</button>` : ''}
        </div>
      </div>`;
    });
    html += '</div>';
  }

  groups.forEach(({ label, filter }) => {
    const grpEmps = state.employees.filter(filter);
    if (!grpEmps.length) return;
    html += `<div class="vac-section"><div class="vac-section-title">${label}</div>`;
    grpEmps.forEach(emp => {
      const allVac = (emp.vacationDays || []).sort((a,b)=>a-b);
      const periodVac = allVac.filter(d => d >= s && d <= e);
      const chips = periodVac.length
        ? groupToRanges(periodVac).map(r => {
            const from = r[0], to = r[r.length-1];
            const dw1 = WNDS[new Date(year, mn-1, from).getDay()];
            const dw2 = WNDS[new Date(year, mn-1, to).getDay()];
            const lbl = r.length === 1 ? `${from} ${dw1}` : `${from} ${dw1}–${to} ${dw2}`;
            return `<span class="vac-chip">${lbl}</span>`;
          }).join('')
        : '<span class="vac-none">нет</span>';
      const curVal = vacRangeStr(periodVac);
      html += `<div class="vac-row">
        <div class="vac-name">${emp.name}</div>
        <div class="vac-days">${chips}</div>
        <div class="vac-edit-row">
          <input class="vac-input" id="vi-${emp.id}" value="${curVal}" placeholder="напр. 17-30"
            onkeydown="if(event.key==='Enter') saveVacInline('${emp.id}')">
          <button class="vac-save" onclick="saveVacInline('${emp.id}')" title="Сохранить">✓</button>
          ${periodVac.length ? `<button class="vac-clr" onclick="clearVacInline('${emp.id}')" title="Убрать отпуск">✕</button>` : ''}
        </div>
      </div>`;
    });
    html += '</div>';
  });
  body.innerHTML = html;
}

async function saveMgrVacInline(id) {
  const mgr = state.managers.find(m => m.id === id);
  if (!mgr) return;
  const inp = document.getElementById('mvi-' + id)?.value || '';
  const days = parseVacInput(inp);
  try {
    await state.db.collection('managers').doc(id).update({ vacationDays: days });
    mgr.vacationDays = days;
    renderVacations();
    renderSchedGrid();
    toast(days.length ? `${mgr.name.split(' ')[0]}: отпуск ${days.join(', ')}` : `${mgr.name.split(' ')[0]}: отпуск снят`);
  } catch(e) { toast('Ошибка: ' + e.message); }
}

async function clearMgrVacInline(id) {
  const mgr = state.managers.find(m => m.id === id);
  if (!mgr) return;
  try {
    await state.db.collection('managers').doc(id).update({ vacationDays: [] });
    mgr.vacationDays = [];
    renderVacations();
    renderSchedGrid();
    toast(`${mgr.name.split(' ')[0]}: отпуск снят`);
  } catch(e) { toast('Ошибка'); }
}

async function saveVacInline(id) {
  const emp = state.employees.find(e => e.id === id);
  if (!emp) return;
  const inp = document.getElementById('vi-' + id)?.value || '';
  const days = parseVacInput(inp);
  try {
    await state.db.collection('employees').doc(id).update({ vacationDays: days });
    emp.vacationDays = days;
    renderVacations();
    renderSchedGrid();
    const nm = emp.name.split(' ')[0];
    toast(days.length ? `${nm}: отпуск ${days.join(', ')}` : `${nm}: отпуск снят`);
  } catch(e) { toast('Ошибка'); }
}

async function clearVacInline(id) {
  const emp = state.employees.find(e => e.id === id);
  if (!emp) return;
  try {
    await state.db.collection('employees').doc(id).update({ vacationDays: [] });
    emp.vacationDays = [];
    renderVacations();
    renderSchedGrid();
    toast(`${emp.name.split(' ')[0]}: отпуск снят`);
  } catch(e) { toast('Ошибка'); }
}

async function clearAllVacations() {
  if (!confirm('Сбросить отпуска у всех сотрудников?')) return;
  try {
    const batch = state.db.batch();
    state.employees.forEach(emp => {
      batch.update(state.db.collection('employees').doc(emp.id), { vacationDays: [] });
      emp.vacationDays = [];
    });
    await batch.commit();
    renderVacations();
    renderSchedGrid();
    toast('Все отпуска сброшены');
  } catch(e) { toast('Ошибка'); }
}
