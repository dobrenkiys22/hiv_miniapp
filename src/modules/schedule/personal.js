import { scheduleToday } from '../../utils/months.js';
import { zoneClass } from './table.js';
import { state } from '../../core/state.js';
export { renderMyStripFirebase };

// Рендер сетки-календаря из Firebase-данных (без горизонтального скролла)
function renderMyStripFirebase(containerId, days, zones, dowFn, startDay, endDay, year, monthIdx) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const todayDate = scheduleToday(year, monthIdx);
  const canSwap = containerId === 'my-strip';
  const vacSet = new Set(canSwap ? state.currentEmployee?.vacationDays || [] : []);
  let html = '';
  // Ведущие пустые ячейки (Пн=0..Вс=6, getDay: 0=Вс)
  const firstDowJs = dowFn(startDay); // 0=Sun,1=Mon..6=Sat
  const leadingEmpty = (firstDowJs + 6) % 7; // Mon-first
  for (let i = 0; i < leadingEmpty; i++) html += '<div class="day-card-empty"></div>';
  for (let d = startDay; d <= endDay; d++) {
    const isToday = d === todayDate;
    if (vacSet.has(d)) {
      html += `<div class="day-card vac${isToday?' today':''}">
        <div class="dc-num">${d}</div>
        <div class="dc-shift">отп</div></div>`;
      continue;
    }
    const v = days[d] || 'off';
    if (v === 'off' || !v) {
      html += `<div class="day-card off${isToday?' today':''}">
        <div class="dc-num">${d}</div>
        <div class="dc-shift">—</div></div>`;
    } else {
      let shift = v.split('/')[0];
      if (shift === 'В') {
        const _dow = dowFn(d);
        shift = _dow === 5 ? 'В16' : (_dow === 0 || _dow === 6) ? 'В15' : 'В18';
      }
      const zone = (zones && zones[d]) || v.split('/')[1] || null;
      const zc = zoneClass(zone);
      const rawShift = v.replace(/'/g, "\\'");
      html += `<div class="day-card work${zc?' '+zc:''}${isToday?' today':''}"${canSwap ? ` onclick="openSwapSheet(${d},'${rawShift}')"` : ''}>
        <div class="dc-num">${d}</div>
        <div class="dc-shift">${shift}${zone?`<div class="dc-zone">${zone}</div>`:''}</div></div>`;
    }
  }
  el.innerHTML = html;
  // Скроллим к сегодня вертикально
  setTimeout(() => {
    const todayCard = el.querySelector('.day-card.today');
    if (todayCard) todayCard.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, 100);
}
