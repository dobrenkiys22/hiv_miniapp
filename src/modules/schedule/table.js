import { MONTHS_RU_GEN, scheduleToday } from '../../utils/months.js';
import { compositionZone, isWork, managerShift } from './composition.js';
import { EMPLOYEES } from '../../services/employees.js';
import { state } from '../../core/state.js';
export { DOW, zoneClass, zoneKey, empGroup, ZONE_COLORS_MAP, renderFullTable };

// ── DATA ──
const DAYS_AUG = 31;

const DAYS_SEP = 30;

const DOW = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];

const ZONES = ['бар','мангал','печка','лифт',null];

const SHIFTS = ['У','Д12','В18','В16','В15'];

// Aug 2026 starts on Saturday (day 6)
function dowAug(d) { return (6 + d - 1) % 7; }

// 0=вс
function dowSep(d) { return (6 + 31 + d - 1) % 7; }

// Lera's schedule (Aug) — realistic mix
const LERA_AUG = {
  1:'off',2:'У/бар',3:'Д12/бар',4:'off',5:'off',6:'Д12/бар',7:'У/бар',
  8:'Д12/бар',9:'off',10:'off',11:'У/бар',12:'Д12/бар',13:'off',14:'off',
  15:'У/бар',16:'Д12/бар',17:'off',18:'off',19:'У/бар',20:'Д12/бар',
  21:'off',22:'off',23:'У/бар',24:'Д12/бар',25:'off',26:'off',
  27:'У/бар',28:'Д12/бар',29:'off',30:'off',31:'У/бар'
};

const LERA_SEP = {
  1:'Д12/бар',2:'off',3:'off',4:'У/бар',5:'Д12/бар',6:'off',7:'off',
  8:'У/бар',9:'Д12/бар',10:'off',11:'off',12:'У/бар',13:'Д12/бар',
  14:'off',15:'off',16:'У/бар',17:'off',18:'off',19:'Д12/бар',20:'У/бар',
  21:'off',22:'off',23:'Д12/бар',24:'У/бар',25:'off',26:'off',
  27:'Д12/бар',28:'У/бар',29:'off',30:'off'
};

// Full table sample — just show first ~12 employees + subset of days (1-20) for demo
const TABLE_EMPS = [
  { name:'Лера Углова',    me: true,  shifts: buildShifts(LERA_AUG) },
  { name:'Николаева Кира', me: false, shifts: gen(31,'pro') },
  { name:'Рыбникова Лиза', me: false, shifts: gen(31,'pro') },
  { name:'Сеткова Маша',   me: false, shifts: gen(31,'off') },
  { name:'Дурасова Эмилия',me: false, shifts: gen(31,'off') },
  { name:'Симонова Соня',  me: false, shifts: gen(31,'off') },
  { name:'Поклонский В.',  me: false, shifts: gen(31,'off') },
  { name:'Звездина Саша',  me: false, shifts: gen(31,'off') },
  { name:'Кирилл Игошин',  me: false, shifts: gen(31,'runner') },
  { name:'Илья Прошкин',   me: false, shifts: gen(31,'runner') },
  { name:'Айтан Шавартаев',me: false, shifts: gen(31,'runner') },
];

function buildShifts(raw) {
  const out = {};
  for (let d = 1; d <= 31; d++) {
    const v = raw[d] || 'off';
    if (v === 'off') { out[d] = { type:'off', zone:null }; }
    else {
      const [sh, zone] = v.split('/');
      out[d] = { type: sh, zone: zone||null };
    }
  }
  return out;
}

function gen(days, group) {
  // generate plausible pattern based on group
  const out = {};
  const shiftPool = group === 'runner' ? ['У','В18'] : ['У','Д12','В18'];
  const zonePool  = group === 'runner' ? [null] : ['бар','мангал','печка','лифт'];
  let workedInRow = 0;
  for (let d = 1; d <= days; d++) {
    if (workedInRow >= 2 && Math.random() < 0.5) {
      out[d] = { type:'off', zone:null }; workedInRow = 0;
    } else {
      const sh   = shiftPool[Math.floor(Math.random()*shiftPool.length)];
      const zone = zonePool[Math.floor(Math.random()*zonePool.length)];
      out[d] = { type: sh, zone }; workedInRow++;
    }
  }
  return out;
}

function zoneClass(zone) {
  return zone === 'бар' ? 'bar' : zone === 'мангал' ? 'mangal' : zone === 'печка' ? 'pechka' : zone === 'лифт' ? 'lift' : '';
}

function ftZoneClass(zone) {
  return zone === 'бар' ? 'ft-bar' : zone === 'мангал' ? 'ft-mangal' : zone === 'печка' ? 'ft-pechka' : zone === 'лифт' ? 'ft-lift' : '';
}

// ── RENDER MY SHIFTS (calendar grid, no horizontal scroll) ──
function renderMyStrip(containerId, data, dowFn, totalDays) {
  const el = document.getElementById(containerId);
  let html = '';
  const today = 27; // simulated today = Aug 27
  // Leading empty cells (Mon-first: Mon=0..Sun=6)
  const firstDow = dowFn(1); // 0=Вс,1=Пн..6=Сб
  const leadingEmpty = firstDow === 0 ? 6 : firstDow - 1;
  for (let i = 0; i < leadingEmpty; i++) html += '<div class="day-card-empty"></div>';
  for (let d = 1; d <= totalDays; d++) {
    const s = data[d];
    const isToday = containerId === 'my-strip' && d === today;
    if (s.type === 'off') {
      html += `<div class="day-card off${isToday?' today':''}">
        <div class="dc-num">${d}</div>
        <div class="dc-shift">—</div></div>`;
    } else {
      const cls = zoneClass(s.zone);
      html += `<div class="day-card ${cls}${isToday?' today':''}">
        <div class="dc-num">${d}</div>
        <div class="dc-shift">${s.type}</div></div>`;
    }
  }
  el.innerHTML = html;
}

// ── HELPERS ──
function zoneKey(zone) {
  if (!zone) return '';
  const z = (zone || '').toLowerCase();
  if (z === 'бар')    return 'bar';
  if (z === 'лифт')   return 'lift';
  if (z === 'печка')  return 'pechka';
  if (z === 'мангал') return 'mangal';
  if (z === 'посуда') return 'dishes';
  return '';
}

// Группа сотрудника: 'pro' | 'waiter' | 'runner'
const RUNNER_IDS_FALLBACK = new Set(['kirill_igoshin','ilya_proshkin','aytan_shavartaev','nastya_kuznetsova','alex_ivanov','varvara_rytikova','ilya_morozov','mikula_beltsov','marina_sadretdinova','artem_pavlov','ivan_ignatev','vlad_kromov']);

function empGroup(emp) {
  // Приоритет — поле sub (как в admin: ПРО/Офики/Ранеры)
  const sub = (emp.sub || '').toLowerCase().trim();
  if (sub === 'про') return 'pro';
  if (sub === 'офики' || sub === 'официанты') return 'waiter';
  if (sub === 'ранеры' || sub === 'раннеры') return 'runner';
  // Фоллбек на dept
  const d = (emp.dept || '').toLowerCase().trim();
  if (d === 'ранеры' || d === 'раннер' || d === 'runner') return 'runner';
  if (d === 'про' || d === 'pro') return 'pro';
  if (d === 'официант' || d === 'waiter' || d === 'официанты') return 'waiter';
  if (d) return 'waiter';
  if (RUNNER_IDS_FALLBACK.has(emp.id)) return 'runner';
  return 'waiter';
}

// Цвета зон для имён
const ZONE_COLORS_MAP = { bar:'#4caf7d', lift:'#8ab4f8', pechka:'#f5a83e', mangal:'#F54029', dishes:'#fff' };

function renderFullTable() {
  renderHallWeek(false);
}

export function renderHallWeek(manager) {
  const prefix = manager ? 'mgr-full-table-' : 'full-table-';
  const table = document.getElementById(prefix + 'a');
  const nav = document.getElementById(prefix + 'label-a');
  const title = document.getElementById(prefix + 'title');
  if (!table || !nav) return;
  table.replaceChildren();
  nav.replaceChildren();
  const meta = state._swapSchedMeta;
  if (!meta || !state._swapSchedCells) {
    title.textContent = 'Весь зал — загрузка…';
    return;
  }
  const {year, monthIdx, month, periodStart:start, periodEnd:end} = meta;
  title.textContent = 'Весь зал — ' + month + ' ' + year;
  const today = scheduleToday(year, monthIdx);
  const initial = Math.min(end, Math.max(start, today));
  let monday = initial - (new Date(year, monthIdx, initial).getDay() + 6) % 7;
  const groups = [['Менеджеры', state.MANAGERS || [], true]];
  for (const [key,label] of [['pro','ПРО'],['waiter','Официанты'],['runner','Раннеры']]) {
    const people = EMPLOYEES.filter(emp => empGroup(emp) === key);
    groups.push([label, people.sort((a,b)=>(a.order??999)-(b.order??999)), false]);
  }
  nav.innerHTML = '<button aria-label="Предыдущая неделя">‹</button><span aria-live="polite"></span><button aria-label="Следующая неделя">›</button>';
  const [prev,range,next] = nav.children;
  prev.onclick = () => { monday -= 7; draw(); };
  next.onclick = () => { monday += 7; draw(); };

  function draw() {
    prev.disabled = monday <= start;
    next.disabled = monday + 6 >= end;
    range.textContent = Math.max(start,monday) + ' — ' + Math.min(end,monday+6) + ' ' + MONTHS_RU_GEN[monthIdx];
    table.replaceChildren();
    const days = Array.from({length:7}, (_,i) => monday + i);
    const head = table.createTHead().insertRow();
    head.innerHTML = '<th>Сотрудник</th>';
    days.forEach((day,i) => {
      const th = document.createElement('th');
      th.className = 'ft-head-day';
      th.textContent = DOW[(i+1)%7];
      if (day < start || day > end) th.classList.add('outside');
      else {
        const date = document.createElement('b');
        date.textContent = day;
        th.append(date);
      }
      head.append(th);
    });
    for (const [label,people,isManager] of groups) {
      if (!people.length) continue;
      const body = table.createTBody();
      const heading = body.insertRow().insertCell();
      heading.colSpan = 8;
      heading.className = 'ft-group-header';
      heading.textContent = label;
      const source = isManager ? state._swapSchedManagerData : state._swapSchedCells;
      const me = manager ? state.currentManager : state.currentEmployee;
      for (const person of people) {
        const data = source?.[person.id];
        const role = isManager ? 'manager' : empGroup(person);
        const row = body.insertRow();
        row.className = 'ft-row' + (manager === isManager && person.id === me?.id ? ' ft-row-me' : '');
        row.insertCell().textContent = person.name;
        for (const d of days) {
          const cell = row.insertCell();
          if (d < start || d > end) continue;
          const shift = data?.days?.[d];
          if (!isWork(shift)) {
            cell.className = 'ft-off';
            cell.textContent = '·';
            continue;
          }
          const value = document.createElement('span');
          value.className = 'ft-shift' + (isManager ? ' manager-label' : '');
          value.textContent = isManager ? managerShift(shift) : shift;
          cell.append(value);
          const zone = compositionZone(role, data.zones?.[d]);
          if (zone) {
            const badge = document.createElement('small');
            badge.style.color = ZONE_COLORS_MAP[zoneKey(zone)] || '';
            badge.textContent = zone;
            cell.append(badge);
          }
        }
      }
    }
  }
  draw();
}
