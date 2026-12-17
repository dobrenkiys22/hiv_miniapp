import { db } from '../services/firebase.js';
import { state } from '../core/state.js';
import { MONTHS_ACH } from '../modules/achievements/index.js';
export { assignTask, renderMgrTasksTab };

// ── MANAGER TASKS ──
async function assignTask() {
  const empId   = document.getElementById('mgr-task-emp')?.value;
  const title   = document.getElementById('mgr-task-title')?.value?.trim();
  const desc    = document.getElementById('mgr-task-desc')?.value?.trim();
  const deadline= document.getElementById('mgr-task-deadline')?.value;
  const statusEl= document.getElementById('mgr-task-status');
  if (!empId || !title) { if(statusEl) statusEl.textContent = '⚠️ Выбери сотрудника и введи название'; return; }
  if (!db || !state.currentManager) return;
  try {
    const now = new Date();
    const dateStr = now.getDate() + ' ' + MONTHS_ACH[now.getMonth()] + ' ' + now.getFullYear();
    const task = { title, desc: desc || '', deadline: deadline || '', assignedBy: state.currentManager.name, assignedAt: dateStr, status: 'active' };
    const empDoc = await db.collection('employees').doc(empId).get();
    const existing = empDoc.exists ? (empDoc.data().tasks || []) : [];
    await db.collection('employees').doc(empId).update({ tasks: [...existing, task] });
    if (statusEl) statusEl.textContent = '✅ Задача назначена';
    document.getElementById('mgr-task-title').value = '';
    document.getElementById('mgr-task-desc').value = '';
    document.getElementById('mgr-task-deadline').value = '';
    document.getElementById('mgr-task-emp').value = '';
    setTimeout(() => { if(statusEl) statusEl.textContent = ''; }, 3000);
    renderMgrTasksTab();
  } catch(e) {
    if (statusEl) statusEl.textContent = '❌ Ошибка: ' + e.message;
  }
}

async function renderMgrTasksTab() {
  if (!db || !state.currentManager) return;
  const listEl = document.getElementById('mgr-tasks-list');
  if (!listEl) return;
  try {
    const snap = await db.collection('employees').get();
    const rows = [];
    snap.docs.forEach(doc => {
      const emp = doc.data();
      const tasks = emp.tasks || [];
      tasks.forEach((t, i) => {
        if (t.assignedBy === state.currentManager.name) {
          rows.push({ empName: emp.name || doc.id, empId: doc.id, taskIdx: i, ...t });
        }
      });
    });
    if (!rows.length) {
      listEl.innerHTML = '<div class="card" style="padding:1rem;color:rgba(255,255,255,0.4);text-align:center;">Нет выданных задач</div>';
      return;
    }
    let html = '<div class="card" style="padding:0 0.2rem;">';
    rows.forEach(r => {
      const done = !!r.doneAt;
      const pending = !done && r.status === 'pending';
      const icon = done ? '✅' : pending ? '⏳' : '🎯';
      const statusText = done ? `<span style="color:#4caf7d;font-size:0.72rem;">Выполнено ${r.doneAt}</span>`
                       : pending ? `<span style="color:#f5c842;font-size:0.72rem;">Ждёт подтверждения</span>`
                       : `<span style="color:rgba(255,255,255,0.4);font-size:0.72rem;">Активно</span>`;
      html += `<div style="display:flex;gap:0.7rem;padding:0.75rem 0.8rem;border-bottom:1px solid rgba(255,255,255,0.06);">
        <div style="font-size:1.2rem;flex-shrink:0;">${icon}</div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:0.85rem;font-weight:600;color:#fff;">${r.empName}</div>
          <div style="font-size:0.8rem;color:rgba(255,255,255,0.7);margin-top:1px;">${r.title}</div>
          ${r.deadline ? `<div style="font-size:0.72rem;color:rgba(255,255,255,0.4);margin-top:2px;">до ${r.deadline}</div>` : ''}
          <div style="margin-top:3px;">${statusText}</div>
        </div>
      </div>`;
    });
    html += '</div>';
    listEl.innerHTML = html;
  } catch(e) { listEl.innerHTML = '<div class="card" style="padding:1rem;color:rgba(255,255,255,0.4);">Ошибка загрузки</div>'; }
}
