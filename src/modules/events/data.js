import { db } from '../../services/firebase.js';
import { state } from '../../core/state.js';
export { EVENTS, fmtEvDate, loadEventsFromFirestore };

// ── EVENTS DATA — загружается из Firestore ──
let EVENTS = [
  {
    day: '03–04', mon: 'авг', type: 'sport', label: '⚽️ Активность',
    title: 'Ночной футбол',
    date: '3–4 августа, ночь',
    desc: 'Запись открывается во время анонса в канале — следите за постами!',
    organizers: [{ name: 'Дмитрий Бабинов', handle: 'dmitriibabinov' }],
    past: true
  },
  {
    day: '12', mon: 'авг', type: 'sport', label: '🏐 Активность',
    title: 'Волейбол',
    date: '12 августа',
    desc: 'Пляжный или обычный — определимся на месте.\nЗапись открывается во время анонса в канале.',
    organizers: [{ name: 'Дмитрий Бабинов', handle: 'dmitriibabinov' }],
    past: true
  },
  {
    day: '16', mon: 'авг', type: 'training', label: '📚 Тренинг',
    title: 'Тренинг самопрезентации',
    date: '16 августа',
    desc: 'Работаем над навыками самопрезентации и общения с гостями.',
    organizers: [
      { name: 'Организатор', handle: 'dhkgsfknx' },
      { name: 'Калинин', handle: 'typicalkalinin' }
    ],
    past: true
  },
  {
    day: '17', mon: 'авг', type: 'training', label: '🍷 Тренинг',
    title: 'Винный тренинг',
    date: '17 августа',
    desc: 'Разбираем карту вин — новые позиции, подача, рекомендации.',
    organizers: [{ name: 'Ксюша', handle: 'ksuhony' }],
    past: true
  },
  {
    day: '18', mon: 'авг', type: 'training', label: '📚 Тренинг',
    title: 'Тренинг самопрезентации',
    date: '18 августа',
    desc: 'Второй поток тренинга для тех, кто не попал 16-го.',
    organizers: [
      { name: 'Организатор', handle: 'dhkgsfknx' },
      { name: 'Калинин', handle: 'typicalkalinin' }
    ],
    past: true
  },
  {
    day: '19', mon: 'авг', type: 'sport', label: '🧘 Активность',
    title: 'Йога',
    date: '19 августа, 15:30',
    desc: 'Запись открывается во время анонса в канале — следите за постами!',
    organizers: [{ name: 'Организатор', handle: 'Suckmydickyouslut' }],
    past: true
  },
  {
    day: '20', mon: 'авг', type: 'sport', label: '🎱 Активность',
    title: 'Бильярд',
    date: '20 августа',
    desc: 'Командные партии, призы победителям 🏆\nЗапись во время анонса в канале.',
    organizers: [{ name: 'Дмитрий Бабинов', handle: 'dmitriibabinov' }],
    past: true
  },
  {
    day: '24', mon: 'авг', type: 'training', label: '🍷 Тренинг',
    title: 'Винный тренинг',
    date: '24 августа',
    desc: 'Второй поток — углублённый разбор грузинских вин.',
    organizers: [{ name: 'Ксюша', handle: 'ksuhony' }],
    past: true
  },
  {
    day: '25', mon: 'авг', type: 'sport', label: '😱 Активность',
    title: 'Бампер-бол',
    date: '25 августа',
    desc: 'Впервые! Смешная командная игра в надувных шарах.\nЗапись открывается во время анонса — мест мало!',
    organizers: [{ name: 'Дмитрий Бабинов', handle: 'dmitriibabinov' }],
    past: true
  },
  {
    day: '27', mon: 'авг', type: 'fun', label: '🍿 Досуг',
    title: 'Фильм «Одиссея»',
    date: '27 августа, вечер · Офис',
    desc: 'Совместный просмотр фильма в офисе.\nЗапись во время анонса — нужно знать количество мест.',
    organizers: [{ name: 'Дмитрий Бабинов', handle: 'dmitriibabinov' }],
    past: true
  },
];

// Форматирует дату события для отображения
function fmtEvDate(ev) {
  if (ev.day && ev.mon) return ev.day + ' ' + ev.mon;
  const dateStr = ev.sortKey || ev.date;
  if (!dateStr) return ev.date || '';
  const d = new Date(dateStr + 'T12:00:00');
  const MONTHS_SHORT = ['ЯНВ','ФЕВ','МАР','АПР','МАЙ','ИЮН','ИЮЛ','АВГ','СЕН','ОКТ','НОЯ','ДЕК'];
  return d.getDate() + ' ' + MONTHS_SHORT[d.getMonth()];
}

// Real-time слушатель событий — обновляет у всех пользователей мгновенно
let _eventsUnsubscribe = null;

function loadEventsFromFirestore(onChange) {
  if (!db) return;
  if (_eventsUnsubscribe) _eventsUnsubscribe();
  // Слушаем коллекцию events, сортируем по date (есть у всех событий)
  _eventsUnsubscribe = db.collection('events').orderBy('date').onSnapshot(snap => {
    if (!snap.empty) {
      EVENTS = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    }
    state.EVENTS_CACHE = EVENTS.slice();
    onChange();
  }, () => { /* fallback: keep hardcoded */ });
}
