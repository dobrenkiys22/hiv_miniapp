import { db } from '../../services/firebase.js';
import { state } from '../../core/state.js';
export { EVENTS, fmtEvDate, loadEventsFromFirestore };

// ── EVENTS DATA — загружается из Firestore ──
let EVENTS = [];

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
    EVENTS = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b)=>String(a.sortKey).localeCompare(String(b.sortKey)));
    state.EVENTS_CACHE = EVENTS.slice();
    onChange();
  }, () => { /* сохраняем последнюю загрузку */ });
}
