import { setupParticipants } from '../modules/events/participants.js';
import {calendar,changeCalendar,hasCalendarCode} from './calendar.js';
import { state } from './shared.js';
import { toast } from './ui.js';
export { loadAdminEvents, addEvent, toggleEventPast, deleteEvent };

// ── СОБЫТИЯ ──
const today=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);
setupParticipants(document.getElementById('tab-events'),id=>changeCalendar({action:'participants',id}));
let stamp='';
let loading=false;
async function loadAdminEvents(background=false) {
  if(loading)return;
  loading=true;
  const status=document.getElementById('calendar-status');
  if(!background)status.textContent='Загружаем календарь…';
  try {
    await changeCalendar();
    renderAdminEvents();
  } catch(e) {
    status.textContent=hasCalendarCode()?'Нет связи. Данные могут устареть. Нажми «Открыть календарь Telegram» для обновления.':
      'Проверь вход через Google и подключение к интернету.';
  } finally { loading=false; }
}
function refresh(){
  if(hasCalendarCode()&&!document.hidden&&document.querySelector('#tab-events.active')?.getClientRects().length)loadAdminEvents(true);
}
setInterval(refresh,30000);
document.addEventListener('visibilitychange',refresh);

function renderAdminEvents() {
  const el=document.getElementById('events-admin-list');
  const day=today();
  const entries=Object.values(calendar.events).sort((a,b)=>String(a.sortKey).localeCompare(String(b.sortKey)));
  const finished=e=>e.past||(e.endKey||e.sortKey)<day;
  const next=entries.filter(e=>!finished(e));
  const past=entries.filter(finished).reverse();
  document.getElementById('calendar-status').textContent='Календарь Telegram · обновлено '+new Date().toLocaleTimeString('ru-RU');
  const key=day+JSON.stringify(entries);
  if(stamp===key&&el.childElementCount)return;
  stamp=key;
  const TYPE_COLOR={sport:'#F54029',training:'#8ab4f8',fun:'#fbbf24',corp:'#f5c842'};
  function card(ev){
    const col=TYPE_COLOR[ev.type]||'#ccc';
    const orgs=(ev.organizers||[]).filter(o=>o.handle).map(o=>'@'+o.handle).join(', ');
    return `<div style="display:flex;flex-wrap:wrap;align-items:flex-start;gap:0.75rem;padding:0.75rem;background:var(--card-bg);border:1px solid var(--border);border-radius:10px;margin-bottom:0.5rem;">
      <div style="min-width:36px;text-align:center;">
        <div style="font-size:1rem;font-weight:800;color:${col};">${ev.day||''}</div>
        <div style="font-size:0.65rem;color:var(--t-soft);">${ev.mon||''}</div>
      </div>
      <div style="flex:1;min-width:140px;overflow-wrap:anywhere;">
        <div style="font-size:0.85rem;font-weight:700;color:var(--t-main);">${ev.title||'Без названия'}</div>
        <div style="font-size:0.7rem;color:var(--t-soft);">${ev.date||''} ${finished(ev)?'· прошедшее':''}</div>
        ${orgs ? `<div style="font-size:0.7rem;color:var(--t-soft);">${orgs}</div>` : ''}
        ${ev.sheetUrl ? `<div style="font-size:0.7rem;color:#27ae60;">📊 Google Таблица</div>` : ''}
        ${calendar.events[ev.id] ? `<button class="btn-xs" onclick="editSheet('${ev.id}')">Таблица</button>
        ${ev.sheetUrl? `<button class="btn-xs" onclick="sheetCheck('${ev.id}')">Проверить доступ</button><button class="btn-xs" onclick="checkAttendance('${ev.id}')">Сверить запись</button>`:''}
        ${ev.sheetUrl||ev.internalSignup? `<button class="btn-xs" onclick="showResponses('${ev.id}')">Ответы HiV</button><div id="responses-${ev.id}"></div>`:''}
        <div id="attendance-${ev.id}"></div>` : ''}
      </div>
      <div style="display:flex;gap:0.4rem;flex-shrink:0;">
        <button onclick="toggleEventPast('${ev.id}',${!ev.past})" title="${ev.past?'Вернуть в Скоро':'Пометить как прошедшее'}"
          style="background:none;border:1px solid var(--border);border-radius:6px;padding:0.25rem 0.45rem;font-size:0.75rem;cursor:pointer;color:var(--t-soft);">${ev.past?'↩ Скоро':'✓ Прошло'}</button>
        <button onclick="deleteEvent('${ev.id}')"
          style="background:none;border:none;color:rgba(200,50,50,0.6);font-size:1rem;cursor:pointer;padding:0 4px;">✕</button>
      </div>
    </div>`;
  }
  el.innerHTML='<h4>Ближайшие · '+next.length+'</h4>'+
    (next.map(card).join('')||'<p>Ближайших событий нет</p>')+
    (past.length?'<details><summary style="cursor:pointer">Прошедшие · '+past.length+'</summary>'+past.map(card).join('')+'</details>':'');
}

async function addEvent() {
  const title  = document.getElementById('ev-title').value.trim();
  const date   = document.getElementById('ev-date-text').value.trim();
  const type   = document.getElementById('ev-type').value;
  const label  = document.getElementById('ev-label').value.trim() || (type === 'sport' ? '⚽️ Активность' : type === 'training' ? '📚 Тренинг' : type === 'corp' ? '🎉 Корпоратив' : '🍿 Досуг');
  const desc   = document.getElementById('ev-desc').value.trim();
  const orgName   = document.getElementById('ev-organizer-name').value.trim();
  const orgHandle = document.getElementById('ev-organizer-handle').value.trim().replace(/^@/, '');
  const sheetUrl  = document.getElementById('ev-sheet-url').value.trim();
  const sortKey   = document.getElementById('ev-sort-key').value.trim();
  if(!sortKey)return toast('Выбери дату мероприятия');
  if (!title) { toast('Введи название'); return; }
  const data = {
    title, date, type, label, desc,
    organizers: orgName ? [{ name: orgName, handle: orgHandle }] : [],
    sortKey, past: false,
    createdAt: new Date().toISOString()
  };
  if (sheetUrl) data.sheetUrl = sheetUrl;
  try {
    if(sheetUrl&&!/^https:\/\/docs\.google\.com\/spreadsheets\//.test(sheetUrl))return toast('Проверь ссылку на таблицу');
    const before=Object.keys(calendar.events);
    await changeCalendar({action:'create',event:data});
    renderAdminEvents();
    if(!Object.keys(calendar.events).some(id=>!before.includes(id)))return toast('Такое событие уже есть');
    ['ev-title','ev-date-text','ev-label','ev-desc','ev-organizer-name','ev-organizer-handle','ev-sheet-url','ev-sort-key'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    toast('✓ Событие добавлено');

  } catch(e) { toast('Ошибка: ' + e.message); }
}

async function toggleEventPast(id, past) {
  try {
    await changeCalendar({action:'past',id,past});
    renderAdminEvents();
  } catch(e) { toast('Ошибка: ' + e.message); }
}

async function deleteEvent(id) {
  if (!confirm('Удалить событие? Если оно ещё не началось, записавшиеся в HiV получат уведомление об отмене.')) return;
  try {
    await changeCalendar({action:'delete',id});
    renderAdminEvents();
  } catch(e) { toast('Ошибка: ' + e.message); }
}

export async function editSheet(id){
  const sheetUrl=prompt('Ссылка на Google Таблицу. Очисти для закрытия записи.',calendar.events[id]?.sheetUrl||'')?.trim();
  if(sheetUrl===undefined)return;
  try{
    await changeCalendar({action:'sheet',id,sheetUrl});
    renderAdminEvents();
  }catch{toast('Проверь ссылку на таблицу и вход через Google');}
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
  catch{box.textContent='Не удалось прочитать лист. Проверь доступ, вход через Google и заголовок с датой.';return;}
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

export async function showResponses(id){
  const box=document.getElementById('responses-'+id);
  if(box.childElementCount){box.replaceChildren();return;}
  box.textContent='Загружаем ответы…';
  let answers;
  try {answers=await changeCalendar({action:'responses',id});}
  catch {box.textContent='Проверь код владельца и подключение';return;}
  if(!box.isConnected||!document.querySelector('#tab-events.active'))return;
  box.style.cssText='font-size:13px;line-height:1.55;overflow-wrap:anywhere;margin-top:8px';
  box.textContent=calendar.events[id]?.sheetUrl?'Ответы HiV · Статус в таблице подтверждается после записи.':'Ответы HiV';
  for(const [status,label] of [['booked','Подтверждены в таблице'],['pending','Требуют проверки'],['coming',calendar.events[id]?.sheetUrl?'Ответили в HiV':'Записались в HiV'],['declined','Не смогут'],['waiting','Не ответили']]){
    const group=answers.filter(row=>row.status===status);
    const heading=document.createElement('h4');
    heading.textContent=label+' · '+group.length;
    box.append(heading);
    for(const row of group){
      const line=document.createElement('div');
      line.textContent=row.name+(row.reason?' — '+row.reason:'');
      box.append(line);
    }
  }
  const first=box.firstChild;
  setTimeout(()=>{if(box.firstChild===first)box.replaceChildren();},60000);
}

export async function sheetCheck(id){
  const box=document.getElementById('attendance-'+id);
  box.textContent='Проверяем доступ без записи…';
  try{
    const {column,manual}=await changeCalendar({action:'sheetCheck',id});
    box.textContent=manual?'Есть строка итогов. Запись через таблицу организатора.':'Google разрешает редактирование. Колонки '+(column+1)+' и '+(column+2)+'. Данные не изменены.';
  }catch{box.textContent='Доступ или разметка листа не подтверждены. Проверь ссылку и вход через Google.';}
}
