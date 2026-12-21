import { db } from '../../services/firebase.js';
import { MONTHS_RU } from '../../utils/months.js';
import { state } from '../../core/state.js';
export { loadWishesTab, applyWishShift, wSetShift, submitWishes };

// ═══════════════════════════════════════════
// 📝 ПОЖЕЛАНИЯ ПО ГРАФИКУ
// ═══════════════════════════════════════════

const WNDS_W = ['вс','пн','вт','ср','чт','пт','сб'];

const SHIFT_OPTS_W = ['', 'У', 'Д12', 'В', 'У-Д12', 'Д12-В', 'Любая'];

let wishesPeriod = null;

// { month, year, periodStart, periodEnd, periodKey, monthIdx, wishDeadline }
const wSt = { off: new Set(), strict: new Set(), shifts: new Map(), dayComments: new Map() };

function wIsDeadlinePassed() {
  if (!wishesPeriod || !wishesPeriod.wishDeadline) return false;
  return Date.now() > new Date(wishesPeriod.wishDeadline).getTime();
}

function wCountConsec(d) {
  const all = new Set([...wSt.off, ...wSt.strict, d]);
  let run = 1;
  let l = d-1; while (all.has(l)) { run++; l--; }
  let r = d+1; while (all.has(r)) { run++; r++; }
  return run;
}

async function loadWishesTab() {
  if (!state.currentEmployee) return;
  const loadingEl = document.getElementById('wishes-loading');
  const contentEl = document.getElementById('wishes-content');
  loadingEl.style.display = 'block';
  loadingEl.textContent = 'Загрузка…';
  contentEl.style.display = 'none';

  try {
    const cfgSnap = await db.collection('config').doc('main').get();
    if (!cfgSnap.exists) { loadingEl.textContent = 'Период не настроен.'; return; }
    const cfg = db.wishConfig || cfgSnap.data();
    const { month, year, periodStart, periodEnd, wishDeadline } = cfg;
    const monthIdx = MONTHS_RU[month.toLowerCase()] ?? 8;
    const periodKey = `${year}_${month}_${periodStart}-${periodEnd}`;
    wishesPeriod = { month, year: parseInt(year), periodStart: parseInt(periodStart), periodEnd: parseInt(periodEnd), periodKey, monthIdx, wishDeadline: wishDeadline || '' };

    // Сбрасываем состояние
    wSt.off.clear(); wSt.strict.clear(); wSt.shifts.clear(); wSt.dayComments.clear();

    // Загружаем существующее пожелание
    const docId = `${periodKey}_${state.currentEmployee.id}`;
    const wishSnap = await db.collection('wishes').doc(docId).get();
    let alreadySubmitted = false;
    if (wishSnap.exists) {
      const wd = wishSnap.data();
      (wd.offDays||[]).forEach(d => wSt.off.add(d));
      (wd.strictDays||[]).forEach(d => wSt.strict.add(d));
      const ds = wd.dayShifts || {};
      Object.entries(ds).forEach(([k,v]) => wSt.shifts.set(parseInt(k), v));
      const dc = wd.dayComments || {};
      Object.entries(dc).forEach(([k,v]) => wSt.dayComments.set(parseInt(k), v));
      const commentEl = document.getElementById('wish-comment');
      if (commentEl) commentEl.value = wd.comment || '';
      alreadySubmitted = true;
    } else {
      const commentEl = document.getElementById('wish-comment');
      if (commentEl) commentEl.value = '';
    }

    // Обновляем заголовок
    document.getElementById('wishes-period-title').textContent = `${month} ${year}, ${periodStart}–${periodEnd}`;

    // Бейдж статуса
    const badge = document.getElementById('wishes-status-badge');
    const alreadyNote = document.getElementById('wishes-already-note');
    const submitBtn = document.getElementById('wishes-submit-btn');
    if (alreadySubmitted) {
      badge.textContent = 'Подано ✓';
      badge.style.background = 'rgba(80,200,80,0.13)';
      badge.style.color = '#6be06b';
      alreadyNote.style.display = 'block';
      submitBtn.textContent = 'Обновить пожелания';
    } else {
      badge.textContent = 'Не подано';
      badge.style.background = 'rgba(255,255,255,0.07)';
      badge.style.color = 'rgba(255,255,255,0.35)';
      alreadyNote.style.display = 'none';
      submitBtn.textContent = 'Отправить пожелания';
    }
    submitBtn.disabled = false;
    submitBtn.style.background = '';
    submitBtn.style.color = '';

    // Дедлайн
    const closedEl = document.getElementById('wishes-closed');
    const formEl = document.getElementById('wishes-form');
    if (wIsDeadlinePassed()) {
      closedEl.style.display = 'block';
      formEl.style.display = 'none';
    } else {
      closedEl.style.display = 'none';
      formEl.style.display = 'block';
    }

    // Рендерим календарь и список смен
    buildWishGrid();
    renderWishShiftList();
    renderStrictComments();

    loadingEl.style.display = 'none';
    contentEl.style.display = 'block';
  } catch(e) {
    console.log('[HiV] Wishes load error:', e.message);
    loadingEl.textContent = '⚠️ Ошибка загрузки. Попробуй позже.';
  }
}

function buildWishGrid() {
  if (!wishesPeriod) return;
  const { periodStart, periodEnd, year, monthIdx } = wishesPeriod;
  const grid = document.getElementById('wishes-off-grid');
  if (!grid) return;
  grid.innerHTML = '';
  const vacSet = new Set(state.currentEmployee?.vacationDays || []);
  for (let d = periodStart; d <= periodEnd; d++) {
    const dow = new Date(year, monthIdx, d).getDay();
    const dw = WNDS_W[dow];
    const cell = document.createElement('button');
    if (vacSet.has(d)) {
      cell.className = 'wish-day-cell wdc-vac';
      cell.disabled = true;
      cell.innerHTML = `${d}<span class="wdc-dow">${dw}</span><span class="wdc-lbl">отп</span>`;
    } else {
      renderWishCell(cell, d, dw);
      cell.onclick = () => toggleWishOff(d, cell, dw);
    }
    grid.appendChild(cell);
  }
}

function renderWishCell(cell, d, dw) {
  const isHard = wSt.strict.has(d);
  const isSoft = wSt.off.has(d);
  cell.className = 'wish-day-cell';
  if (isHard) cell.classList.add('wdc-hard');
  else if (isSoft) cell.classList.add('wdc-soft');
  const lbl = isHard ? '🔒' : isSoft ? 'жел.' : '–';
  cell.innerHTML = `${d}<span class="wdc-dow">${dw}</span><span class="wdc-lbl">${lbl}</span>`;
}

function toggleWishOff(d, cell, dw) {
  const maxC = state.currentEmployee.maxConsecutive ?? 3;
  const isHard = wSt.strict.has(d);
  const isSoft = wSt.off.has(d);
  if (!isSoft && !isHard) {
    if (wCountConsec(d) > maxC) { alert(`Максимум ${maxC} выходных подряд`); return; }
    wSt.off.add(d);
  } else if (isSoft) {
    wSt.off.delete(d);
    if (wCountConsec(d) > maxC) { alert(`Максимум ${maxC} выходных подряд`); wSt.off.add(d); return; }
    wSt.strict.add(d);
  } else {
    wSt.strict.delete(d);
    wSt.dayComments.delete(d); // убираем комментарий когда убираем строгий выходной
  }
  renderWishCell(cell, d, dw);
  renderStrictComments();
  renderWishShiftList(); // статус выходных влияет на список смен
}

// ── Комментарии к строгим дням ──
function renderStrictComments() {
  const wrap = document.getElementById('wishes-strict-cmt-wrap');
  const list = document.getElementById('wishes-strict-cmt-list');
  if (!wrap || !list || !wishesPeriod) return;
  const strict = [...wSt.strict].sort((a,b)=>a-b);
  if (!strict.length) { wrap.style.display = 'none'; return; }
  wrap.style.display = 'block';
  const { year, monthIdx } = wishesPeriod;
  list.innerHTML = strict.map(d => {
    const dw = WNDS_W[new Date(year, monthIdx, d).getDay()];
    const cur = wSt.dayComments.get(d) || '';
    return `<div class="wish-strict-comment-row">
      <span class="wish-strict-comment-lbl">${d} ${dw}</span>
      <input class="wish-strict-comment-inp" type="text" maxlength="80"
        placeholder="почему важен выходной…"
        value="${cur.replace(/"/g,'&quot;')}"
        data-day="${d}">
    </div>`;
  }).join('');
  for (const field of list.querySelectorAll('[data-day]')) {
    field.oninput = () => wSt.dayComments.set(Number(field.dataset.day),field.value);
  }
}

// ── Список смен по дням ──
function applyWishShift(val) {
  if (!wishesPeriod) return;
  const { periodStart, periodEnd } = wishesPeriod;
  const vacSet = new Set(state.currentEmployee?.vacationDays || []);
  if (val === 'clear') {
    wSt.shifts.clear();
  } else {
    for (let d = periodStart; d <= periodEnd; d++) {
      if (!vacSet.has(d) && !wSt.off.has(d) && !wSt.strict.has(d)) wSt.shifts.set(d, val);
    }
  }
  renderWishShiftList();
}

function renderWishShiftList() {
  if (!wishesPeriod) return;
  const { periodStart, periodEnd, year, monthIdx } = wishesPeriod;
  const list = document.getElementById('wish-shift-list');
  if (!list) return;
  const vacSet = new Set(state.currentEmployee?.vacationDays || []);
  let html = '';
  for (let d = periodStart; d <= periodEnd; d++) {
    const dow = new Date(year, monthIdx, d).getDay();
    const dw = WNDS_W[dow];
    const isOff = wSt.off.has(d) || wSt.strict.has(d);
    const isVac = vacSet.has(d);
    if (isVac) continue; // отпуск — пропускаем
    const cur = wSt.shifts.get(d) || '';
    const offLbl = wSt.strict.has(d) ? '🔒 обязат. вых.' : 'жел. выходной';
    if (isOff) {
      html += `<div class="wish-shift-row wsr-off">
        <span class="wish-shift-date">${d}</span>
        <span class="wish-shift-dow">${dw}</span>
        <span style="font-size:0.7rem;color:rgba(255,150,150,0.5)">${offLbl}</span>
      </div>`;
    } else {
      const pills = SHIFT_OPTS_W.filter(o => o !== '').map(o =>
        `<button class="wish-shift-pill${cur===o?' wsp-active':''}" onclick="wSetShift(${d},'${o}',this)">${o}</button>`
      ).join('');
      html += `<div class="wish-shift-row">
        <span class="wish-shift-date">${d}</span>
        <span class="wish-shift-dow">${dw}</span>
        <div class="wish-shift-pills">${pills}</div>
      </div>`;
    }
  }
  list.innerHTML = html || '<div style="font-size:0.75rem;color:rgba(255,255,255,0.25);padding:0.5rem">Нет доступных дней</div>';
}

function wSetShift(d, val, btn) {
  const pills = btn.closest('.wish-shift-pills');
  if (!pills) return;
  const already = wSt.shifts.get(d) === val;
  if (already) {
    wSt.shifts.delete(d);
    pills.querySelectorAll('.wish-shift-pill').forEach(p => p.classList.remove('wsp-active'));
  } else {
    wSt.shifts.set(d, val);
    pills.querySelectorAll('.wish-shift-pill').forEach(p => p.classList.remove('wsp-active'));
    btn.classList.add('wsp-active');
  }
}

async function submitWishes() {
  if (!state.currentEmployee || !wishesPeriod) return;
  if (wIsDeadlinePassed()) { alert('Приём пожеланий закрыт'); return; }

  const btn = document.getElementById('wishes-submit-btn');
  btn.disabled = true;
  btn.textContent = 'Отправляю…';

  try {
    const { periodKey } = wishesPeriod;
    const docId = `${periodKey}_${state.currentEmployee.id}`;
    const comment = (document.getElementById('wish-comment')?.value || '').trim();
    const dayShifts = Object.fromEntries(wSt.shifts);
    const dayComments = Object.fromEntries(wSt.dayComments);

    await db.collection('wishes').doc(docId).set({
      employeeId  : state.currentEmployee.id,
      name        : state.currentEmployee.fullName || state.currentEmployee.name,
      dept        : state.currentEmployee.dept || '',
      sub         : state.currentEmployee.sub  || state.currentEmployee.dept || '',
      period      : periodKey,
      offDays     : [...wSt.off].sort((a,b)=>a-b),
      strictDays  : [...wSt.strict].sort((a,b)=>a-b),
      dayShifts,
      dayComments,
      shiftGroups : [],
      comment,
      submittedAt : new Date().toISOString()
    });

    const badge = document.getElementById('wishes-status-badge');
    badge.textContent = 'Подано ✓';
    badge.style.background = 'rgba(80,200,80,0.13)';
    badge.style.color = '#6be06b';
    document.getElementById('wishes-already-note').style.display = 'block';

    btn.textContent = '✓ Отправлено!';
    btn.style.background = 'rgba(80,200,80,0.22)';
    btn.style.color = '#6be06b';
    setTimeout(() => {
      btn.disabled = false;
      btn.textContent = 'Обновить пожелания';
      btn.style.background = '';
      btn.style.color = '';
    }, 2500);

  } catch(e) {
    console.log('[HiV] Wishes submit error:', e.message);
    btn.textContent = '⚠️ Ошибка — попробуй снова';
    btn.style.background = 'rgba(220,60,60,0.22)';
    btn.style.color = '#ff7070';
    setTimeout(() => {
      btn.disabled = false;
      btn.textContent = 'Отправить пожелания';
      btn.style.background = '';
      btn.style.color = '';
    }, 3000);
  }
}
