import { showSignup } from './signup.js';
import { EVENTS } from './data.js';
import { loadMyRsvpAndRender } from './rsvp.js';
import { applyTwemoji } from '../../utils/emoji.js';
export { renderEventsList, openEvModal, closeEvModal };

// loadEventsFromFirestore() вызывается ниже, после инициализации Firebase

export const TYPE_STYLE = {
  sport:    { bg: 'rgba(245,64,41,0.15)', color: '#F54029' },
  training: { bg: 'rgba(138,180,248,0.15)', color: '#8ab4f8' },
  fun:      { bg: 'rgba(251,191,36,0.15)', color: '#fbbf24' },
};

function renderEventsList() {
  renderContent();
  applyTwemoji(document.getElementById("tab-events"));
}

function renderContent() {
  const list = document.getElementById('events-list');
  if (!list) return;

  // Авто-расчёт прошедших событий по sortKey (YYYY-MM-DD) относительно сегодня
  const todayStr = new Date(Date.now()+10800000).toISOString().slice(0, 10); // YYYY-MM-DD
  EVENTS.forEach(ev => {
    if (ev.sortKey) {
      // Считаем событие прошедшим на следующий день после его даты
      const evDate = ev.endKey || ev.sortKey;
      if (ev.past || (evDate && evDate < todayStr)) ev._isPast = true;
      else ev._isPast = false;
    } else {
      ev._isPast = !!ev.past;
    }
  });

  // Динамический заголовок: текущий месяц на русском
  const MONTHS_RU = ['Январь','Февраль','Март','Апрель','Май','Июнь',
                     'Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
  const now = new Date();
  const monthLabel = document.getElementById('events-month-label');
  if (monthLabel) {
    monthLabel.textContent = `Мероприятия — ${MONTHS_RU[now.getMonth()]} ${now.getFullYear()}`;
  }

  // split past vs upcoming
  const upcoming = EVENTS.filter(e => !e._isPast);
  const past     = EVENTS.filter(e => e._isPast);

  let html = '';

  if (upcoming.length) {
    html += `<div style="padding:0.5rem 1rem 0.25rem;font-size:0.68rem;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:rgba(255,255,255,0.3);">Скоро</div>`;
    html += upcoming.map((ev) => evCard(EVENTS.indexOf(ev), ev, false)).join('');
  }
  if (past.length) {
    html += `<div style="padding:0.6rem 1rem 0.25rem;font-size:0.68rem;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:rgba(255,255,255,0.18);">Прошедшие</div>`;
    html += past.map((ev) => evCard(EVENTS.indexOf(ev), ev, true)).join('');
  }

  list.innerHTML = html;
}

function evCard(i, ev, dimmed) {
  const s = TYPE_STYLE[ev.type] || TYPE_STYLE.fun;
  const org = ev.organizers && ev.organizers.length
    ? ev.organizers.map(o => `@${o.handle}`).join(' · ')
    : (ev.addedBy ? 'Добавил: ' + ev.addedBy : '');
  // Для событий без day/mon — дерём из поля date
  let dayStr = ev.day, monStr = ev.mon;
  if ((!dayStr || !monStr) && ev.date) {
    const MONTHS_SHORT = ['ЯНВ','ФЕВ','МАР','АПР','МАЙ','ИЮН','ИЮЛ','АВГ','СЕН','ОКТ','НОЯ','ДЕК'];
    const d = new Date(ev.date + 'T12:00:00');
    dayStr = String(d.getDate()); monStr = MONTHS_SHORT[d.getMonth()];
  }
  const rsvpBadge = ev.allowRsvp
    ? `<span class="ev-rsvp-badge">📋 запись</span>` : '';
  const regBadge = !dimmed && (ev.sheetUrl || ev.internalSignup)
    ? `<span style="font-size:0.58rem;background:rgba(245,64,41,0.15);color:#F54029;border:1px solid rgba(245,64,41,0.35);padding:0.1rem 0.4rem;border-radius:6px;font-weight:700;display:inline-block;margin-top:4px;">🔴 регистрация</span>`
    : '';
  return `
  <div class="ev-card" onclick="openEvModal(${i})" style="${dimmed ? 'opacity:0.45' : ''}">
    <div class="ev-date-col"><div class="ev-day-n" style="${dimmed?'':'color:#fff'}">${dayStr||'?'}</div><div class="ev-mon-n">${monStr||''}</div></div>
    <div class="ev-body" style="flex:1">
      <span class="ev-badge eb-t" style="background:${s.bg};color:${s.color}">${ev.label||'событие'}</span>${rsvpBadge}
      <div class="ev-ttl">${ev.title}</div>
      <div class="ev-meta">${org}</div>
      ${dimmed ? '' : regBadge}
    </div>
    <svg width="8" height="14" viewBox="0 0 8 14" fill="none" style="margin-top:14px;flex-shrink:0"><path d="M1 1l6 6-6 6" stroke="rgba(255,255,255,0.2)" stroke-width="1.5" stroke-linecap="round"/></svg>
  </div>`;
}

function openEvModal(i) {
  showEventDetails(EVENTS[i]);
}

export function showEventDetails(ev, manager=false) {
  document.getElementById('ev-modal-badge').textContent = ev.label || 'событие';
  document.getElementById('ev-modal-title').textContent = ev.title;
  const date = document.getElementById('ev-modal-date');
  date.textContent = ev.date || '';
  if (ev.sortKey && (!ev.endKey || ev.endKey === ev.sortKey)) {
    const d = new Date(ev.sortKey + 'T12:00:00');
    if (Number.isFinite(d.getTime())) {
      const day = document.createElement('b');
      day.textContent = d.getDate();
      const month = 'янв фев мар апр май июн июл авг сен окт ноя дек'.split(' ')[d.getMonth()];
      date.replaceChildren(day, month + ' ' + d.getFullYear());
    }
  }
  date.hidden = !date.textContent;
  const lines = (ev.desc || '').split('\n');
  const time = /^\d{1,2}:\d{2} МСК$/.test(lines[0]) ? lines.shift() : ev.time ? ev.time + ' МСК' : '';
  const place = ev.place || (time && lines.length > 1 && lines[0].length <= 120 ? lines[0] : '');
  if (place && lines[0] === place) lines.shift();
  for (const [id,value] of [['ev-time',time],['ev-place',place]]) {
    const item = document.getElementById(id);
    item.hidden = !value;
    item.querySelector('span').textContent = value;
  }
  document.getElementById('ev-modal-desc').textContent = lines.join('\n');
  document.querySelector('.ev-modal-scroll').scrollTop = 0;

  const action = document.getElementById('ev-modal-action');
  let btns = '';

  // RSVP блок — только если у события есть id в Firestore и allowRsvp
  if (!manager && ev.allowRsvp && ev.id) {
    btns += `<div class="rsvp-section" id="rsvp-block-${ev.id}">
      <div class="rsvp-label">Отметь своё участие</div>
      <div style="font-size:0.75rem;color:rgba(255,255,255,0.35);margin-bottom:0.65rem;">Загрузка…</div>
    </div>`;
  }

  if (/^https:\/\/docs\.google\.com\/spreadsheets\//.test(ev.sheetUrl) && !ev._isPast && !ev.past) {
    btns += `<a class="ev-modal-link-btn" rel="noopener noreferrer" href="${ev.sheetUrl.replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;")}" target="_blank" style="margin-bottom:0.5rem;background:rgba(39,174,96,0.15);color:#27ae60;border:1px solid rgba(39,174,96,0.3);">
      📊 Открыть таблицу записи
    </a>`;
  }
  if (ev.organizers && ev.organizers.length) {
    ev.organizers.forEach(org => {
      if (org.handle) btns += `<a class="ev-modal-link-btn" href="https://t.me/${org.handle}" target="_blank" style="margin-bottom:0.5rem;">
        ✉️ Написать ${org.name}
      </a>`;
    });
  }
  btns += `<a class="ev-modal-link-btn" href="https://t.me/+3kLsRujJ0TljYzcy" target="_blank"
    style="background:rgba(138,180,248,0.15);color:#8ab4f8;border:1px solid rgba(138,180,248,0.25);">
    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 11L22 3l-5 18-6-5-3 3v-5l10-8-12 7z"/></svg> Следить за анонсом в канале
  </a>`;

  action.innerHTML = `<div style="display:flex;flex-direction:column;gap:0">${btns}</div>`;
  if (manager) {
    const names=(ev.organizers||[]).map(o=>o.name).filter(Boolean);
    if (names.length) {
      const by=document.createElement('p');
      by.className='ev-modal-desc';
      by.textContent='Организатор · '+names.join(', ');
      action.prepend(by);
    }
  } else showSignup(action,ev);
  document.getElementById('ev-modal').classList.add('open');

  // Загружаем RSVP статус если нужно
  if (!manager && ev.allowRsvp && ev.id) {
    loadMyRsvpAndRender(ev.id);
  }
}

function closeEvModal(e) {
  if (e.target === document.getElementById('ev-modal')) {
    document.getElementById('ev-modal').classList.remove('open');
  }
}
