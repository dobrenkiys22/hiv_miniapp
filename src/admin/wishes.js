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
function renderWishes() {
  const body = document.getElementById('wishes-body');
  if (!state.wishesArr.length) {
    body.innerHTML = '<div class="wish-empty">Пожелания ещё не поступали</div>';
    return;
  }
  const mn = monthNum(state.appCfg.month);
  const yr = state.appCfg.year;
  body.innerHTML = state.wishesArr.map(w => {
    const offT   = (w.offDays||[]).map(d => {
      const dw = WNDS[new Date(yr,mn-1,d).getDay()];
      return `<span class="wd-tag wd-off">${d} ${dw}</span>`;
    }).join('');
    const strT   = (w.strictDays||[]).map(d => {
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
    // Manager note for this employee
    const empRec = state.employees.find(e=>e.name===w.name || e.id===w.employeeId);
    const mgrNote = empRec?.managerNote || '';
    return `<div class="wish-card">
      <div class="wc-head">
        <div>
          <div class="wc-name">${w.name}</div>
          <div class="wc-meta">${w.sub||w.dept}</div>
        </div>
        <div class="wc-time">${time}</div>
      </div>
      ${(offT||strT) ? `<div class="wc-days">${offT}${strT}</div>` : ''}
      ${dayShiftInfo ? `<div class="wc-shifts">Смены: ${dayShiftInfo}</div>` : shInfo ? `<div class="wc-shifts">Смены: ${shInfo}</div>` : ''}
      ${w.comment ? `<div class="wc-comment">"${w.comment}"</div>` : ''}
      ${mgrNote ? `<div class="wc-mgr-note">📝 ${mgrNote}</div>` : ''}
    </div>`;
  }).join('');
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
