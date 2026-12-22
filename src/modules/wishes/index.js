import { managerMonth } from '../../utils/manager-month.mjs';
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

const wishAuthor = () => state.currentManager || state.currentEmployee;

function deadline(value) {
  if (!value) return 0;
  // The admin form stores Moscow local time. The server sends an ISO instant.
  return Date.parse(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value) ? value + '+03:00' : value);
}

export async function setupWishes(manager, requested) {
  const button = document.querySelector(manager ? '#mgr-wishes-btn' : '[data-aji-tab="wishes"]');
  const bar = button.closest('.tab-bar');
  document.getElementById('employee-wish-options').hidden = manager;
  if (manager) bar.before(document.getElementById('tab-wishes'));
  let timer, previous;
  const refresh = async () => {
    let cfg = db.wishConfig;
    if (!cfg && !db.isWork) {
      try { cfg = (await db.collection('config').doc('main').get()).data(); }
      catch { return; }
    }
    const remaining = deadline(cfg?.wishDeadline) - Date.now();
    const open = remaining > 0;
    button.style.display = open ? '' : 'none';
    clearTimeout(timer);
    if (open) timer = setTimeout(refresh, Math.min(remaining, 2147483647));
    const key = cfg?.key || [cfg?.year,cfg?.month,cfg?.periodStart,cfg?.periodEnd].join('_');
    if (!open || previous !== key) document.getElementById('wishes-confirm').close();
    if (button.classList.contains('active')) {
      if (!open) bar.querySelector('button').click();
      else if (previous !== key) loadWishesTab();
      else if (wishesPeriod?.periodKey === key) wishesPeriod.wishDeadline = cfg.wishDeadline;
    }
    previous = key;
  };
  document.addEventListener('hiv-calendar', refresh);
  document.addEventListener('visibilitychange', refresh);
  await refresh();
  if (requested && button.style.display !== 'none') button.click();
}

function wIsDeadlinePassed() {
  return !(deadline(wishesPeriod?.wishDeadline) > Date.now());
}

function wCountConsec(d) {
  const all = new Set([...wSt.off, ...wSt.strict, d]);
  let run = 1;
  let l = d-1; while (all.has(l)) { run++; l--; }
  let r = d+1; while (all.has(r)) { run++; r++; }
  return run;
}

async function loadWishesTab() {
  if (!wishAuthor()) return;
  const loadingEl = document.getElementById('wishes-loading');
  const contentEl = document.getElementById('wishes-content');
  loadingEl.style.display = 'block';
  loadingEl.textContent = 'Загрузка…';
  contentEl.style.display = 'none';

  try {
    const cfgSnap = await db.collection('config').doc('main').get();
    if (!cfgSnap.exists) { loadingEl.textContent = 'Период не настроен.'; return; }
    const raw = cfgSnap.data();
    const cfg = db.wishConfig || (state.currentManager ? {...managerMonth(raw),wishDeadline:raw.wishDeadline} : raw);
    const { month, year, periodStart, periodEnd, wishDeadline } = cfg;
    const monthIdx = MONTHS_RU[month.toLowerCase()] ?? 8;
    const periodKey = cfg.key || `${year}_${month}_${periodStart}-${periodEnd}`;
    wishesPeriod = { month, year: parseInt(year), periodStart: parseInt(periodStart), periodEnd: parseInt(periodEnd), periodKey, monthIdx, wishDeadline: wishDeadline || '' };

    // Сбрасываем состояние
    wSt.off.clear(); wSt.strict.clear(); wSt.shifts.clear(); wSt.dayComments.clear();

    // Загружаем существующее пожелание
    const docId = `${periodKey}_${wishAuthor().id}`;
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

    const edit = document.getElementById('wishes-edit');
    edit.onclick = () => showWishState(false);
    showWishState(alreadySubmitted);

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
  const vacSet = new Set(wishAuthor()?.vacationDays || []);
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
  const maxC = wishAuthor().maxConsecutive ?? 3;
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
  if (state.currentManager) return;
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
  const vacSet = new Set(wishAuthor()?.vacationDays || []);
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
  if (state.currentManager) return;
  if (!wishesPeriod) return;
  const { periodStart, periodEnd, year, monthIdx } = wishesPeriod;
  const list = document.getElementById('wish-shift-list');
  if (!list) return;
  const vacSet = new Set(wishAuthor()?.vacationDays || []);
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

function showWishState(saved) {
  const closed = wIsDeadlinePassed();
  const content = document.getElementById('wishes-content');
  content.classList.toggle('wish-saved', saved && !closed);
  document.getElementById('wishes-closed').style.display = closed ? 'block' : 'none';
  document.getElementById('wishes-form').style.display = closed || saved ? 'none' : 'block';
  document.getElementById('wishes-already-note').hidden = closed || !saved;
  const btn = document.getElementById('wishes-submit-btn');
  btn.disabled = false;
  btn.textContent = 'Отправить пожелания';
  document.getElementById('tab-wishes').scrollTop = 0;
}

function submitWishes() {
  const dialog = document.getElementById('wishes-confirm');
  if (dialog.open || wIsDeadlinePassed()) return;
  document.getElementById('wish-confirm-period').textContent = document.getElementById('wishes-period-title').textContent;
  dialog.returnValue = '';
  dialog.onclose = () => {
    if (dialog.returnValue === 'send') saveWishes();
  };
  dialog.showModal();
}

async function saveWishes() {
  if (!wishAuthor() || !wishesPeriod) return;
  if (wIsDeadlinePassed()) { alert('Приём пожеланий закрыт'); return; }

  const btn = document.getElementById('wishes-submit-btn');
  btn.disabled = true;
  btn.textContent = 'Отправляю…';

  try {
    const { periodKey } = wishesPeriod;
    const docId = `${periodKey}_${wishAuthor().id}`;
    const comment = (document.getElementById('wish-comment')?.value || '').trim();
    const dayShifts = state.currentManager ? {} : Object.fromEntries(wSt.shifts);
    const dayComments = state.currentManager ? {} : Object.fromEntries(wSt.dayComments);

    await db.collection('wishes').doc(docId).set({
      employeeId  : wishAuthor().id,
      name        : wishAuthor().fullName || wishAuthor().name,
      dept        : wishAuthor().dept || '',
      sub         : wishAuthor().sub  || wishAuthor().dept || '',
      period      : periodKey,
      offDays     : [...wSt.off].sort((a,b)=>a-b),
      strictDays  : [...wSt.strict].sort((a,b)=>a-b),
      dayShifts,
      dayComments,
      shiftGroups : [],
      comment,
      submittedAt : new Date().toISOString()
    });

    if (wishesPeriod.periodKey === periodKey) showWishState(true);
  } catch {
    btn.disabled = false;
    btn.textContent = 'Не удалось отправить. Повторить';
  }
}
