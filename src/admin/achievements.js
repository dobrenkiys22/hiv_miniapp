import { state } from './shared.js';
import { toast } from './ui.js';
export { openAchPanel, closeAchPanel, addTask, removeTask, confirmTask, rejectTask, addAch, removeAch };

// ── АЧ ИВКИ / ЗАДАНИЯ ──
let _achEmpId = null;

async function openAchPanel(id) {
  _achEmpId = id;
  const emp = state.employees.find(e => e.id === id);
  if (!emp) return;
  document.getElementById('ach-panel-title').textContent = '🏅 ' + emp.name;
  document.getElementById('ach-backdrop').style.display = '';
  // Всегда тянем свежие данные из Firestore, чтобы видеть актуальный статус задач
  try {
    const snap = await state.db.collection('employees').doc(id).get();
    if (snap.exists) {
      const d = snap.data();
      emp.tasks        = d.tasks        || [];
      emp.achievements = d.achievements || [];
    }
  } catch(e) { /* fallback to cached */ }
  renderAchPanelLists(emp);
}

function closeAchPanel(e) {
  if (e && e.target !== document.getElementById('ach-backdrop')) return;
  document.getElementById('ach-backdrop').style.display = 'none';
  _achEmpId = null;
}

function renderAchPanelLists(emp) {
  const tasks = emp.tasks || [];
  const achs  = emp.achievements || [];

  // Задания
  const tasksEl = document.getElementById('ach-tasks-list');
  if (!tasks.length) {
    tasksEl.innerHTML = '<div style="font-size:0.75rem;color:rgba(255,255,255,0.3);padding:0.3rem 0;">Нет заданий</div>';
  } else {
    tasksEl.innerHTML = tasks.map((t, i) => {
      const done    = !!t.doneAt;
      const pending = !done && t.status === 'pending';
      const icon    = done ? '✅' : pending ? '⏳' : '🎯';
      let dlBadge = '';
      if (t.deadline && !done) {
        const dl    = new Date(t.deadline + 'T23:59:59');
        const today = new Date(); today.setHours(0,0,0,0);
        const days  = Math.ceil((dl - today) / 86400000);
        const dlFmt = dl.toLocaleDateString('ru', { day:'numeric', month:'short' });
        if (days < 0)       dlBadge = `<span style="font-size:0.65rem;color:#ff6b6b;margin-top:2px;display:block;">🔴 Дедлайн просрочен: ${dlFmt}</span>`;
        else if (days <= 3) dlBadge = `<span style="font-size:0.65rem;color:#f5c842;margin-top:2px;display:block;">🟡 Дедлайн: ${dlFmt} (${days} дн.)</span>`;
        else                dlBadge = `<span style="font-size:0.65rem;color:rgba(255,255,255,0.4);margin-top:2px;display:block;">📅 Дедлайн: ${dlFmt}</span>`;
      }
      return `
      <div style="display:flex;align-items:flex-start;gap:0.5rem;padding:0.5rem 0;border-bottom:1px solid rgba(255,255,255,0.06);">
        <span style="font-size:1rem;margin-top:2px;">${icon}</span>
        <div style="flex:1;min-width:0;">
          <div style="font-size:0.8rem;color:#fff;font-weight:600;">${t.title}</div>
          ${t.desc ? `<div style="font-size:0.7rem;color:rgba(255,255,255,0.4);">${t.desc}</div>` : ''}
          ${dlBadge}
          ${done    ? `<div style="font-size:0.65rem;color:#7de8b0;margin-top:2px;">✓ Выполнено ${t.doneAt}</div>` : ''}
          ${pending ? `<div style="font-size:0.65rem;color:#f5c842;margin-top:2px;">⏳ Ждёт подтверждения</div>
            <div style="display:flex;gap:0.4rem;margin-top:0.4rem;">
              <button onclick="confirmTask(${i})" style="background:#27ae60;border:none;border-radius:6px;color:#fff;font-size:0.7rem;font-weight:700;padding:0.3rem 0.6rem;cursor:pointer;">✅ Подтвердить</button>
              <button onclick="rejectTask(${i})"  style="background:#c0392b;border:none;border-radius:6px;color:#fff;font-size:0.7rem;font-weight:700;padding:0.3rem 0.6rem;cursor:pointer;">❌ Вернуть</button>
            </div>` : ''}
        </div>
        <button onclick="removeTask(${i})" style="background:none;border:none;color:rgba(255,80,80,0.6);font-size:1rem;cursor:pointer;padding:0 4px;margin-top:1px;">✕</button>
      </div>`;
    }).join('');
  }

  // Ачивки
  const achsEl = document.getElementById('ach-list');
  if (!achs.length) {
    achsEl.innerHTML = '<div style="font-size:0.75rem;color:rgba(255,255,255,0.3);padding:0.3rem 0;">Нет ачивок</div>';
  } else {
    achsEl.innerHTML = achs.map((a, i) => {
      let dlBadge = '';
      if (a.deadline) {
        const dl    = new Date(a.deadline + 'T23:59:59');
        const today = new Date(); today.setHours(0,0,0,0);
        const days  = Math.ceil((dl - today) / 86400000);
        const dlFmt = dl.toLocaleDateString('ru', { day:'numeric', month:'short' });
        if (days < 0)       dlBadge = `<div style="font-size:0.65rem;color:#ff6b6b;">🔴 Истёк: ${dlFmt}</div>`;
        else if (days <= 3) dlBadge = `<div style="font-size:0.65rem;color:#f5c842;">🟡 До ${dlFmt} (${days} дн.)</div>`;
        else                dlBadge = `<div style="font-size:0.65rem;color:rgba(255,255,255,0.4);">📅 До ${dlFmt}</div>`;
      }
      return `
      <div style="display:flex;align-items:flex-start;gap:0.5rem;padding:0.45rem 0;border-bottom:1px solid rgba(255,255,255,0.06);">
        <span style="font-size:1.2rem;margin-top:2px;">${a.emoji || '🏅'}</span>
        <div style="flex:1;min-width:0;">
          <div style="font-size:0.8rem;color:#fff;font-weight:600;">${a.title}</div>
          ${dlBadge}
        </div>
        <button onclick="removeAch(${i})" style="background:none;border:none;color:rgba(255,80,80,0.6);font-size:1rem;cursor:pointer;padding:0 4px;">✕</button>
      </div>`;
    }).join('');
  }
}

async function addTask() {
  const title    = document.getElementById('ach-task-title').value.trim();
  const desc     = document.getElementById('ach-task-desc').value.trim();
  const deadline = document.getElementById('ach-task-deadline').value || '';
  if (!title) { toast('Введи название задания'); return; }
  const emp = state.employees.find(e => e.id === _achEmpId);
  if (!emp) return;
  const entry = { title, desc, givenAt: new Date().toISOString() };
  if (deadline) entry.deadline = deadline;
  const tasks = [...(emp.tasks || []), entry];
  try {
    await state.db.collection('employees').doc(_achEmpId).update({ tasks });
    emp.tasks = tasks;
    document.getElementById('ach-task-title').value = '';
    document.getElementById('ach-task-desc').value = '';
    document.getElementById('ach-task-deadline').value = '';
    renderAchPanelLists(emp);
    toast('✓ Задание добавлено');
  } catch(e) { toast('Ошибка: ' + e.message); }
}

async function removeTask(idx) {
  const emp = state.employees.find(e => e.id === _achEmpId);
  if (!emp) return;
  const tasks = (emp.tasks || []).filter((_, i) => i !== idx);
  try {
    await state.db.collection('employees').doc(_achEmpId).update({ tasks });
    emp.tasks = tasks;
    renderAchPanelLists(emp);
  } catch(e) { toast('Ошибка: ' + e.message); }
}

async function confirmTask(idx) {
  const emp = state.employees.find(e => e.id === _achEmpId);
  if (!emp) return;
  const tasks = [...(emp.tasks || [])];
  if (!tasks[idx]) return;
  const now = new Date();
  const MONTHS = ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'];
  const dateStr = `${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`;
  const { status, ...rest } = tasks[idx];
  tasks[idx] = { ...rest, doneAt: dateStr };
  try {
    await state.db.collection('employees').doc(_achEmpId).update({ tasks });
    emp.tasks = tasks;
    renderAchPanelLists(emp);
    toast('✅ Задание подтверждено');
  } catch(e) { toast('Ошибка: ' + e.message); }
}

async function rejectTask(idx) {
  const emp = state.employees.find(e => e.id === _achEmpId);
  if (!emp) return;
  const tasks = [...(emp.tasks || [])];
  if (!tasks[idx]) return;
  const { status, doneAt, ...rest } = tasks[idx];
  tasks[idx] = { ...rest };
  try {
    await state.db.collection('employees').doc(_achEmpId).update({ tasks });
    emp.tasks = tasks;
    renderAchPanelLists(emp);
    toast('❌ Задание возвращено сотруднику');
  } catch(e) { toast('Ошибка: ' + e.message); }
}

async function addAch() {
  const emoji    = document.getElementById('ach-emoji').value.trim() || '🏅';
  const title    = document.getElementById('ach-title').value.trim();
  const deadline = document.getElementById('ach-deadline').value || '';
  if (!title) { toast('Введи название ачивки'); return; }
  const emp = state.employees.find(e => e.id === _achEmpId);
  if (!emp) return;
  const entry = { emoji, title, givenAt: new Date().toISOString() };
  if (deadline) entry.deadline = deadline;
  const achievements = [...(emp.achievements || []), entry];
  try {
    await state.db.collection('employees').doc(_achEmpId).update({ achievements });
    emp.achievements = achievements;
    document.getElementById('ach-emoji').value = '';
    document.getElementById('ach-title').value = '';
    document.getElementById('ach-deadline').value = '';
    renderAchPanelLists(emp);
    toast('✓ Ачивка выдана');
  } catch(e) { toast('Ошибка: ' + e.message); }
}

async function removeAch(idx) {
  const emp = state.employees.find(e => e.id === _achEmpId);
  if (!emp) return;
  const achievements = (emp.achievements || []).filter((_, i) => i !== idx);
  try {
    await state.db.collection('employees').doc(_achEmpId).update({ achievements });
    emp.achievements = achievements;
    renderAchPanelLists(emp);
  } catch(e) { toast('Ошибка: ' + e.message); }
}
