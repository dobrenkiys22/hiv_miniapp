export { MONTHS_RU, DAYS_RU, MONTHS_RU_GEN };

// ── FIREBASE SYNC ──
const MONTHS_RU = {
  'январь':0,'февраль':1,'март':2,'апрель':3,'май':4,'июнь':5,
  'июль':6,'август':7,'сентябрь':8,'октябрь':9,'ноябрь':10,'декабрь':11
};

const DAYS_RU = ['Воскресенье','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота'];

const MONTHS_RU_GEN = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];

// Moscow's current calendar day relative to the first of a schedule month.
// Zero means the last day of the previous month, so day 1 is tomorrow.
export function scheduleToday(year, monthIndex, now = Date.now()) {
  const msDay = 86400000;
  return 1 + Math.floor((now + 3 * 3600000 - Date.UTC(year, monthIndex, 1)) / msDay);
}
