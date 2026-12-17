import { zoneKey, empGroup, ZONE_COLORS_MAP } from '../modules/schedule/table.js';
import { EMPLOYEES } from '../services/employees.js';
import { state } from '../core/state.js';
export { renderMgrFullTable };

// ── МЕНЕДЖЕР: ВЕСЬ ЗАЛ ──
function renderMgrFullTable() {
  const titleEl = document.getElementById('mgr-full-table-title');
  if (!state._swapSchedCells || !state._swapSchedMeta) {
    const el = document.getElementById('mgr-full-table-a');
    if (el) el.innerHTML = '';
    const el2 = document.getElementById('mgr-full-table-b');
    if (el2) el2.innerHTML = '';
    if (titleEl) titleEl.textContent = 'Весь зал — загрузка…';
    return;
  }
  const { year, monthIdx, periodStart, periodEnd, month } = state._swapSchedMeta;
  if (titleEl) titleEl.textContent = `Весь зал — ${month} ${year}`;

  const grouped = { pro: [], waiter: [], runner: [] };
  EMPLOYEES.forEach(emp => { const g = empGroup(emp); grouped[g].push(emp); });
  ['pro','waiter','runner'].forEach(g => grouped[g].sort((a,b)=>(a.order??999)-(b.order??999)));
  const allEmps = [...grouped.pro, ...grouped.waiter, ...grouped.runner];

  function buildMgrHalf(elId, labelElId, fromDay, toDay) {
    const el = document.getElementById(elId);
    const lEl = document.getElementById(labelElId);
    if (!el) return;
    if (lEl) { lEl.textContent = `${fromDay}–${toDay}`; lEl.style.display = ''; }
    el.style.display = '';
    const cols = toDay - fromDay + 1;
    let html = `<colgroup><col style="width:20%">${'<col>'.repeat(cols)}</colgroup>`;
    html += '<thead><tr>';
    html += `<th class="ft-head-name">Имя</th>`;
    for (let d = fromDay; d <= toDay; d++) {
      const dow = new Date(year, monthIdx, d).getDay();
      const isWknd = dow === 0 || dow === 6;
      html += `<th class="ft-head-day${isWknd?' wknd':''}">${d}</th>`;
    }
    html += '</tr></thead><tbody>';
    // Managers first
    if (state._swapSchedManagerData && state.MANAGERS.length) {
      html += `<tr><td class="ft-group-header" colspan="${cols + 1}" style="color:#F54029;">Менеджеры</td></tr>`;
      state.MANAGERS.forEach(mgr => {
        const mgrData = state._swapSchedManagerData[mgr.id] || {};
        const isMe = mgr.id === state.currentManager?.id;
        html += `<tr class="ft-row${isMe?' ft-row-me':''}">`;
        html += `<td class="ft-name-col" style="color:#F54029;font-weight:700;">${mgr.name}</td>`;
        for (let d = fromDay; d <= toDay; d++) {
          const shift = (mgrData.days || {})[d] || '';
          const zone  = (mgrData.zones || {})[d] || null;
          if (!shift || shift === 'В') {
            html += `<td class="ft-cell ft-off">·</td>`;
          } else {
            const zk = zone ? 'ft-z-' + zoneKey(zone) : '';
            const zColor = zone ? (ZONE_COLORS_MAP[zoneKey(zone)] || '') : '';
            html += `<td class="ft-cell ${zk}"><span class="ft-shift" style="color:#F54029;">${shift}</span>`;
            if (zone) html += `<span class="ft-zone" style="color:${zColor}">${zone}</span>`;
            html += `</td>`;
          }
        }
        html += '</tr>';
      });
    }
    // Employees
    let lastGroup = null;
    allEmps.forEach(emp => {
      const g = empGroup(emp);
      if (g !== lastGroup) {
        const label = g === 'pro' ? 'ПРО' : g === 'waiter' ? 'Официанты' : 'Раннеры';
        html += `<tr><td class="ft-group-header" colspan="${cols + 1}">${label}</td></tr>`;
        lastGroup = g;
      }
      html += `<tr class="ft-row">`;
      html += `<td class="ft-name-col">${emp.name}</td>`;
      for (let d = fromDay; d <= toDay; d++) {
        const empData = state._swapSchedCells[emp.id] || {};
        const shift = (empData.days || {})[d] || '';
        const zone  = (empData.zones || {})[d] || null;
        if (!shift || shift === 'off') {
          html += `<td class="ft-cell ft-off">·</td>`;
        } else {
          const zk = zone ? 'ft-z-' + zoneKey(zone) : '';
          const zColor = zone ? (ZONE_COLORS_MAP[zoneKey(zone)] || '') : '';
          html += `<td class="ft-cell ${zk}"><span class="ft-shift">${shift}</span>`;
          if (zone) html += `<span class="ft-zone" style="color:${zColor}">${zone}</span>`;
          html += `</td>`;
        }
      }
      html += '</tr>';
    });
    html += '</tbody>';
    el.innerHTML = html;
  }

  const totalDays = periodEnd - periodStart + 1;
  if (totalDays > 15) {
    const mid = periodStart + Math.floor(totalDays / 2) - 1;
    buildMgrHalf('mgr-full-table-a', 'mgr-full-table-label-a', periodStart, mid);
    buildMgrHalf('mgr-full-table-b', 'mgr-full-table-label-b', mid + 1, periodEnd);
  } else {
    buildMgrHalf('mgr-full-table-a', 'mgr-full-table-label-a', periodStart, periodEnd);
    const lbEl = document.getElementById('mgr-full-table-label-b');
    const tbEl = document.getElementById('mgr-full-table-b');
    if (lbEl) lbEl.style.display = 'none';
    if (tbEl) tbEl.style.display = 'none';
  }
}
