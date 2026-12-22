import { WNDS } from './state.js';
import { state } from './shared.js';
import { toast } from './ui.js';
import { monthNum } from './wishes-form.js';
import { renderSchedGrid } from './schedule.js';
import { renderAdmin } from './settings-view.js';
export { renderWishes, renderStatus, renderExceptions, filterExceptions, saveException };

/* ──────────────────────────────────────
   WISHES
   ────────────────────────────────────── */
const search = document.getElementById('wish-search');
const role = document.getElementById('wish-role');
search.addEventListener('input', renderWishes);
role.addEventListener('change', renderWishes);

function normalize(value) {
  return String(value || '').toLowerCase().replaceAll('ё', 'е').trim();
}

function groupFor(employee, wish) {
  if (wish.dept === 'Менеджеры') return 'Менеджеры';
  const sub = normalize(employee?.sub || wish.sub || employee?.dept || wish.dept);
  if (sub === 'про') return 'ПРО';
  if (/^ранн?ер/.test(sub)) return 'Раннеры';
  if (/^офи/.test(sub)) return 'Официанты';
  return 'Без группы';
}

function renderWishes() {
  const body = document.getElementById('wishes-body');
  const words = normalize(search.value).split(/\s+/);
  const groups = new Map(Array.from(role.options).slice(1).map(o => [o.value, []]));
  let count = 0;
  for (const w of state.wishesArr) {
    const employee = state.employees.find(e => w.employeeId && e.id === w.employeeId)
      || (!w.employeeId && state.employees.find(e => e.name === w.name));
    const group = groupFor(employee, w);
    const name = normalize([employee?.name, w.name].join(' '));
    if ((role.value && role.value !== group) || !words.every(word => name.includes(word))) continue;
    groups.get(group).push({ w, employee });
    count++;
  }
  document.getElementById('wish-count').textContent = count + ' из ' + state.wishesArr.length;
  body.replaceChildren();
  if (!count) {
    const empty = document.createElement('div');
    empty.className = 'wish-empty';
    empty.textContent = state.wishesArr.length ? 'Ничего не найдено. Измените имя или группу.' : 'Пожелания ещё не поступали';
    body.append(empty);
    return;
  }
  const mn = monthNum(state.appCfg.month);
  const yr = state.appCfg.year;
  for (const [group, entries] of groups) {
    if (!entries.length) continue;
    const section = document.createElement('section');
    const heading = document.createElement('h3');
    heading.textContent = group + ' · ' + entries.length;
    section.append(heading);
    for (const { w, employee } of entries) section.append(wishCard(w, employee, yr, mn));
    body.append(section);
  }
}

function wishCard(w, employee, yr, mn) {
    const offT   = (w.offDays||[]).map(Number).map(d => {
      const dw = WNDS[new Date(yr,mn-1,d).getDay()];
      return `<span class="wd-tag wd-off">${d} ${dw}</span>`;
    }).join('');
    const strT   = (w.strictDays||[]).map(Number).map(d => {
      const dw = WNDS[new Date(yr,mn-1,d).getDay()];
      return `<span class="wd-tag wd-strict">${d} ${dw} !</span>`;
    }).join('');
    const shInfo = (w.shiftGroups||[]).filter(sg=>sg.pref!=='any')
      .map(sg=>`${sg.days.join(',')}→${sg.pref}`).join(' | ');
    // Per-day shifts from new system
    const dayShiftInfo = w.dayShifts
      ? Object.entries(w.dayShifts).map(([d,s])=>`${d}→${s}`).join(' ')
      : '';
    const time   = w.submittedAt
      ? new Date(w.submittedAt).toLocaleString('ru',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
      : '';
    const card = document.createElement('div');
    card.className = 'wish-card';
    function line(parent, className, value) {
      const node = document.createElement('div');
      node.className = className;
      node.textContent = value;
      parent.append(node);
      return node;
    }
    const header = line(card, 'wc-head', '');
    line(header, 'wc-name', employee?.name || w.name);
    line(header, 'wc-time', time);
    if (offT || strT) line(card, 'wc-days', '').innerHTML = offT + strT;
    if (dayShiftInfo || shInfo) line(card, 'wc-shifts', 'Смены: ' + (dayShiftInfo || shInfo));
    if (w.comment) line(card, 'wc-comment', w.comment);
    if (employee?.managerNote) line(card, 'wc-mgr-note', '📝 ' + employee.managerNote);
    return card;
}

/* ──────────────────────────────────────
   STATUS TAB
   ────────────────────────────────────── */
function renderStatus() {
  const body = document.getElementById('status-body');
  const submitted = new Set(state.wishesArr.map(w => w.employeeId));
  const missing = state.employees.filter(e => !submitted.has(e.id));
  const done = state.employees.filter(e => submitted.has(e.id));
  const missingHtml = missing.map(e =>
    `<div class="status-row missing">
      <span class="sr-name">${e.name}</span>
      <span class="sr-sub">${e.sub||e.dept}</span>
    </div>`
  ).join('');
  const doneHtml = done.map(e => {
    const w = state.wishesArr.find(w => w.employeeId === e.id);
    const t = w?.submittedAt ? new Date(w.submittedAt).toLocaleString('ru',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : '';
    return `<div class="status-row done">
      <span class="sr-name">${e.name}</span>
      <span class="sr-sub">${e.sub||e.dept}</span>
      <span class="sr-time">${t}</span>
    </div>`;
  }).join('');
  body.innerHTML = `
    <div class="status-header">
      <div class="sh-count">${missing.length}</div>
      <div class="sh-label">не заполнили пожелания</div>
    </div>
    <div class="status-section">
      <div class="ss-title">Ожидаем (${missing.length})</div>
      ${missingHtml || '<div class="ss-empty">Все заполнили 🎉</div>'}
    </div>
    <div class="status-section">
      <div class="ss-title">Готово (${done.length})</div>
      ${doneHtml || '<div class="ss-empty">Пока никто не заполнил</div>'}
    </div>
  `;
}

/* ──────────────────────────────────────
   EXCEPTIONS TAB
   ────────────────────────────────────── */
function renderExceptions() {
  const body = document.getElementById('exc-body');
  body.innerHTML = `
    <div class="exc-header">
      <div class="exc-title">Исключения по сотрудникам</div>
      <div class="exc-desc">Индивидуальные ограничения и заметки. Сохраняется в базу сразу.</div>
    </div>
    <div class="exc-search-wrap">
      <input class="exc-search" id="exc-search" placeholder="🔍 Поиск по имени..." oninput="filterExceptions()">
    </div>
    <div class="exc-list">
      ${state.employees.map(emp => `
        <div class="exc-row" id="exc-${emp.id}" data-name="${emp.name.toLowerCase()}">
          <div class="exc-name">${emp.name}</div>
          <div class="exc-sub-tag">${emp.sub||emp.dept}</div>
          <div class="exc-fields">
            <div class="exc-f">
              <label>Макс. вых. подряд</label>
              <input type="number" class="exc-consec" id="ec-${emp.id}" value="${emp.maxConsecutive??3}" min="1" max="31" style="width:70px">
            </div>
            <div class="exc-f exc-f-note">
              <label>Заметка / исключение</label>
              <input type="text" class="exc-note" id="en-${emp.id}" value="${(emp.managerNote||'').replace(/"/g,'&quot;')}" placeholder="Любое примечание...">
            </div>
            <button class="btn-xs prim" onclick="saveException('${emp.id}')">Сохранить</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function filterExceptions() {
  const q = (document.getElementById('exc-search')?.value || '').toLowerCase();
  document.querySelectorAll('.exc-row').forEach(row => {
    const name = row.dataset.name || '';
    row.style.display = name.includes(q) ? '' : 'none';
  });
}

async function saveException(id) {
  const emp = state.employees.find(e=>e.id===id);
  if (!emp) return;
  const maxConsecutive = Math.max(1, parseInt(document.getElementById('ec-'+id).value)||3);
  const managerNote = document.getElementById('en-'+id).value.trim();
  try {
    await state.db.collection('employees').doc(id).update({ maxConsecutive, managerNote });
    emp.maxConsecutive = maxConsecutive;
    emp.managerNote = managerNote;
    renderAdmin(); renderSchedGrid();
    toast(`${emp.name.split(' ')[0]} сохранено`);
  } catch(e) { toast('Ошибка'); }
}
