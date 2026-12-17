import {calendar,changeCalendar} from './calendar.js';
import { state } from './shared.js';
import { toast } from './ui.js';
export { loadAdminEvents, addEvent, toggleEventPast, deleteEvent };

// ── СОБЫТИЯ ──
let _adminEvents = [];

async function loadAdminEvents() {
  try {
    const snap = await state.db.collection('events').orderBy('sortKey').get();
    _adminEvents = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch(e) {
    // Если нет индекса — без сортировки
    const snap = await state.db.collection('events').get();
    _adminEvents = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }
  _adminEvents.push(...Object.values(calendar.events));
  _adminEvents.sort((a,b)=>String(a.sortKey).localeCompare(String(b.sortKey)));
  renderAdminEvents();
}

async function renderAdminEvents() {
  const el = document.getElementById('events-admin-list');
  if (!el) return;
  if (!_adminEvents.length) {
    el.innerHTML = '<div style="font-size:0.8rem;color:var(--t-soft);padding:0.5rem 0;">Событий пока нет. Добавь вручную или перешли сообщение боту.</div>';
    return;
  }
  const TYPE_COLOR = { sport:'#F54029', training:'#8ab4f8', fun:'#fbbf24', corp:'#f5c842', corporate:'#a78bfa' };

  // Load RSVP counts for events that allow RSVP
  const rsvpCounts = {};
  await Promise.all(_adminEvents.filter(ev => ev.allowRsvp).map(async ev => {
    try {
      const snap = await state.db.collection('events').doc(ev.id).collection('rsvps').get();
      const coming = [], notComing = [];
      snap.docs.forEach(d => {
        const data = d.data();
        if (data.status === 'coming') coming.push(data.name || d.id);
        else notComing.push(data.name || d.id);
      });
      rsvpCounts[ev.id] = { coming, notComing };
    } catch(e) { rsvpCounts[ev.id] = { coming: [], notComing: [] }; }
  }));

  el.innerHTML = _adminEvents.map(ev => {
    const col = TYPE_COLOR[ev.type] || '#ccc';
    const orgs = (ev.organizers||[]).map(o => `@${o.handle}`).join(', ');
    const rsvp = rsvpCounts[ev.id];
    const addedByStr = ev.addedBy ? `<div style="font-size:0.68rem;color:var(--t-ghost);">👤 Добавил: ${ev.addedBy}</div>` : '';
    let rsvpHtml = '';
    if (rsvp) {
      rsvpHtml = `<div style="margin-top:0.4rem;font-size:0.7rem;">`;
      if (rsvp.coming.length) {
        rsvpHtml += `<div style="color:#27ae60;font-weight:600;">✅ Придут (${rsvp.coming.length}): <span style="font-weight:400;">${rsvp.coming.join(', ')}</span></div>`;
      }
      if (rsvp.notComing.length) {
        rsvpHtml += `<div style="color:#e07070;font-weight:600;">❌ Не придут (${rsvp.notComing.length}): <span style="font-weight:400;">${rsvp.notComing.join(', ')}</span></div>`;
      }
      if (!rsvp.coming.length && !rsvp.notComing.length) {
        rsvpHtml += `<div style="color:var(--t-ghost);">Записей нет</div>`;
      }
      rsvpHtml += `</div>`;
    }
    return `<div style="display:flex;align-items:flex-start;gap:0.75rem;padding:0.75rem;background:var(--card-bg);border:1px solid var(--border);border-radius:10px;margin-bottom:0.5rem;">
      <div style="min-width:36px;text-align:center;">
        <div style="font-size:1rem;font-weight:800;color:${col};">${ev.day||''}</div>
        <div style="font-size:0.65rem;color:var(--t-soft);">${ev.mon||''}</div>
      </div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:0.85rem;font-weight:700;color:var(--t-main);">${ev.title||'Без названия'}</div>
        <div style="font-size:0.7rem;color:var(--t-soft);">${ev.date||''} ${ev.past?'· прошедшее':''}</div>
        ${orgs ? `<div style="font-size:0.7rem;color:var(--t-soft);">${orgs}</div>` : ''}
        ${addedByStr}
        ${ev.sheetUrl ? `<div style="font-size:0.7rem;color:#27ae60;">📊 Google Таблица</div>` : ''}
        ${calendar.events[ev.id] ? `<button class="btn-xs" onclick="editSheet('${ev.id}')">Таблица</button>
        ${ev.sheetUrl? `<button class="btn-xs" onclick="checkAttendance('${ev.id}')">Сверить запись</button>`:''}
        <div id="attendance-${ev.id}"></div>` : ''}
        ${rsvpHtml}
      </div>
      <div style="display:flex;gap:0.4rem;flex-shrink:0;">
        <button onclick="toggleEventPast('${ev.id}',${!ev.past})" title="${ev.past?'Вернуть в Скоро':'Пометить как прошедшее'}"
          style="background:none;border:1px solid var(--border);border-radius:6px;padding:0.25rem 0.45rem;font-size:0.75rem;cursor:pointer;color:var(--t-soft);">${ev.past?'↩ Скоро':'✓ Прошло'}</button>
        <button onclick="deleteEvent('${ev.id}')"
          style="background:none;border:none;color:rgba(200,50,50,0.6);font-size:1rem;cursor:pointer;padding:0 4px;">✕</button>
      </div>
    </div>`;
  }).join('');
}

async function addEvent() {
  const title  = document.getElementById('ev-title').value.trim();
  const date   = document.getElementById('ev-date-text').value.trim();
  const day    = document.getElementById('ev-day').value.trim();
  const mon    = document.getElementById('ev-mon').value.trim();
  const type   = document.getElementById('ev-type').value;
  const label  = document.getElementById('ev-label').value.trim() || (type === 'sport' ? '⚽️ Активность' : type === 'training' ? '📚 Тренинг' : type === 'corp' ? '🎉 Корпоратив' : '🍿 Досуг');
  const desc   = document.getElementById('ev-desc').value.trim();
  const orgName   = document.getElementById('ev-organizer-name').value.trim();
  const orgHandle = document.getElementById('ev-organizer-handle').value.trim().replace(/^@/, '');
  const sheetUrl  = document.getElementById('ev-sheet-url').value.trim();
  const sortKey   = document.getElementById('ev-sort-key').value.trim() || new Date().toISOString().slice(0,10);
  if (!title) { toast('Введи название'); return; }
  const data = {
    title, date, day, mon, type, label, desc,
    organizers: orgName ? [{ name: orgName, handle: orgHandle }] : [],
    sortKey, past: false,
    createdAt: new Date().toISOString()
  };
  if (sheetUrl) data.sheetUrl = sheetUrl;
  try {
    await state.db.collection('events').add(data);
    ['ev-title','ev-date-text','ev-day','ev-mon','ev-label','ev-desc','ev-organizer-name','ev-organizer-handle','ev-sheet-url','ev-sort-key'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    toast('✓ Событие добавлено');
    loadAdminEvents();
  } catch(e) { toast('Ошибка: ' + e.message); }
}

async function toggleEventPast(id, past) {
  try {
    if(calendar.events[id])await changeCalendar({action:'past',id,past});
    else await state.db.collection('events').doc(id).update({ past });
    const ev = _adminEvents.find(e => e.id === id);
    if (ev) ev.past = past;
    renderAdminEvents();
  } catch(e) { toast('Ошибка: ' + e.message); }
}

async function deleteEvent(id) {
  if (!confirm('Удалить событие?')) return;
  try {
    if(calendar.events[id])await changeCalendar({action:'delete',id});
    else await state.db.collection('events').doc(id).delete();
    _adminEvents = _adminEvents.filter(e => e.id !== id);
    renderAdminEvents();
  } catch(e) { toast('Ошибка: ' + e.message); }
}

export async function editSheet(id){
  const sheetUrl=prompt('Ссылка на Google Таблицу. Очисти для закрытия записи.',calendar.events[id]?.sheetUrl||'')?.trim();
  if(sheetUrl===undefined)return;
  try{
    await changeCalendar({action:'sheet',id,sheetUrl});
    await loadAdminEvents();
  }catch{toast('Проверь ссылку на таблицу и код календаря');}
}

export function matchStaff(name,employees){
  const normalize=s=>s.toLowerCase().replace(/ё/g,'е').trim().split(/\s+/).sort().join(' ');
  const key=normalize(name);
  if(!/^[а-яa-z-]{2,} [а-яa-z-]{2,}$/.test(key))return '';
  const matches=employees.filter(e=>normalize(e.name)===key);
  return matches.length===1?matches[0].id:'';
}
export async function checkAttendance(id){
  const box=document.getElementById('attendance-'+id);
  box.style.cssText='font-size:13px;line-height:1.55;overflow-wrap:anywhere;margin-top:8px';
  box.textContent='Читаем таблицу…';
  let rows;
  try{rows=await changeCalendar({action:'attendance',id});}
  catch{box.textContent='Не удалось прочитать лист. Проверь доступ, код календаря и заголовок с датой.';return;}
  if(!box.isConnected)return;
  const staff=[...state.employees].sort((a,b)=>a.name.localeCompare(b.name,'ru'));
  const line=(text,tag='div')=>{
    const el=document.createElement(tag);el.textContent=text;box.append(el);return el;
  };
  function draw(){
    box.replaceChildren();
    const found=new Set();
    const entries=rows.map(r=>{
      const selected=r.employee||matchStaff(r.name,staff);
      const person=staff.find(e=>e.id===selected);
      if(person)found.add(person.id);
      return {...r,person};
    });
    for(const declined of [false,true]){
      const group=entries.filter(e=>e.declined===declined);
      line((declined?'Не могут ни в один день':'Записи на эту дату')+' · '+group.length,'strong');
      for(const row of group){
        const label=line('Строка '+row.row+' · '+row.name+' ');
        const select=document.createElement('select');
        select.style.maxWidth='100%';
        select.add(new Option('Уточнить сотрудника',''));
        for(const e of staff)select.add(new Option(e.name,e.id));
        select.value=row.person?.id||'';
        select.onchange=async()=>{
          select.disabled=true;
          try{
            const employee=select.value;
            await changeCalendar({action:'match',id,key:row.key,employee});
            rows.find(r=>r.key===row.key).employee=employee;
          }catch{toast('Не удалось сохранить выбор');}
          draw();
        };
        label.append(select);
      }
      line('');
    }
    const missing=staff.filter(e=>!found.has(e.id));
    line('Без подтверждённого совпадения · '+missing.length,'strong');
    line(missing.map(e=>e.name).join(', ')||'Все сопоставлены');
    line('Короткие имена проверь вручную. Повторное нажатие «Сверить запись» обновит данные.');
  }
  draw();
}
