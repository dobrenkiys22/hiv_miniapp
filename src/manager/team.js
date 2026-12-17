import { empGroup } from '../modules/schedule/table.js';
import { EMPLOYEES } from '../services/employees.js';
import { state } from '../core/state.js';
export { renderMgrComposeSub, _mgrComposePick2, renderMgrCompose, _mgrComposePick, renderManagerGroup };

// Render composition in the sched tab (reuses renderMgrCompose logic but targets mgr-compose-content2)
function renderMgrComposeSub() {
  const cont2 = document.getElementById('mgr-compose-content2');
  if (!cont2) return;
  // temporarily swap target, call renderMgrCompose logic inline
  const saved = document.getElementById('mgr-compose-content');
  // We'll just clone the logic by pointing to content2
  _renderMgrComposeInto('mgr-compose-content2');
}

async function _renderMgrComposeInto(targetId) {
  const cont = document.getElementById(targetId);
  if (!cont) return;
  if (!state._swapSchedCells || !state._swapSchedMeta) {
    cont.innerHTML = '<div style="color:rgba(255,255,255,0.4);padding:1rem;text-align:center;">Загрузка расписания…</div>';
    return;
  }
  const { year, monthIdx, periodStart, periodEnd, month } = state._swapSchedMeta;
  const now = new Date();
  const today = now.getDate();
  const workDays = [];
  for (let d = periodStart; d <= periodEnd; d++) {
    let hasWorkers = false;
    for (const empId in state._swapSchedCells) {
      const s = (state._swapSchedCells[empId].days || {})[d];
      if (s && s !== 'off') { hasWorkers = true; break; }
    }
    if (!hasWorkers && state._swapSchedManagerData) {
      for (const mId in state._swapSchedManagerData) {
        const v = (state._swapSchedManagerData[mId].days || {})[String(d)];
        if (v && v !== 'В') { hasWorkers = true; break; }
      }
    }
    if (hasWorkers) workDays.push(d);
  }
  const displayDay = state._selectedCompositionDay || workDays.find(d => d >= today) || workDays[0];
  if (!displayDay) {
    cont.innerHTML = '<div style="color:rgba(255,255,255,0.4);padding:1rem;text-align:center;">Нет смен в этом периоде</div>';
    return;
  }
  const DOW_SHORT = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];
  let pickerHtml = `<div style="overflow-x:auto;padding:0.6rem 0.8rem 0.2rem;display:flex;gap:0.4rem;scrollbar-width:none;">`;
  for (const d of workDays) {
    const dow = new Date(year, monthIdx, d).getDay();
    const isSelected = d === displayDay;
    const isToday = d === today;
    const bg = isSelected ? '#F54029' : 'rgba(245,64,41,0.12)';
    const color = isSelected ? '#fff' : 'rgba(230,80,60,0.85)';
    const border = isToday && !isSelected ? '1px solid rgba(255,255,255,0.3)' : '1px solid rgba(245,64,41,0.2)';
    pickerHtml += `<button onclick="_mgrComposePick2(${d},'${targetId}')" style="flex-shrink:0;background:${bg};color:${color};border:${border};border-radius:8px;padding:0.3rem 0.5rem;font-size:0.7rem;cursor:pointer;min-width:36px;text-align:center;font-family:inherit;line-height:1.2;">
      <div style="font-weight:700">${d}</div>
      <div style="opacity:0.8;font-size:0.6rem">${DOW_SHORT[dow]}</div>
    </button>`;
  }
  pickerHtml += `</div>`;
  const ZONE_COLORS_MAP2 = { 'бар':'#4caf7d','лифт':'#8ab4f8','печка':'#f5a83e','мангал':'#F54029' };
  function zoneKey2(z){ return z ? z.toLowerCase().trim() : ''; }
  const waiters = [], runners = [];
  EMPLOYEES.forEach(emp => {
    const empData = state._swapSchedCells[emp.id] || {};
    const shift = (empData.days || {})[displayDay] || '';
    if (!shift || shift === 'off') return;
    const zone = (empData.zones || {})[displayDay] || null;
    const role = empGroup(emp);
    const zk = zoneKey2(zone);
    const zColor = ZONE_COLORS_MAP2[zk] || '';
    const entry = { emp, shift, zone, zColor };
    if (role === 'runner') runners.push(entry);
    else waiters.push(entry);
  });
  function renderGrp2(label, list) {
    if (!list.length) return '';
    let h = `<div style="font-size:0.65rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:rgba(255,255,255,0.35);padding:0.75rem 0 0.3rem;">${label}</div>`;
    list.forEach(({emp, shift, zone, zColor}) => {
      const zoneBadge = zone ? `<span style="font-size:0.65rem;color:${zColor||'rgba(255,255,255,0.5)'};font-weight:600">${zone}</span>` : '';
      const nameColor = zColor ? zColor : 'rgba(255,255,255,0.9)';
      h += `<div style="display:flex;align-items:center;gap:0.5rem;padding:0.28rem 0.5rem;margin-bottom:0.15rem;background:rgba(255,255,255,0.04);border-radius:8px;">
        <span style="color:${nameColor};font-size:0.8rem;font-weight:600;min-width:60px">${emp.name}</span>
        <span style="color:rgba(255,255,255,0.35);font-size:0.7rem">${shift}</span>
        ${zoneBadge}
      </div>`;
    });
    return h;
  }
  let mgrBlock = '';
  if (state.MANAGERS.length && state._swapSchedManagerData) {
    const managersOnShift = state.MANAGERS.filter(m => {
      const mDays = (state._swapSchedManagerData[m.id] || {}).days || {};
      const v = mDays[String(displayDay)];
      return v && v !== 'В';
    }).map(m => {
      const mDays = (state._swapSchedManagerData[m.id] || {}).days || {};
      const mZones = (state._swapSchedManagerData[m.id] || {}).zones || {};
      return { ...m, shift: mDays[String(displayDay)] || '', zone: mZones[String(displayDay)] || '' };
    });
    if (managersOnShift.length) mgrBlock = renderManagerGroup(managersOnShift);
  }
  const DOW_FULL2 = ['Воскресенье','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота'];
  const dow = new Date(year, monthIdx, displayDay).getDay();
  const body = `<div style="padding:0 0.8rem 1rem;">
    <div style="font-size:0.7rem;color:rgba(255,255,255,0.4);padding:0.4rem 0 0.6rem;">${DOW_FULL2[dow]}, ${displayDay} ${month}</div>
    <div class="s-label" style="font-size:0.72rem;font-weight:700;color:rgba(255,255,255,0.7);margin-bottom:0.5rem;">Состав смены</div>
    ${mgrBlock}
    ${renderGrp2('Официанты', waiters)}
    ${renderGrp2('Раннеры', runners)}
    ${(!waiters.length && !runners.length && !mgrBlock) ? '<div style="color:rgba(255,255,255,0.3);font-size:0.8rem;padding:0.5rem 0">Нет данных по смене</div>' : ''}
  </div>`;
  cont.innerHTML = pickerHtml + body;
}

function _mgrComposePick2(day, targetId) {
  state._selectedCompositionDay = day;
  _renderMgrComposeInto(targetId);
}

// ── MANAGER SHIFT COMPOSITION ──
async function renderMgrCompose() {
  const cont = document.getElementById('mgr-compose-content');
  if (!cont) return;
  if (!state._swapSchedCells || !state._swapSchedMeta) {
    cont.innerHTML = '<div style="color:rgba(255,255,255,0.4);padding:1rem;text-align:center;">Загрузка расписания…</div>';
    return;
  }
  // Build composition HTML similar to renderNextShiftComposition but render into cont
  const { year, monthIdx, periodStart, periodEnd, month } = state._swapSchedMeta;
  const now = new Date();
  const today = now.getDate();
  const workDays = [];
  for (let d = periodStart; d <= periodEnd; d++) {
    let hasWorkers = false;
    for (const empId in state._swapSchedCells) {
      const s = (state._swapSchedCells[empId].days || {})[d];
      if (s && s !== 'off') { hasWorkers = true; break; }
    }
    if (hasWorkers) workDays.push(d);
  }
  const displayDay = state._selectedCompositionDay || workDays.find(d => d >= today) || workDays[0];
  if (!displayDay) {
    cont.innerHTML = '<div style="color:rgba(255,255,255,0.4);padding:1rem;text-align:center;">Нет смен в этом периоде</div>';
    return;
  }
  const DOW_SHORT = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];
  let pickerHtml = `<div style="overflow-x:auto;padding:0.6rem 0.8rem 0.2rem;display:flex;gap:0.4rem;scrollbar-width:none;">`;
  for (const d of workDays) {
    const dow = new Date(year, monthIdx, d).getDay();
    const isSelected = d === displayDay;
    const isToday = d === today;
    const bg = isSelected ? '#F54029' : 'rgba(245,64,41,0.12)';
    const color = isSelected ? '#fff' : 'rgba(230,80,60,0.85)';
    const border = isToday && !isSelected ? '1px solid rgba(255,255,255,0.3)' : '1px solid rgba(245,64,41,0.2)';
    pickerHtml += `<button onclick="_mgrComposePick(${d})" style="flex-shrink:0;background:${bg};color:${color};border:${border};border-radius:8px;padding:0.3rem 0.5rem;font-size:0.7rem;cursor:pointer;min-width:36px;text-align:center;font-family:inherit;line-height:1.2;">
      <div style="font-weight:700">${d}</div>
      <div style="opacity:0.8;font-size:0.6rem">${DOW_SHORT[dow]}</div>
    </button>`;
  }
  pickerHtml += `</div>`;
  const ZONE_COLORS_MAP2 = { 'бар':'#4caf7d','лифт':'#8ab4f8','печка':'#f5a83e','мангал':'#F54029' };
  function zoneKey2(z){ return z ? z.toLowerCase().trim() : ''; }
  const waiters = [], runners = [];
  EMPLOYEES.forEach(emp => {
    const empData = state._swapSchedCells[emp.id] || {};
    const shift = (empData.days || {})[displayDay] || '';
    if (!shift || shift === 'off') return;
    const zone = (empData.zones || {})[displayDay] || null;
    const role = empGroup(emp);
    const zk = zoneKey2(zone);
    const zColor = ZONE_COLORS_MAP2[zk] || '';
    const entry = { emp, shift, zone, zColor };
    if (role === 'runner') runners.push(entry);
    else waiters.push(entry);
  });
  function renderGrp(label, list) {
    if (!list.length) return '';
    let h = `<div style="font-size:0.65rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:rgba(255,255,255,0.35);padding:0.75rem 0 0.3rem;">${label}</div>`;
    list.forEach(({emp, shift, zone, zColor}) => {
      const zoneBadge = zone ? `<span style="font-size:0.65rem;color:${zColor||'rgba(255,255,255,0.5)'};font-weight:600">${zone}</span>` : '';
      const nameColor = zColor ? zColor : 'rgba(255,255,255,0.9)';
      h += `<div style="display:flex;align-items:center;gap:0.5rem;padding:0.28rem 0.5rem;margin-bottom:0.15rem;background:rgba(255,255,255,0.04);border-radius:8px;">
        <span style="color:${nameColor};font-size:0.8rem;font-weight:600;min-width:60px">${emp.name}</span>
        <span style="color:rgba(255,255,255,0.35);font-size:0.7rem">${shift}</span>
        ${zoneBadge}
      </div>`;
    });
    return h;
  }
  // Managers on shift
  let mgrBlock = '';
  if (state.MANAGERS.length && state._swapSchedManagerData) {
    const managersOnShift = state.MANAGERS.filter(m => {
      const mDays = (state._swapSchedManagerData[m.id] || {}).days || {};
      const v = mDays[String(displayDay)];
      return v && v !== 'В';
    }).map(m => {
      const mDays = (state._swapSchedManagerData[m.id] || {}).days || {};
      const mZones = (state._swapSchedManagerData[m.id] || {}).zones || {};
      return { ...m, shift: mDays[String(displayDay)] || '', zone: mZones[String(displayDay)] || '' };
    });
    if (managersOnShift.length) {
      mgrBlock = renderManagerGroup(managersOnShift);
    }
  }
  const DOW_FULL2 = ['Воскресенье','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота'];
  const dow = new Date(year, monthIdx, displayDay).getDay();
  const body = `<div style="padding:0 0.8rem 1rem;">
    <div style="font-size:0.7rem;color:rgba(255,255,255,0.4);padding:0.4rem 0 0.6rem;">${DOW_FULL2[dow]}, ${displayDay} ${month}</div>
    <div class="s-label" style="font-size:0.72rem;font-weight:700;color:rgba(255,255,255,0.7);margin-bottom:0.5rem;">Состав смены</div>
    ${mgrBlock}
    ${renderGrp('Официанты', waiters)}
    ${renderGrp('Раннеры', runners)}
    ${(!waiters.length && !runners.length && !mgrBlock) ? '<div style="color:rgba(255,255,255,0.3);font-size:0.8rem;padding:0.5rem 0">Нет данных по смене</div>' : ''}
  </div>`;
  cont.innerHTML = pickerHtml + body;
}

function _mgrComposePick(day) {
  state._selectedCompositionDay = day;
  renderMgrCompose();
}

function renderManagerGroup(managers) {
  let h = `<div style="margin-bottom:1.2rem;">
    <div style="font-size:0.65rem;font-weight:700;letter-spacing:0.08em;color:#F54029;text-transform:uppercase;margin-bottom:0.6rem;padding-left:0.2rem;">Менеджеры</div>`;
  managers.forEach(m => {
    const zoneBadge = m.zone ? `<span style="font-size:0.65rem;padding:0.15rem 0.4rem;border-radius:5px;background:rgba(245,168,62,0.2);color:#f5a83e;margin-left:0.3rem;">${m.zone}</span>` : '';
    h += `<div style="display:flex;align-items:center;gap:0.5rem;padding:0.35rem 0;border-bottom:1px solid rgba(255,255,255,0.05);">
      <span style="font-size:0.85rem;font-weight:700;color:#fff;min-width:70px;">${m.name}</span>
      <span style="font-size:0.75rem;color:rgba(255,255,255,0.5);">${m.shift}</span>
      ${zoneBadge}
    </div>`;
  });
  h += '</div>';
  return h;
}
