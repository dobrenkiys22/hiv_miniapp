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
const ZONE_COLORS_MAP = { bar:'#4caf7d', lift:'#8ab4f8', pechka:'#f5a83e', mangal:'#F54029' };

// ── RENDER FULL TABLE (Firebase-данные, без горизонтального скролла) ──
function renderFullTable() {
  const titleEl = document.getElementById('full-table-title');
  if (!state._swapSchedCells || !state._swapSchedMeta) {
    const el = document.getElementById('full-table-a');
    if (el) el.innerHTML = '';
    const el2 = document.getElementById('full-table-b');
    if (el2) el2.innerHTML = '';
    if (titleEl) titleEl.textContent = 'Весь зал — загрузка…';
    return;
  }
  const { year, monthIdx, periodStart, periodEnd, month } = state._swapSchedMeta;
  if (titleEl) titleEl.textContent = `Весь зал — ${month} ${year}`;

  // Группируем и сортируем как в admin (по emp.order)
  const grouped = { pro: [], waiter: [], runner: [] };
  EMPLOYEES.forEach(emp => { const g = empGroup(emp); grouped[g].push(emp); });
  ['pro','waiter','runner'].forEach(g => grouped[g].sort((a,b)=>(a.order??999)-(b.order??999)));
  const allEmps = [...grouped.pro, ...grouped.waiter, ...grouped.runner];

  function buildHalf(elId, labelElId, fromDay, toDay) {
    const el = document.getElementById(elId);
    const lEl = document.getElementById(labelElId);
    if (!el) return;
    if (lEl) {
      lEl.textContent = `${fromDay}–${toDay}`;
      lEl.style.display = '';
    }
    el.style.display = '';
    const cols = toDay - fromDay + 1;
    let html = `<colgroup><col style="width:20%">${'<col>'.repeat(cols)}</colgroup>`;
    html += '<thead><tr>';
    html += `<th class="ft-head-name">Имя</th>`;
    for (let d = fromDay; d <= toDay; d++) {
      const dow = new Date(year, monthIdx, d).getDay();
      const isWknd = dow === 0 || dow === 6;
      html += `<th class="ft-head-day${isWknd?' wknd':''}">${d}</th>`;
    }
    html += '</tr></thead><tbody>';
    let lastGroup = null;
    allEmps.forEach(emp => {
      const g = empGroup(emp);
      if (g !== lastGroup) {
        const label = g === 'pro' ? 'ПРО' : g === 'waiter' ? 'Официанты' : 'Раннеры';
        html += `<tr><td class="ft-group-header" colspan="${cols + 1}">${label}</td></tr>`;
        lastGroup = g;
      }
      const isMe = emp.id === state.currentEmployee?.id;
      html += `<tr class="ft-row${isMe?' ft-row-me':''}">`;
      html += `<td class="ft-name-col">${emp.name}</td>`;
      for (let d = fromDay; d <= toDay; d++) {
        const empData = state._swapSchedCells[emp.id] || {};
        const shift = (empData.days || {})[d] || '';
        const zone  = (empData.zones || {})[d] || null;
        if (!shift || shift === 'off') {
          html += `<td class="ft-cell ft-off">·</td>`;
        } else {
          const zk = zone ? 'ft-z-' + zoneKey(zone) : '';
          const zColor = zone ? (ZONE_COLORS_MAP[zoneKey(zone)] || '') : '';
          html += `<td class="ft-cell ${zk}"><span class="ft-shift">${shift}</span>`;
          if (zone) html += `<span class="ft-zone" style="color:${zColor}">${zone}</span>`;
          html += `</td>`;
        }
      }
      html += '</tr>';
    });
    // Managers section
    if (state._swapSchedManagerData && state.MANAGERS.length) {
      html += `<tr><td class="ft-group-header" colspan="${cols + 1}" style="color:#F54029;">Менеджеры</td></tr>`;
      state.MANAGERS.forEach(mgr => {
        const mgrData = state._swapSchedManagerData[mgr.id] || {};
        const isMe = mgr.id === state.currentManager?.id;
        html += `<tr class="ft-row${isMe?' ft-row-me':''}">`;
        html += `<td class="ft-name-col" style="color:#F54029;font-weight:700;">${mgr.name}</td>`;
        for (let d = fromDay; d <= toDay; d++) {
          const shift = (mgrData.days || {})[d] || '';
          const zone  = (mgrData.zones || {})[d] || null;
          if (!shift || shift === 'В') {
            html += `<td class="ft-cell ft-off">·</td>`;
          } else {
            const zk = zone ? 'ft-z-' + zoneKey(zone) : '';
            const zColor = zone ? (ZONE_COLORS_MAP[zoneKey(zone)] || '') : '';
            html += `<td class="ft-cell ${zk}"><span class="ft-shift" style="color:#F54029;">${shift}</span>`;
            if (zone) html += `<span class="ft-zone" style="color:${zColor}">${zone}</span>`;
            html += `</td>`;
          }
        }
        html += '</tr>';
      });
    }
    html += '</tbody>';
    el.innerHTML = html;
  }

  const totalDays = periodEnd - periodStart + 1;
  if (totalDays > 15) {
    const mid = periodStart + Math.floor(totalDays / 2) - 1;
    buildHalf('full-table-a', 'full-table-label-a', periodStart, mid);
    buildHalf('full-table-b', 'full-table-label-b', mid + 1, periodEnd);
  } else {
    // Один период — скрываем вторую половину
    buildHalf('full-table-a', 'full-table-label-a', periodStart, periodEnd);
    const lbEl = document.getElementById('full-table-label-b');
    const tbEl = document.getElementById('full-table-b');
    if (lbEl) lbEl.style.display = 'none';
    if (tbEl) tbEl.style.display = 'none';
  }
}
