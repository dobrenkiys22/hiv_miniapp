import { MONTHS_RU_GEN } from '../utils/months.js';
import { compositionCalendar, isWork, managerShift } from '../modules/schedule/composition.js';
import { empGroup } from '../modules/schedule/table.js';
import { EMPLOYEES } from '../services/employees.js';
import { state } from '../core/state.js';
export { renderMgrComposeSub, _mgrComposePick2, renderMgrCompose, _mgrComposePick, renderManagerGroup };

function renderMgrComposeSub() {
  _renderMgrComposeInto('mgr-compose-content2');
}

function renderMgrCompose() {
  _renderMgrComposeInto('mgr-compose-content');
}

function _renderMgrComposeInto(targetId) {
  const cont = document.getElementById(targetId);
  if (!cont) return;
  if (!state._swapSchedCells || !state._swapSchedMeta) {
    cont.innerHTML = '<div style="color:rgba(255,255,255,0.4);padding:1rem;text-align:center;">Загрузка расписания…</div>';
    return;
  }
  const { year, monthIdx } = state._swapSchedMeta;
  const days = state._swapSchedManagerData?.[state.currentManager?.id]?.days || {};
  const { picker, displayDay } = compositionCalendar(state._swapSchedMeta, days,
    state._selectedCompositionDay, day => _mgrComposePick2(day, targetId));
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
    let h = `<div style="font-size:0.65rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#ebc373;padding:0.75rem 0 0.3rem;">${label}</div>`;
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
      return isWork(v);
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
    <div style="font-size:0.7rem;color:rgba(255,255,255,0.4);padding:0.4rem 0 0.6rem;">${DOW_FULL2[dow]}, ${displayDay} ${MONTHS_RU_GEN[monthIdx]}</div>
    <div class="s-label" style="font-size:0.72rem;font-weight:700;color:rgba(255,255,255,0.7);margin-bottom:0.5rem;">Состав смены</div>
    ${mgrBlock}
    ${renderGrp2('Официанты', waiters)}
    ${renderGrp2('Раннеры', runners)}
    ${(!waiters.length && !runners.length && !mgrBlock) ? '<div style="color:rgba(255,255,255,0.3);font-size:0.8rem;padding:0.5rem 0">Нет данных по смене</div>' : ''}
  </div>`;
  cont.innerHTML = body;
  cont.prepend(picker);
}

function _mgrComposePick2(day, targetId) {
  state._selectedCompositionDay = day;
  _renderMgrComposeInto(targetId);
}

// ── MANAGER SHIFT COMPOSITION ──
function _mgrComposePick(day) {
  state._selectedCompositionDay = day;
  renderMgrCompose();
}

function renderManagerGroup(managers) {
  let h = `<div style="margin-bottom:1.2rem;">
    <div style="font-size:0.65rem;font-weight:700;letter-spacing:0.08em;color:#ebc373;text-transform:uppercase;margin-bottom:0.6rem;padding-left:0.2rem;">Менеджеры</div>`;
  managers.forEach(m => {
    const zoneBadge = m.zone ? `<span style="font-size:0.65rem;padding:0.15rem 0.4rem;border-radius:5px;background:rgba(245,168,62,0.2);color:#f5a83e;margin-left:0.3rem;">${m.zone}</span>` : '';
    h += `<div style="display:flex;align-items:center;gap:0.5rem;padding:0.35rem 0;border-bottom:1px solid rgba(255,255,255,0.05);">
      <span style="font-size:0.85rem;font-weight:700;color:${m.id === state.currentManager?.id ? "#ff6555" : "#fff"};min-width:70px;">${m.name}</span>
      <span style="font-size:0.75rem;color:rgba(255,255,255,0.5);">${managerShift(m.shift)}</span>
      ${zoneBadge}
    </div>`;
  });
  h += '</div>';
  return h;
}
