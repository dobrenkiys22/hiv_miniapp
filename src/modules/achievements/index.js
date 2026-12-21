import { taskBoard } from './tasks.js';
import { db } from '../../services/firebase.js';
import { state } from '../../core/state.js';
import { MANAGER_CHAT_ID } from '../../services/telegram.js';
import { tgSendMessage } from '../../services/messages.js';
export { MONTHS_ACH, renderAchTab, markTaskDone };

// ── АЧИВКИ ──
const MONTHS_ACH = ['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'];

function renderAchTab(employee) {
  const achs  = employee.achievements || [];
  const tasks = employee.tasks || [];
  const btn   = document.getElementById('tb-ach-btn');
  const cont  = document.getElementById('tab-ach-content');

  if(db?.isWork){
    btn.style.display='';
    taskBoard(cont,db.tasks||[]);
    return;
  }
  // Только активные задания: не выполненные (нет doneAt)
  const activeTasks = tasks.filter(t => !t.doneAt);

  if (!achs.length && !activeTasks.length) {
    if (btn) btn.style.display = 'none';
    return;
  }
  if (btn) btn.style.display = '';

  let html = '';

  // ── Задания от менеджера (только активные) ──
  if (activeTasks.length) {
    html += `<div class="section"><div class="s-label">Задания от менеджера</div><div class="card" style="padding:0 0.2rem;">`;
    activeTasks.forEach((t, i) => {
      // Реальный индекс в исходном массиве tasks для markTaskDone
      const realIdx = tasks.indexOf(t);
      const pending = t.status === 'pending';
      const icon    = pending ? '⏳' : '🎯';
      let dlBadge = '';
      if (t.deadline) {
        const dl    = new Date(t.deadline + 'T23:59:59');
        const today = new Date(); today.setHours(0,0,0,0);
        const days  = Math.ceil((dl - today) / 86400000);
        const dlFmt = dl.toLocaleDateString('ru', { day:'numeric', month:'long' });
        if (days < 0)        dlBadge = `<div class="ach-when" style="margin-top:4px;color:#ff6b6b;">🔴 Дедлайн просрочен: ${dlFmt}</div>`;
        else if (days === 0) dlBadge = `<div class="ach-when" style="margin-top:4px;color:#ff6b6b;">🔴 Дедлайн сегодня!</div>`;
        else if (days <= 3)  dlBadge = `<div class="ach-when" style="margin-top:4px;color:#f5c842;">⚠️ Дедлайн: ${dlFmt} (${days} дн.)</div>`;
        else                 dlBadge = `<div class="ach-when" style="margin-top:4px;">📅 До ${dlFmt}</div>`;
      }
      html += `<div class="ach-row" style="padding:0.75rem 0.8rem;gap:0.8rem;">
        <div style="font-size:1.4rem;flex-shrink:0;">${icon}</div>
        <div class="ach-txt" style="flex:1;">
          <div class="ach-name-sm">${t.title}</div>
          ${t.desc ? `<div class="ach-desc-sm" style="margin-top:2px;">${t.desc}</div>` : ''}
          ${dlBadge}
          ${pending ? `<div class="ach-when" style="margin-top:4px;color:#f5c842;">Ждёт подтверждения менеджера</div>` : ''}
        </div>
        ${!pending ? `<button onclick="markTaskDone(${realIdx})" style="flex-shrink:0;background:#F54029;border:none;border-radius:8px;color:#fff;font-size:0.7rem;font-weight:700;padding:0.35rem 0.6rem;cursor:pointer;">Готово</button>` : ''}
      </div>`;
    });
    html += `</div></div>`;
  }

  // ── Ачивки ──
  if (achs.length) {
    html += `<div class="section" style="margin-top:1rem;"><div class="s-label">Мои ачивки</div><div class="card" style="padding:0 0.2rem;">`;
    achs.forEach(a => {
      const d = a.givenAt ? new Date(a.givenAt) : null;
      const dateStr = d ? `${d.getDate()} ${MONTHS_ACH[d.getMonth()]} ${d.getFullYear()}` : '';
      let dlBadge = '';
      if (a.deadline) {
        const dl    = new Date(a.deadline + 'T23:59:59');
        const today = new Date(); today.setHours(0,0,0,0);
        const days  = Math.ceil((dl - today) / 86400000);
        const dlFmt = dl.toLocaleDateString('ru', { day:'numeric', month:'long' });
        if (days < 0)        dlBadge = `<div class="ach-when" style="margin-top:4px;color:#ff6b6b;">🔴 Срок истёк: ${dlFmt}</div>`;
        else if (days === 0) dlBadge = `<div class="ach-when" style="margin-top:4px;color:#ff6b6b;">🔴 Последний день!</div>`;
        else if (days <= 3)  dlBadge = `<div class="ach-when" style="margin-top:4px;color:#f5c842;">⚠️ Актуально до ${dlFmt} (${days} дн.)</div>`;
        else                 dlBadge = `<div class="ach-when" style="margin-top:4px;">📅 До ${dlFmt}</div>`;
      }
      html += `<div class="ach-row done" style="padding:0.75rem 0.8rem;gap:0.8rem;">
        <div style="font-size:1.5rem;flex-shrink:0;">${a.emoji || '🏅'}</div>
        <div class="ach-txt">
          <div class="ach-name-sm">${a.title}</div>
          ${dateStr ? `<div class="ach-when" style="margin-top:2px;">Выдано ${dateStr}</div>` : ''}
          ${dlBadge}
        </div>
      </div>`;
    });
    html += `</div></div>`;
  }

  if (cont) cont.innerHTML = html;
}

async function markTaskDone(taskIdx) {
  if (!state.currentEmployee) return;
  const emp = state.currentEmployee;
  const tasks = [...(emp.tasks || [])];
  const task = tasks[taskIdx];
  if (!task || task.doneAt || task.status === 'pending') return;
  tasks[taskIdx] = { ...task, status: 'pending' };
  try {
    await db.collection('employees').doc(emp.id).update({ tasks });
    emp.tasks = tasks;
    renderAchTab(emp);
    // Уведомить менеджера в Telegram
    await tgSendMessage(MANAGER_CHAT_ID,
      `✅ <b>${emp.name} ${emp.fullName ? emp.fullName.split(' ').slice(1).join(' ') : ''}</b> отметил задание как выполненное:\n\n🎯 <b>${task.title}</b>${task.desc ? '\n' + task.desc : ''}\n\nОткрой админку → 🏅 сотрудника, чтобы подтвердить или вернуть задание.`
    );
  } catch(e) { console.error(e); }
}
