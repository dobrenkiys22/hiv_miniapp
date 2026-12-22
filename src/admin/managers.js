import { calendar, changeCalendar, validBirthday } from './calendar.js';
import { state } from './shared.js';
import { toast } from './ui.js';
import { renderSchedGrid } from './schedule.js';
export { loadManagers, addManager, saveMgrCreds, removeManager, renderManagerList };

// ── МЕНЕДЖЕРЫ ──
async function loadManagers() {
  try {
    const snap = await state.db.collection('managers').get();
    state.managers = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderManagerList();
    renderSchedGrid();
  } catch(e) { console.error('loadManagers:', e); }
}

async function addManager() {
  const name  = document.getElementById('nm-name').value.trim();
  const email = (document.getElementById('nm-email').value || '').trim().toLowerCase();
  const pwd   = document.getElementById('nm-pwd').value.trim();
  const birthday = document.getElementById('nm-birthday');
  const date = birthday.value.trim();
  if (date && !validBirthday(date)) return toast('Проверь дату в формате ДД.ММ');
  if (!name)  { toast('Введите имя менеджера'); return; }
  if (!email) { toast('Введите email менеджера'); return; }
  if (!pwd)   { toast('Введите пин-код'); return; }
  if (state.managers.some(m => m.name === name)) { toast('Менеджер с таким именем уже есть'); return; }
  try {
    if (date) await changeCalendar();
    const data = { name, email, password: pwd, telegramId: null, vacationDays: [] };
    const ref = await state.db.collection('managers').add(data);
    let saved = true;
    if (date) {
      try { await changeCalendar({action:'birthday',id:ref.id,name,date}); }
      catch { saved = false; }
    }
    birthday.value = '';
    state.managers.push({ id: ref.id, ...data });
    document.getElementById('nm-name').value  = '';
    document.getElementById('nm-email').value = '';
    document.getElementById('nm-pwd').value   = '';
    renderManagerList();
    renderSchedGrid();
    toast(saved ? `${name} добавлен как менеджер` : 'Менеджер добавлен. Повтори ввод даты через 🎂.');
  } catch(e) { console.error('addManager:', e); toast('Ошибка: ' + e.message); }
}

async function saveMgrCreds(id) {
  const mgr = state.managers.find(m => m.id === id);
  if (!mgr) return;
  const newEmail = (document.getElementById('mpe-' + id)?.value || '').trim().toLowerCase();
  const newPwd   = (document.getElementById('mpp-' + id)?.value || '').trim();
  const updates  = {};
  if (newEmail) updates.email    = newEmail;
  if (newPwd)   updates.password = newPwd;
  if (!Object.keys(updates).length) { toast('Введи новый email или пароль'); return; }
  try {
    await state.db.collection('managers').doc(id).update(updates);
    if (newEmail) mgr.email    = newEmail;
    if (newPwd)   mgr.password = newPwd;
    renderManagerList();
    toast('Данные обновлены. PIN Telegram не изменён');
  } catch(e) { toast('Ошибка: ' + e.message); }
}

async function removeManager(id, name) {
  if (!confirm(`Удалить менеджера ${name} и отключить доступ в Telegram?`)) return;
  try {
    await changeCalendar({action:'teamAccess',operation:'remove',role:'manager',id});
    delete calendar.birthdays[id];
    await state.db.collection('managers').doc(id).delete();
    state.managers = state.managers.filter(m => m.id !== id);
    renderManagerList();
    renderSchedGrid();
    toast(`${name} удалён`);
  } catch(e) { toast('Ошибка удаления'); }
}

function renderManagerList() {
  const el = document.getElementById('mgr-list-admin');
  const cnt = document.getElementById('mgr-count');
  if (cnt) cnt.textContent = state.managers.length;
  if (!el) return;
  if (!state.managers.length) {
    el.innerHTML = '<div style="color:var(--t-ghost);font-size:0.78rem;padding:0.5rem 0;">Нет менеджеров</div>';
    return;
  }
  el.innerHTML = state.managers.map(m =>
    `<div class="emp-list-row" style="flex-wrap:wrap;gap:0.4rem;padding:0.6rem 0;">
      <span style="font-weight:600;font-size:0.85rem;flex:0 0 auto;min-width:120px;">${m.name}</span>
      <span style="font-size:0.7rem;color:var(--t-ghost);flex:0 0 auto;">
        ${m.email ? `📧 ${m.email}` : '<span style="color:#c0694a;">email не задан</span>'}

        ${m.password ? '&nbsp;·&nbsp;PIN старого сайта задан' : '<span style="color:#c0694a;">&nbsp;·&nbsp;PIN старого сайта не задан</span>'}
      </span>
      <button class="btn-xs" data-access-id="${m.id}" data-access-role="manager">Telegram</button>
      <div style="display:flex;gap:0.35rem;align-items:center;flex:1;min-width:200px;">
        <input id="mpe-${m.id}" type="email" placeholder="новый email"
          style="flex:1.4;border:1px solid var(--b-soft);border-radius:var(--r-sm);padding:0.3rem 0.5rem;font-size:0.72rem;color:var(--t-main);background:#fff;outline:none;min-width:0;"
          onkeydown="if(event.key==='Enter')saveMgrCreds('${m.id}')">
        <input id="mpp-${m.id}" type="text" placeholder="старый сайт · PIN"
          style="flex:1;border:1px solid var(--b-soft);border-radius:var(--r-sm);padding:0.3rem 0.5rem;font-size:0.72rem;color:var(--t-main);background:#fff;outline:none;min-width:0;"
          onkeydown="if(event.key==='Enter')saveMgrCreds('${m.id}')">
        <button class="btn-xs" title="День рождения" onclick="editBirthday('${m.id}','manager')">🎂 ${calendar.birthdays[m.id]?.date||''}</button>
        <button class="btn-xs prim" onclick="saveMgrCreds('${m.id}')" title="Сохранить">💾</button>
        <button class="btn-xs red" onclick="removeManager('${m.id}','${m.name.replace(/'/g,"\\'")}')">✕</button>
      </div>
    </div>`
  ).join('');
}
