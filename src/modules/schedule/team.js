import { scheduleToday } from '../../utils/months.js';
import { empGroup } from './table.js';
import { EMPLOYEES } from '../../services/employees.js';
import { state } from '../../core/state.js';
import { renderManagerGroup } from '../../manager/team.js';
export { renderNextShiftComposition };

// ── СОСТАВ СЛЕДУЮЩЕЙ СМЕНЫ ──
function renderNextShiftComposition(selectedDay) {
  const el = document.getElementById('sub-next');
  if (!el) return;
  if (!state.currentEmployee || !state._swapSchedCells || !state._swapSchedMeta) {
    el.innerHTML = '<div style="padding:2rem;text-align:center;color:rgba(255,255,255,0.4)">Загрузка…</div>';
    return;
  }

  const { year, monthIdx, periodStart, periodEnd, month } = state._swapSchedMeta;
  const myEmpData = state._swapSchedCells[state.currentEmployee.id] || {};
  const myDays  = myEmpData.days  || {};
  const myZones = myEmpData.zones || {};

  const today = scheduleToday(year, monthIdx);

  // Find next working day (auto)
  let autoNextDay = null;
  for (let d = Math.max(today, periodStart); d <= periodEnd; d++) {
    const v = myDays[d];
    if (v && v !== 'off') { autoNextDay = d; break; }
  }

  // Collect all days that have at least 1 worker
  const workDays = [];
  for (let d = periodStart; d <= periodEnd; d++) {
    let hasWorkers = false;
    for (const empId in state._swapSchedCells) {
      const s = (state._swapSchedCells[empId].days || {})[d];
      if (s && s !== 'off') { hasWorkers = true; break; }
    }
    if (hasWorkers) workDays.push(d);
  }

  // Determine which day to display
  const displayDay = selectedDay || state._selectedCompositionDay || autoNextDay || (workDays[0] ?? null);
  state._selectedCompositionDay = displayDay;

  if (!displayDay) {
    el.innerHTML = '<div style="padding:2rem;text-align:center;color:rgba(255,255,255,0.4)">Нет смен в этом периоде</div>';
    return;
  }

  const DOW_SHORT = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];
  const ZONE_COLORS_MAP2 = { 'бар':'#4caf7d','лифт':'#8ab4f8','печка':'#f5a83e','мангал':'#F54029' };
  function zoneKey2(z){ return z ? z.toLowerCase().trim() : ''; }

  // Day picker row
  let pickerHtml = `<div style="overflow-x:auto;padding:0.6rem 0.8rem 0.2rem;display:flex;gap:0.4rem;scrollbar-width:none;">`;
  for (const d of workDays) {
    const dow = new Date(year, monthIdx, d).getDay();
    const isSelected = d === displayDay;
    const isToday = d === today;
    const myShift = myDays[d];
    const hasMine = myShift && myShift !== 'off';
    const bg = isSelected ? '#F54029' : hasMine ? 'rgba(76,175,125,0.18)' : 'rgba(245,64,41,0.12)';
    const color = isSelected ? '#fff' : hasMine ? '#4caf7d' : 'rgba(230,80,60,0.85)';
    const border = isToday && !isSelected ? '1px solid rgba(255,255,255,0.3)' : hasMine ? '1px solid rgba(76,175,125,0.3)' : '1px solid rgba(245,64,41,0.2)';
    pickerHtml += `<button onclick="renderNextShiftComposition(${d})" style="flex-shrink:0;background:${bg};color:${color};border:${border};border-radius:8px;padding:0.3rem 0.5rem;font-size:0.7rem;cursor:pointer;min-width:36px;text-align:center;font-family:inherit;line-height:1.2;">
      <div style="font-weight:700">${d}</div>
      <div style="opacity:0.8;font-size:0.6rem">${DOW_SHORT[dow]}</div>
    </button>`;
  }
  pickerHtml += `</div>`;

  // My shift for this day
  const myShiftVal = myDays[displayDay] || 'off';
  const myZone = myZones[displayDay] || null;
  const isMyOff = !myShiftVal || myShiftVal === 'off';

  // Gather coworkers
  const waiters = [], runners = [];
  EMPLOYEES.forEach(emp => {
    if (emp.id === state.currentEmployee.id) return;
    const empData = state._swapSchedCells[emp.id] || {};
    const shift = (empData.days || {})[displayDay] || '';
    if (!shift || shift === 'off') return;
    const zone = (empData.zones || {})[displayDay] || null;
    const role = empGroup(emp);
    const zk = zoneKey2(zone);
    const zColor = ZONE_COLORS_MAP2[zk] || '';
    const nameStyle = zColor ? `color:${zColor};font-weight:600` : '';
    const entry = { emp, shift, zone, nameStyle, zColor };
    if (role === 'runner') runners.push(entry);
    else waiters.push(entry);
  });

  function shiftOrder(s) {
    const v = (s||'').toUpperCase();
    if (v.startsWith('У')) return 0;
    if (v.startsWith('Д')) return 1;
    if (v === 'Б' || v.startsWith('БВ') || v.startsWith('Б1') || v.startsWith('Б2')) return 2;
    if (v.startsWith('В') || v.startsWith('Б')) return 3;
    return 4;
  }
  function shiftLabel(s) {
    const v = (s||'').toUpperCase();
    if (v.startsWith('У')) return 'Утро';
    if (v.startsWith('Д')) return 'День';
    if (v === 'Б' || v.startsWith('БВ') || v.startsWith('Б1') || v.startsWith('Б2')) return 'Бар';
    if (v.startsWith('В')) return 'Вечер';
    return '';
  }
  function renderGroup(label, list) {
    if (!list.length) return '';
    // Sort by shift time order
    const sorted = [...list].sort((a,b) => shiftOrder(a.shift) - shiftOrder(b.shift));
    // Group by shift label
    const groups = {};
    for (const item of sorted) {
      const sl = shiftLabel(item.shift) || item.shift;
      if (!groups[sl]) groups[sl] = [];
      groups[sl].push(item);
    }
    let h = `<div style="font-size:0.65rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:rgba(255,255,255,0.35);padding:0.75rem 0 0.3rem;">${label}</div>`;
    for (const [slabel, items] of Object.entries(groups)) {
      h += `<div style="font-size:0.6rem;color:rgba(255,255,255,0.3);padding:0.15rem 0 0.2rem;letter-spacing:.04em;">${slabel}</div>`;
      for (const {emp, shift, zone, zColor} of items) {
        const zoneBadge = zone ? `<span style="font-size:0.65rem;color:${zColor||'rgba(255,255,255,0.5)'};font-weight:600">${zone}</span>` : '';
        const nameColor = zColor ? zColor : 'rgba(255,255,255,0.9)';
        h += `<div style="display:flex;align-items:center;gap:0.5rem;padding:0.28rem 0.5rem;margin-bottom:0.15rem;background:rgba(255,255,255,0.04);border-radius:8px;">
          <span style="color:${nameColor};font-size:0.8rem;font-weight:600;min-width:60px">${emp.name}</span>
          <span style="color:rgba(255,255,255,0.35);font-size:0.7rem">${shift}</span>
          ${zoneBadge}
        </div>`;
      }
    }
    return h;
  }

  const dow = new Date(year, monthIdx, displayDay).getDay();
  const DOW_FULL2 = ['Воскресенье','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота'];

  let myBlock = '';
  if (!isMyOff) {
    const zk = zoneKey2(myZone);
    const zColor = ZONE_COLORS_MAP2[zk] || '';
    const zoneLine = myZone ? `<span style="color:${zColor};font-size:0.72rem;margin-left:0.4rem">${myZone}</span>` : '';
    myBlock = `<div style="background:rgba(245,64,41,0.1);border:1px solid rgba(245,64,41,0.25);border-radius:10px;padding:0.5rem 0.75rem;margin-bottom:0.6rem;display:flex;align-items:center;gap:0.4rem;">
      <span style="font-size:0.75rem;color:rgba(255,255,255,0.6)">Твоя смена:</span>
      <span style="font-weight:700;color:#F54029">${myShiftVal}</span>${zoneLine}
    </div>`;
  } else {
    myBlock = `<div style="background:rgba(255,255,255,0.04);border-radius:10px;padding:0.5rem 0.75rem;margin-bottom:0.6rem;font-size:0.75rem;color:rgba(255,255,255,0.35)">У тебя выходной</div>`;
  }

  const body = `
    <div style="padding:0 0.8rem 1rem;">
      <div style="font-size:0.7rem;color:rgba(255,255,255,0.4);padding:0.4rem 0 0.6rem;">${DOW_FULL2[dow]}, ${displayDay} ${month}</div>
      ${myBlock}
      <div class="s-label" style="font-size:0.72rem;font-weight:700;color:rgba(255,255,255,0.7);margin-bottom:0.5rem;">Состав смены</div>
      ${(() => {
        if (typeof state.MANAGERS !== 'undefined' && state.MANAGERS.length && state._swapSchedManagerData) {
          const managersOnShift = state.MANAGERS.filter(m => {
            const mDays = (state._swapSchedManagerData[m.id] || {}).days || {};
            const v = mDays[String(displayDay)];
            return v && v !== 'В';
          }).map(m => {
            const mDays = (state._swapSchedManagerData[m.id] || {}).days || {};
            const mZones = (state._swapSchedManagerData[m.id] || {}).zones || {};
            return { ...m, shift: mDays[String(displayDay)] || '', zone: mZones[String(displayDay)] || '' };
          });
          if (managersOnShift.length) return renderManagerGroup(managersOnShift);
        }
        return '';
      })()}
      ${renderGroup('Официанты', waiters)}
      ${renderGroup('Раннеры', runners)}
      ${(!waiters.length && !runners.length) ? '<div style="color:rgba(255,255,255,0.3);font-size:0.8rem;padding:0.5rem 0">Нет данных по смене</div>' : ''}
    </div>`;

  el.innerHTML = pickerHtml + body;
}
