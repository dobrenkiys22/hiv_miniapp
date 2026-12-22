import { renderWeeks } from '../wishes/calendar.js';
import { scheduleToday } from '../../utils/months.js';

export const isWork = shift => Boolean(shift && shift !== 'off');
export const managerShift = shift => ['Х','X'].includes(shift) ? 'Весь день' : shift;

export function compositionCalendar(meta, days, requested, select) {
  const { year, monthIdx, periodStart:start, periodEnd:end, month } = meta;
  const today = scheduleToday(year, monthIdx);
  let displayDay = Number(requested);
  if (!(displayDay >= start && displayDay <= end)) {
    displayDay = Math.min(end, Math.max(start, today));
    for (let d = displayDay; d <= end; d++) {
      if (isWork(days[d])) { displayDay = d; break; }
    }
  }
  const picker = document.createElement('div');
  picker.className = 'composition-calendar';
  const legend = document.createElement('div');
  legend.textContent = month + ' ' + year;
  const key = document.createElement('span');
  key.textContent = '● Мои смены';
  legend.append(key);
  const grid = document.createElement('div');
  grid.className = 'wish-day-grid';
  renderWeeks(grid, year, monthIdx, start, end, (d, weekday) => {
    const button = document.createElement('button');
    button.type = 'button';
    const mine = isWork(days[d]);
    button.className = 'wish-day-cell' + (mine ? ' my-work' : '');
    button.textContent = d;
    button.setAttribute('aria-label', weekday + ', ' + d + (mine ? ', моя смена' : ''));
    button.setAttribute('aria-pressed', String(d === displayDay));
    if (d === today) button.setAttribute('aria-current','date');
    button.onclick = () => select(d);
    return button;
  });
  picker.append(legend, grid);
  return { picker, displayDay };
}

export function compositionZone(role, zone) {
  return zone?.trim() || (role === 'runner' ? 'посуда' : '');
}
