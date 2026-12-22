import {calendar} from './calendar.js';
import { state } from './shared.js';
import { NORMS } from './schedule.js';
import { renderManagerList } from './managers.js';
export { renderAdmin };

/* ──────────────────────────────────────
   ADMIN
   ────────────────────────────────────── */
function renderAdmin() {
  document.getElementById('cfg-month').value    = state.appCfg.month || '';
  document.getElementById('cfg-year').value     = state.appCfg.year  || 2026;
  document.getElementById('cfg-start').value    = state.appCfg.periodStart || 1;
  document.getElementById('cfg-end').value      = state.appCfg.periodEnd   || 15;
  const dlEl = document.getElementById('cfg-deadline');
  if (dlEl) dlEl.value = state.appCfg.wishDeadline || '';
  // Pre-fill next period if exists
  if (state.appCfg.nextPeriod) {
    const np = state.appCfg.nextPeriod;
    const npMonthEl = document.getElementById('np-month');
    const npYearEl = document.getElementById('np-year');
    const npStartEl = document.getElementById('np-start');
    const npEndEl = document.getElementById('np-end');
    if (npMonthEl) npMonthEl.value = np.month || '';
    if (npYearEl) npYearEl.value = np.year || '';
    if (npStartEl) npStartEl.value = np.periodStart || '';
    if (npEndEl) npEndEl.value = np.periodEnd || '';
    const npStatus = document.getElementById('np-status');
    if (npStatus && np.published) npStatus.textContent = `✅ Опубликовано: ${np.month} ${np.year} (${np.periodStart}–${np.periodEnd})`;
  }
  // Fill norm inputs from appCfg.norms (fallback to current NORMS)
  const _n = state.appCfg.norms || {};
  const _sv = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
  _sv('norm-w-wd-U',   _n.wWdU   ?? NORMS.waiter.weekday.У);
  _sv('norm-w-wd-D12', _n.wWdD12 ?? NORMS.waiter.weekday.Д12);
  _sv('norm-w-wd-V',   _n.wWdV   ?? NORMS.waiter.weekday.В);
  _sv('norm-w-we-U',   _n.wWeU   ?? NORMS.waiter.weekend.У);
  _sv('norm-w-we-D12', _n.wWeD12 ?? NORMS.waiter.weekend.Д12);
  _sv('norm-w-we-V',   _n.wWeV   ?? NORMS.waiter.weekend.В);
  _sv('norm-r-wd-D12', _n.rWdD12 ?? NORMS.runner.weekday.Д12);
  _sv('norm-r-wd-V',   _n.rWdV   ?? NORMS.runner.weekday.В);
  _sv('norm-r-we-D12', _n.rWeD12 ?? NORMS.runner.weekend.Д12);
  _sv('norm-r-we-V',   _n.rWeV   ?? NORMS.runner.weekend.В);
  document.getElementById('emp-count').textContent = state.employees.length;
  renderManagerList();
  const list = document.getElementById('emp-list-admin');
  const ADMIN_GROUPS = [
    { label: 'ПРО',       filter: e => (e.sub || e.dept) === 'ПРО' },
    { label: 'Официанты', filter: e => (e.sub || e.dept) === 'Офики' },
    { label: 'Ранеры',    filter: e => (e.sub || e.dept) === 'Ранеры' || (e.dept === 'Ранеры' && !e.sub) },
  ];
  function empRow(emp, grpList) {
    const curSub  = emp.sub || emp.dept;
    const hasNote = !!(emp.managerNote);
    const grpIdx  = grpList.findIndex(e => e.id === emp.id);
    const isFirst = grpIdx === 0;
    const isLast  = grpIdx === grpList.length - 1;
    return `<div class="emp-list-row" id="elr-${emp.id}">
      <div class="elr-order">
        <button class="elr-ord-btn" onclick="moveEmp('${emp.id}',-1)" ${isFirst?'disabled':''} title="Выше">▲</button>
        <button class="elr-ord-btn" onclick="moveEmp('${emp.id}',1)"  ${isLast ?'disabled':''} title="Ниже">▼</button>
      </div>
      <div class="elr-name" id="elr-name-${emp.id}" title="Нажми для редактирования" onclick="startRenameEmp('${emp.id}')" style="cursor:pointer;">${emp.name}</div>
      <select class="sub-sel" onchange="changeSub('${emp.id}', this.value)">
        ${['ПРО','Офики','Ранеры'].includes(curSub)?'':'<option disabled selected>Выбрать</option>'}
        <option value="ПРО"    ${curSub==='ПРО'   ?'selected':''}>ПРО</option>
        <option value="Офики"  ${curSub==='Офики'  ?'selected':''}>Офики</option>
        <option value="Ранеры" ${curSub==='Ранеры' ?'selected':''}>Ранеры</option>
      </select>
      <button class="btn-xs" data-access-id="${emp.id}" data-access-role="employee">Telegram</button>
      <span class="note-btn ${hasNote?'has-note':''}" onclick="editNote('${emp.id}')" title="${hasNote?'Заметка: '+emp.managerNote:'Добавить заметку'}">📝</span>
      <button class="btn-xs" title="День рождения" onclick="editBirthday('${emp.id}')">🎂 ${calendar.birthdays[emp.id]?.date||''}</button>
      <button class="btn-xs" onclick="editVac('${emp.id}')">Отпуск</button>
      <button class="btn-xs" onclick="openAchPanel('${emp.id}')" title="Ачивки и задания">🏅</button>
      <button class="btn-xs red" onclick="removeEmp('${emp.id}','${emp.name.replace(/'/g,'\\\'')}')" title="Удалить">✕</button>
    </div>`;
  }
  let html = '';
  ADMIN_GROUPS.forEach(grp => {
    const grpList = state.employees.filter(grp.filter);
    if (!grpList.length) return;
    html += `<div class="emp-grp-hdr">${grp.label}</div>`;
    html += grpList.map(emp => empRow(emp, grpList)).join('');
  });
  const other=state.employees.filter(emp=>!ADMIN_GROUPS.some(group=>group.filter(emp)));
  if(other.length)html+='<div class="emp-grp-hdr">Другие сотрудники</div>'+other.map(emp=>empRow(emp,other)).join('');
  list.innerHTML = html;
}
