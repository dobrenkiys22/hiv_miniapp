import { db } from '../../services/firebase.js';
import { EMPLOYEES } from '../../services/employees.js';
import { state } from '../../core/state.js';
import { renderAchTab } from '../achievements/index.js';
import { MANAGER_CHAT_ID } from '../../services/telegram.js';
import { tgSendMessage } from '../../services/messages.js';
export { openSwapSheet, closeSwapSheetBD, setSwapMode, selectSwapEmp, sendSwapRequest, sendGiveRequest, startEmpDocListener, startSwapRequestsListener, respondSwap, acceptGive };

// for Состав смены day picker
let _swapDay = null;

let _swapMyShift = null;

let _swapMode = 'swap';

let _swapSelectedEmpId = null;

const MONTHS_SHORT_SW = ['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'];

function _isRaanner(dept) {
  return (dept || '').toLowerCase().includes('ран');
}

function openSwapSheet(day, shift) {
  if (!state.currentEmployee) return;
  _swapDay = day;
  _swapMyShift = shift;
  _swapMode = 'swap';
  _swapSelectedEmpId = null;
  renderSwapSheet();
  document.getElementById('swap-sheet-backdrop').classList.add('open');
}

function closeSwapSheet() {
  document.getElementById('swap-sheet-backdrop').classList.remove('open');
}

function closeSwapSheetBD(e) {
  if (e.target === document.getElementById('swap-sheet-backdrop')) closeSwapSheet();
}

function setSwapMode(mode) {
  _swapMode = mode;
  _swapSelectedEmpId = null;
  renderSwapSheet();
}

function renderSwapSheet() {
  if (!_swapDay || !state.currentEmployee) return;
  const meta = state._swapSchedMeta;
  const monthStr = meta ? MONTHS_SHORT_SW[meta.monthIdx] : '';
  const titleEl = document.getElementById('swap-sheet-title');
  if (titleEl) titleEl.textContent = `Смена ${_swapDay} ${monthStr}`;

  document.querySelectorAll('.swap-mode-tab').forEach(t => t.classList.remove('active'));
  const at = document.getElementById('swap-tab-' + _swapMode);
  if (at) at.classList.add('active');

  const contentEl = document.getElementById('swap-sheet-content');
  if (!contentEl) return;

  const myDept = state.currentEmployee.dept || '';
  const myIsRaanner = _isRaanner(myDept);
  const cells = state._swapSchedCells || {};
  const myShiftLabel = (_swapMyShift || '').split('/')[0];

  const footerEl = document.getElementById('swap-sheet-footer');

  if (db.isWork && !db.hasDutyManager(_swapDay)) {
    contentEl.innerHTML='<div class="swap-give-hint no-duty">На этот день ещё не назначен менеджер. Обмен и передача смены откроются после назначения.</div>';
    if (footerEl) footerEl.replaceChildren();
    return;
  }
  if (_swapMode === 'swap') {
    const workers = [];
    Object.entries(cells).forEach(([empId, empData]) => {
      if (empId === state.currentEmployee.id) return;
      const dayVal = (empData.days || {})[_swapDay];
      if (!dayVal || dayVal === 'off') return;
      const emp = EMPLOYEES.find(e => e.id === empId);
      if (!emp) return;
      const empIsRaanner = _isRaanner(emp.dept || '');
      if (myIsRaanner !== empIsRaanner) return;
      const displayName = emp.fullName || emp.name;
      workers.push({ empId, displayName, shift: dayVal.split('/')[0] });
    });

    if (!workers.length) {
      contentEl.innerHTML = `<div class="swap-empty">Нет коллег с такой же ролью,<br>работающих в этот день</div>`;
      if (footerEl) footerEl.innerHTML = '';
    } else {
      const listHtml = workers.map(w =>
        `<div class="swap-emp-item${_swapSelectedEmpId === w.empId ? ' selected' : ''}" onclick="selectSwapEmp('${w.empId}')">
          <div class="swap-emp-avatar">${w.displayName[0]}</div>
          <div style="flex:1">
            <div class="swap-emp-name">${w.displayName}</div>
            <div class="swap-emp-shift">Его смена: ${w.shift} &nbsp;↔&nbsp; Твоя: ${myShiftLabel}</div>
          </div>
          <div class="swap-emp-check">${_swapSelectedEmpId === w.empId ? '✓' : ''}</div>
        </div>`
      ).join('');
      contentEl.innerHTML = `<div class="swap-emp-list">${listHtml}</div>`;
      if (footerEl) footerEl.innerHTML = `<button class="swap-send-btn" id="swap-send-btn" onclick="sendSwapRequest()" ${_swapSelectedEmpId ? '' : 'disabled'}>Запросить обмен</button>`;
    }
  } else {
    // Mode: give shift
    let dayOffCount = 0;
    Object.entries(cells).forEach(([empId, empData]) => {
      if (empId === state.currentEmployee.id) return;
      const dayVal = (empData.days || {})[_swapDay];
      if (dayVal && dayVal !== 'off') return;
      const emp = EMPLOYEES.find(e => e.id === empId);
      if (!emp) return;
      const empIsRaanner = _isRaanner(emp.dept || '');
      if (myIsRaanner !== empIsRaanner) return;
      dayOffCount++;
    });

    contentEl.innerHTML = `
      <div class="swap-give-hint">
        Твоя смена <b>${myShiftLabel}</b> будет предложена коллегам, у которых выходной ${_swapDay} ${monthStr}.
        Первый отклик отправится на согласование. До подтверждения менеджером смена остаётся твоей.
      </div>
      <div class="swap-give-count">Коллег с выходным в этот день: <b style="color:#fff">${dayOffCount}</b></div>`;
    if (footerEl) footerEl.innerHTML = `<button class="swap-send-btn" onclick="sendGiveRequest()" ${dayOffCount > 0 ? '' : 'disabled'}>Отдать смену 🎁</button>`;
  }
}

function selectSwapEmp(empId) {
  _swapSelectedEmpId = (_swapSelectedEmpId === empId) ? null : empId;
  renderSwapSheet();
}

async function sendSwapRequest() {
  if (!_swapSelectedEmpId || !state.currentEmployee || !state._swapSchedId || !_swapDay) return;
  const btn = document.querySelector('#swap-sheet-footer .swap-send-btn') || document.getElementById('swap-send-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Отправляю…'; }
  try {
    const toEmp = EMPLOYEES.find(e => e.id === _swapSelectedEmpId);
    if (!toEmp) throw new Error('emp not found');
    const cells = state._swapSchedCells || {};
    const toShift = ((cells[_swapSelectedEmpId] || {}).days || {})[_swapDay] || '';
    const meta = state._swapSchedMeta;
    const monthStr = meta ? MONTHS_SHORT_SW[meta.monthIdx] : '';

    await db.collection('swapRequests').add({
      type: 'swap',
      day: _swapDay,
      schedId: state._swapSchedId,
      month: meta ? meta.month : '',
      fromEmployeeId: state.currentEmployee.id,
      fromEmployeeName: state.currentEmployee.name,
      fromShift: _swapMyShift || '',
      toEmployeeId: _swapSelectedEmpId,
      toEmployeeName: toEmp.name,
      toShift,
      status: 'pending',
      createdAt: new Date().toISOString()
    });

    // Уведомить получателя
    const toSnap = await db.collection('employees').doc(_swapSelectedEmpId).get();
    const toTgId = toSnap.exists ? toSnap.data().telegramId : null;
    if (toTgId) {
      await tgSendMessage(toTgId,
        `🔄 <b>${state.currentEmployee.name}</b> предлагает поменяться сменами ${_swapDay} ${monthStr}.\n\nЕго смена: <b>${(_swapMyShift||'').split('/')[0]}</b>\nТвоя смена: <b>${toShift.split('/')[0]}</b>\n\nОткрой приложение → График, чтобы ответить.`
      );
    }
    closeSwapSheet();
    showSwapToast('✅ Запрос отправлен!');
  } catch(e) {
    console.log('[HiV] sendSwapRequest error:', e.message);
    if (btn) { btn.disabled = false; btn.textContent = e.message==='no_manager'?'На этот день ещё не назначен менеджер':e.message==='conflict'?'Проверь график и текущие заявки':'⚠️ Ошибка — попробуй снова'; }
  }
}

async function sendGiveRequest() {
  if (!state.currentEmployee || !state._swapSchedId || !_swapDay) return;
  const btn = document.querySelector('#swap-sheet-footer .swap-send-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Отправляю…'; }
  try {
    const meta = state._swapSchedMeta;
    const monthStr = meta ? MONTHS_SHORT_SW[meta.monthIdx] : '';
    const myIsRaanner = _isRaanner(state.currentEmployee.dept || '');
    const cells = state._swapSchedCells || {};
    const myShiftLabel = (_swapMyShift || '').split('/')[0];

    await db.collection('swapRequests').add({
      type: 'give',
      day: _swapDay,
      schedId: state._swapSchedId,
      month: meta ? meta.month : '',
      fromEmployeeId: state.currentEmployee.id,
      fromEmployeeName: state.currentEmployee.name,
      fromShift: _swapMyShift || '',
      toEmployeeId: null,
      toEmployeeName: null,
      toShift: null,
      status: 'pending',
      createdAt: new Date().toISOString()
    });

    // Уведомить коллег с выходным
    const notifyPromises = [];
    Object.entries(cells).forEach(([empId, empData]) => {
      if (empId === state.currentEmployee.id) return;
      const dayVal = (empData.days || {})[_swapDay];
      if (dayVal && dayVal !== 'off') return;
      const emp = EMPLOYEES.find(e => e.id === empId);
      if (!emp) return;
      const empIsRaanner = _isRaanner(emp.dept || '');
      if (myIsRaanner !== empIsRaanner) return;
      notifyPromises.push(
        db.collection('employees').doc(empId).get()
          .then(snap => {
            const tgId = snap.exists ? snap.data().telegramId : null;
            if (tgId) return tgSendMessage(tgId,
              `🎁 <b>${state.currentEmployee.name}</b> отдаёт смену ${_swapDay} ${monthStr} (<b>${myShiftLabel}</b>).\n\nУ тебя выходной — открой приложение → График, чтобы забрать.`
            );
          }).catch(() => {})
      );
    });
    await Promise.all(notifyPromises);

    closeSwapSheet();
    showSwapToast('✅ Запрос отправлен коллегам!');
  } catch(e) {
    console.log('[HiV] sendGiveRequest error:', e.message);
    if (btn) { btn.disabled = false; btn.textContent = e.message==='no_manager'?'На этот день ещё не назначен менеджер':e.message==='conflict'?'Проверь график и текущие заявки':'⚠️ Ошибка — попробуй снова'; }
  }
}

function startEmpDocListener(empId) {
  if (state._empDocUnsubscribe) { state._empDocUnsubscribe(); state._empDocUnsubscribe = null; }
  if (!db) return;
  state._empDocUnsubscribe = db.collection('employees').doc(empId).onSnapshot(snap => {
    if (!snap.exists || !state.currentEmployee) return;
    const d = snap.data();
    // Обновляем задачи и ачивки у текущего сотрудника в реальном времени
    const tasksChanged = JSON.stringify(d.tasks) !== JSON.stringify(state.currentEmployee.tasks);
    const achsChanged  = JSON.stringify(d.achievements) !== JSON.stringify(state.currentEmployee.achievements);
    if (tasksChanged || achsChanged) {
      state.currentEmployee.tasks        = d.tasks        || [];
      state.currentEmployee.achievements = d.achievements || [];
      renderAchTab(state.currentEmployee);
    }
  }, err => console.warn('emp doc listener:', err));
}

function startSwapRequestsListener() {
  if (state._swapUnsubscribe) { state._swapUnsubscribe(); state._swapUnsubscribe = null; }
  if (!state.currentEmployee || !db) return;
  const myId = state.currentEmployee.id;

  state._swapUnsubscribe = db.collection('swapRequests')
    .where('status', '==', 'pending')
    .orderBy('createdAt', 'desc')
    .onSnapshot(snap => {
      const myDept = state.currentEmployee.dept || '';
      const myIsRaanner = _isRaanner(myDept);
      const cells = state._swapSchedCells || {};

      const requests = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(r => {
          if (r.fromEmployeeId === myId) return false; // свои — не показываем здесь
          if (r.type === 'swap') {
            return r.toEmployeeId === myId;
          }
          if (r.type === 'give') {
            // Показываем только если у меня выходной в этот день
            const myDayVal = ((cells[myId] || {}).days || {})[r.day];
            if (myDayVal && myDayVal !== 'off') return false;
            // Видимость по роли
            const fromEmp = EMPLOYEES.find(e => e.id === r.fromEmployeeId);
            const fromIsRaanner = _isRaanner((fromEmp?.dept) || '');
            if (myIsRaanner !== fromIsRaanner) return false;
            return true;
          }
          return false;
        });

      renderSwapRequests(requests);
    }, err => console.log('[HiV] swapRequests listener error:', err.message));
}

function renderSwapRequests(requests) {
  const section = document.getElementById('swap-requests-section');
  if (!section) return;
  if (!requests.length) { section.innerHTML = ''; return; }
  const meta = state._swapSchedMeta;
  const monthStr = meta ? MONTHS_SHORT_SW[meta.monthIdx] : '';

  section.innerHTML = `<div class="swap-requests-wrap">
    <div class="swap-req-label">Запросы обмена</div>
    ${requests.map(r => {
      if (r.type === 'swap') {
        return `<div class="swap-req-card">
          <div class="swap-req-title">🔄 Обмен ${r.day} ${monthStr}</div>
          <div class="swap-req-sub"><b>${r.fromEmployeeName}</b> хочет поменяться: его <b>${(r.fromShift||'').split('/')[0]}</b> ↔ твоя <b>${(r.toShift||'').split('/')[0]}</b></div>
          <div class="swap-req-actions">
            <button class="swap-req-btn accept" onclick="respondSwap('${r.id}','accepted')">✓ Согласиться</button>
            <button class="swap-req-btn decline" onclick="respondSwap('${r.id}','declined')">✗ Отклонить</button>
          </div>
        </div>`;
      } else {
        return `<div class="swap-req-card">
          <div class="swap-req-title">🎁 Свободная смена ${r.day} ${monthStr}</div>
          <div class="swap-req-sub"><b>${r.fromEmployeeName}</b> отдаёт смену <b>${(r.fromShift||'').split('/')[0]}</b> — у тебя выходной, можешь взять</div>
          <div class="swap-req-actions">
            <button class="swap-req-btn accept" onclick="acceptGive('${r.id}','${r.fromEmployeeId}','${(r.fromShift||'').replace(/'/g,"\\'")}')">Взять смену</button>
            <button class="swap-req-btn decline" onclick="respondSwap('${r.id}','declined')">Не надо</button>
          </div>
        </div>`;
      }
    }).join('')}
  </div>`;
}

async function respondSwap(reqId, action) {
  if (db.isPilot) return db.reply(reqId, action);
  try {
    const reqRef = db.collection('swapRequests').doc(reqId);
    const reqSnap = await reqRef.get();
    if (!reqSnap.exists) return;
    const req = reqSnap.data();

    await reqRef.update({ status: action, respondedAt: new Date().toISOString() });

    const meta = state._swapSchedMeta;
    const monthStr = meta ? MONTHS_SHORT_SW[meta.monthIdx] : '';

    if (action === 'accepted' && req.type === 'swap') {
      // Меняем смены в расписании
      const cells = state._swapSchedCells || {};
      const fromDays = Object.assign({}, (cells[req.fromEmployeeId] || {}).days || {});
      const toDays = Object.assign({}, (cells[req.toEmployeeId] || {}).days || {});
      const tmpFrom = fromDays[req.day];
      const tmpTo = toDays[req.day];
      fromDays[req.day] = tmpTo;
      toDays[req.day] = tmpFrom;
      const schedRef = db.collection('schedules').doc(req.schedId);
      await schedRef.update({
        [`cells.${req.fromEmployeeId}.days`]: fromDays,
        [`cells.${req.toEmployeeId}.days`]: toDays
      });
      // Уведомить инициатора
      const fromSnap = await db.collection('employees').doc(req.fromEmployeeId).get();
      const fromTg = fromSnap.exists ? fromSnap.data().telegramId : null;
      if (fromTg) await tgSendMessage(fromTg,
        `✅ <b>${req.toEmployeeName}</b> принял обмен ${req.day} ${monthStr}!\n\nТвоя новая смена: <b>${(tmpTo||'off').split('/')[0]}</b>`
      );
      // Уведомить менеджера
      await tgSendMessage(MANAGER_CHAT_ID,
        `🔄 Обмен сменами ${req.day} ${monthStr}: <b>${req.fromEmployeeName}</b> ↔ <b>${req.toEmployeeName}</b>`
      );
      showSwapToast('✅ Смены обменяны!');
    } else if (action === 'declined') {
      const fromSnap = await db.collection('employees').doc(req.fromEmployeeId).get();
      const fromTg = fromSnap.exists ? fromSnap.data().telegramId : null;
      if (fromTg) await tgSendMessage(fromTg,
        `❌ <b>${state.currentEmployee.name}</b> отклонил запрос обмена ${req.day} ${monthStr}.`
      );
      showSwapToast('Отклонено');
    }
  } catch(e) {
    console.log('[HiV] respondSwap error:', e.message);
  }
}

async function acceptGive(reqId, fromEmployeeId, fromShift) {
  if (db.isPilot) return db.reply(reqId, 'accepted');
  try {
    const reqRef = db.collection('swapRequests').doc(reqId);
    // Транзакция: только первый принявший получает смену
    await db.runTransaction(async (tx) => {
      const doc = await tx.get(reqRef);
      if (!doc.exists || doc.data().status !== 'pending') throw new Error('already_taken');
      tx.update(reqRef, {
        status: 'accepted',
        toEmployeeId: state.currentEmployee.id,
        toEmployeeName: state.currentEmployee.name,
        respondedAt: new Date().toISOString()
      });
    });

    // Обновляем расписание: from → выходной, I → fromShift
    const reqData = (await reqRef.get()).data();
    const cells = state._swapSchedCells || {};
    const fromDays = Object.assign({}, (cells[fromEmployeeId] || {}).days || {});
    const myDays = Object.assign({}, (cells[state.currentEmployee.id] || {}).days || {});
    fromDays[reqData.day] = 'off';
    myDays[reqData.day] = fromShift;
    const schedRef = db.collection('schedules').doc(reqData.schedId);
    await schedRef.update({
      [`cells.${fromEmployeeId}.days`]: fromDays,
      [`cells.${state.currentEmployee.id}.days`]: myDays
    });

    const meta = state._swapSchedMeta;
    const monthStr = meta ? MONTHS_SHORT_SW[meta.monthIdx] : '';
    // Уведомить инициатора
    const fromSnap = await db.collection('employees').doc(fromEmployeeId).get();
    const fromTg = fromSnap.exists ? fromSnap.data().telegramId : null;
    if (fromTg) await tgSendMessage(fromTg,
      `✅ <b>${state.currentEmployee.name}</b> забрал твою смену ${reqData.day} ${monthStr}! У тебя теперь выходной 🎉`
    );
    // Уведомить менеджера
    await tgSendMessage(MANAGER_CHAT_ID,
      `🎁 Смена ${reqData.day} ${monthStr}: <b>${reqData.fromEmployeeName}</b> отдал смену <b>${(fromShift||'').split('/')[0]}</b> → <b>${state.currentEmployee.name}</b>`
    );
    showSwapToast('✅ Смена принята!');
  } catch(e) {
    if (e.message === 'already_taken') {
      showSwapToast('😢 Смену уже забрали');
    } else {
      console.log('[HiV] acceptGive error:', e.message);
    }
  }
}

function showSwapToast(msg) {
  const t = document.getElementById('swap-toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3000);
}
