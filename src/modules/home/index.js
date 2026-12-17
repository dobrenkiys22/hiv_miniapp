import { EVENTS, fmtEvDate } from '../events/data.js';
export { renderNextShift, renderBirthdays, renderMiniEvents, updateClock };

const MONTHS_SHORT = ['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'];

const DOW_FULL = ['Воскресенье','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота'];

function renderNextShift(days, year, monthIdx, periodStart, periodEnd) {
  const container = document.getElementById('next-shift-container');
  if (!container) return;
  const now = new Date();
  const today = now.getDate();
  let nextDay = null, nextShift = null;
  for (let d = Math.max(today, periodStart); d <= periodEnd; d++) {
    const v = days[d];
    if (v && v !== 'off') { nextDay = d; nextShift = v; break; }
  }
  if (!nextDay) {
    container.innerHTML = `<div class="shift-card"><div class="sc-label" style="color:rgba(255,255,255,0.4);">Смен в этом периоде нет</div></div>`;
    return;
  }
  const isToday = nextDay === today;
  const isTomorrow = nextDay === today + 1;
  const label = isToday ? 'СЕГОДНЯ' : isTomorrow ? 'ЗАВТРА' : DOW_FULL[new Date(year, monthIdx, nextDay).getDay()].toUpperCase();
  const parts = nextShift.split('/');
  const st = parts[0], zone = parts[1] || null;
  const dow7 = new Date(year, monthIdx, nextDay).getDay();
  const eveLabel = dow7 === 5 ? 'Вечерняя — В16' : (dow7 === 0 || dow7 === 6) ? 'Вечерняя — В15' : 'Вечерняя — В18';
  const stLabel = st === 'У' ? 'Утренняя — У' : st === 'Д12' ? 'Дневная — Д12' : st === 'В' ? eveLabel : st === 'В18' ? 'Вечерняя — В18' : st === 'В16' ? 'Вечерняя — В16' : st === 'В15' ? 'Вечерняя — В15' : st;
  container.innerHTML = `<div class="shift-card">
    <div class="sc-label">${label}</div>
    <div class="sc-main">
      <div class="sc-date-pill"><div class="sc-day">${nextDay}</div><div class="sc-mon">${MONTHS_SHORT[monthIdx]}</div></div>
      <div class="sc-info">
        <div class="sc-shift">${stLabel}</div>
        ${zone ? `<div class="sc-zone"><span class="sc-zone-dot"></span>Зона: ${zone}</div>` : ''}
      </div>
    </div>
  </div>`;
}

// ── BIRTHDAYS ──
const BIRTHDAYS_DATA = [
  { initials: 'АШ', name: 'Айтан Шавартаев', month: 9,  day: 23 },
  { initials: 'ДД', name: 'Даня Добренький',  month: 10, day: 4  },
  { initials: 'БО', name: 'Благов Олег',       month: 10, day: 6  },
];

const MONTHS_RU_BDAY = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];

// вызов после инициализации данных

function daysUntilBirthday(month, day) {
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(now.getFullYear(), month - 1, day);
  if (next < todayMidnight) next.setFullYear(now.getFullYear() + 1);
  return Math.round((next - todayMidnight) / 86400000);
}

function renderBirthdays() {
  const card = document.getElementById('bday-card');
  if (!card) return;
  const sorted = BIRTHDAYS_DATA.map(b => ({ ...b, days: daysUntilBirthday(b.month, b.day) }))
    .sort((a, b) => a.days - b.days);
  card.innerHTML = sorted.map(b => {
    const label = b.days === 0 ? '🎂 Сегодня!' : `через ${b.days} дн.`;
    const dateStr = `${b.day} ${MONTHS_RU_BDAY[b.month - 1]}`;
    return `<div class="bday-mini-row">
      <div class="bm-avatar">${b.initials}</div>
      <div>
        <div class="bm-name">${b.name}</div>
        <div class="bm-date">${dateStr}</div>
      </div>
      <div class="bm-tag">${label}</div>
    </div>`;
  }).join('');
}

function renderMiniEvents() {
  const container = document.getElementById('mini-events-container');
  if (!container) return;
  const dotColors = { sport:'#F54029', training:'#8ab4f8', fun:'#fbbf24', corp:'#f5c842', birthday:'#6fcfa0' };
  const todayStr = new Date().toISOString().slice(0, 10);
  const upcoming = EVENTS
    .filter(ev => {
      const key = ev.sortKey || ev.date || '';
      return key ? key >= todayStr : (!ev._isPast && !ev.past);
    })
    .sort((a, b) => {
      const ka = a.sortKey || a.date || '';
      const kb = b.sortKey || b.date || '';
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    })
    .slice(0, 3);
  if (!upcoming.length) {
    container.innerHTML = `<div style="color:rgba(255,255,255,0.3);font-size:0.8rem;padding:0.5rem 0;">Нет ближайших событий</div>`;
    return;
  }
  container.innerHTML = upcoming.map(ev => {
    const evIdx = EVENTS.indexOf(ev);
    const regBadge = ev.sheetUrl
      ? `<span style="font-size:0.58rem;background:rgba(245,64,41,0.15);color:#F54029;border:1px solid rgba(245,64,41,0.35);padding:0.08rem 0.35rem;border-radius:6px;font-weight:700;margin-left:4px;vertical-align:middle;">🔴 регистрация открыта</span>`
      : `<span style="font-size:0.58rem;background:rgba(255,255,255,0.06);color:rgba(255,255,255,0.35);border:1px solid rgba(255,255,255,0.1);padding:0.08rem 0.35rem;border-radius:6px;font-weight:600;margin-left:4px;vertical-align:middle;">регистрация не открыта</span>`;
    return `<div class="mini-event-row" onclick="openEvModal(${evIdx})" style="cursor:pointer;">
      <div class="me-dot" style="background:${dotColors[ev.type]||'#8ab4f8'};"></div>
      <div class="me-text">
        <div class="me-title">${ev.title}${regBadge}</div>
        <div class="me-when">${fmtEvDate(ev)} · ${ev.label||''}</div>
      </div>
      <div class="me-arrow">›</div>
    </div>`;
  }).join('');
}

// Real-time clock in status bar
function updateClock() {
  const el = document.querySelector('.sb-time');
  if (!el) return;
  const now = new Date();
  el.textContent = now.getHours().toString().padStart(2,'0') + ':' + now.getMinutes().toString().padStart(2,'0');
}
