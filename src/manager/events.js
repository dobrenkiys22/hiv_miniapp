import { fmtEvDate } from '../modules/events/data.js';
import { escHtml } from '../utils/html.js';
import { db } from '../services/firebase.js';
import { state } from '../core/state.js';
export { addManagerEvent, renderMgrEventsTab, renderMgrMiniEvents };

export function setupEvents(){
  const form=document.getElementById('mgr-event-form');
  const {mode,sheetUrl,sortKey}=form.elements;
  sortKey.min=new Date(Date.now()+10800000).toISOString().slice(0,10);
  mode.onchange=()=>{
    sheetUrl.disabled=sheetUrl.parentElement.hidden=mode.value!=='sheet';
    sheetUrl.required=!sheetUrl.disabled;
  };
  form.onsubmit=e=>{e.preventDefault();addManagerEvent();};
}

async function addManagerEvent(){
  const form=document.getElementById('mgr-event-form');
  const status=document.getElementById('mgr-ev-status');
  const button=form.querySelector('button');
  if(button.disabled||!form.reportValidity())return;
  const event=Object.fromEntries(new FormData(form));
  if(!event.title.trim()||Date.parse(event.sortKey+'T'+event.time+':00+03:00')<=Date.now()){
    status.textContent='Укажи название и будущее время по Москве.';
    return;
  }
  button.disabled=true;
  status.textContent='Публикуем…';
  try{
    await db.createEvent(event);
    form.reset();
    form.elements.mode.onchange();
    document.getElementById('mgr-create').open=false;
    status.textContent='Событие опубликовано в общем календаре';
    await renderMgrEventsTab();
  }catch(e){
    status.textContent=e.message==='conflict'?'Проверь данные и ссылку. Возможно, на эту дату уже есть событие с таким названием.':'Не удалось подтвердить публикацию. Проверь календарь и соединение.';
  }finally{button.disabled=false;}
}

async function renderMgrEventsTab(){
  const list=document.getElementById('mgr-events-list');
  const today=new Date(Date.now()+10800000).toISOString().slice(0,10);
  const snap=await db.collection('events').get();
  const events=snap.docs.map(d=>d.data()).filter(e=>!e.past&&(e.endKey||e.sortKey||e.date)>=today)
    .sort((a,b)=>(a.sortKey+(a.time||'')).localeCompare(b.sortKey+(b.time||'')));
  list.replaceChildren();
  if(!events.length)list.textContent='Ближайших событий нет';
  for(const e of events){
    const row=document.createElement('details');
    const heading=document.createElement('summary');
    heading.textContent=fmtEvDate(e)+' · '+e.title+(e.time?' · '+e.time:'');
    const body=document.createElement('p');
    body.textContent=[e.desc,e.sheetUrl?'Запись через таблицу':e.internalSignup?'Ответ в HiV':'Без записи'].filter(Boolean).join('\n');
    row.append(heading,body);
    list.append(row);
  }
}

function renderMgrMiniEvents() {
  const el = document.getElementById('mgr-mini-events');
  if (!el) return;
  if (!state.EVENTS_CACHE.length) {
    el.innerHTML = '<div style="padding:0.7rem 1rem;color:rgba(255,255,255,0.3);font-size:0.8rem;">Загрузка…</div>';
    return;
  }
  const todayStr = new Date().toISOString().slice(0,10);
  const dotColors = { sport:'#F54029', training:'#8ab4f8', fun:'#fbbf24', corp:'#f5c842', birthday:'#6fcfa0' };
  const upcoming = state.EVENTS_CACHE
    .filter(ev => {
      const key = ev.sortKey || ev.date || '';
      return key ? !ev.past && key >= todayStr : (!ev._isPast && !ev.past);
    })
    .sort((a, b) => {
      const ka = a.sortKey || a.date || '';
      const kb = b.sortKey || b.date || '';
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    })
    .slice(0, 3);
  if (!upcoming.length) {
    el.innerHTML = '<div style="padding:0.7rem 1rem;color:rgba(255,255,255,0.3);font-size:0.8rem;">Нет ближайших событий</div>';
    return;
  }
  el.innerHTML = upcoming.map(ev => {
    const evIdx = state.EVENTS_CACHE.indexOf(ev);
    const regBadge = (ev.sheetUrl||ev.internalSignup)
      ? `<span style="font-size:0.58rem;background:rgba(245,64,41,0.15);color:#F54029;border:1px solid rgba(245,64,41,0.35);padding:0.08rem 0.35rem;border-radius:6px;font-weight:700;margin-left:4px;vertical-align:middle;">🔴 регистрация открыта</span>`
      : '';
    return `<div class="mini-event-row" onclick="switchMgrTab('events',document.querySelector('#mgr-tab-bar .tb-item:last-child'))" style="cursor:pointer;">
      <div class="me-dot" style="background:${dotColors[ev.type]||'#8ab4f8'};"></div>
      <div class="me-text">
        <div class="me-title">${escHtml(ev.title)}${regBadge}</div>
        <div class="me-when">${fmtEvDate(ev)}${ev.label ? ' · ' + ev.label : ''}</div>
      </div>
      <div class="me-arrow">›</div>
    </div>`;
  }).join('');
}
