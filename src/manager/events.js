import { setupParticipants } from '../modules/events/participants.js';
import { fmtEvDate } from '../modules/events/data.js';
import { showEventDetails, TYPE_STYLE } from '../modules/events/index.js';
import { db } from '../services/firebase.js';
import { state } from '../core/state.js';
export { addManagerEvent, renderMgrEventsTab, renderMgrMiniEvents };

export function setupEvents(){
  setupParticipants(document.getElementById('tab-mgr-events'),id=>db.participants(id));
  const form=document.getElementById('mgr-event-form');
  const {mode,sheetUrl,sortKey}=form.elements;
  sortKey.min=new Date(Date.now()+10800000).toISOString().slice(0,10);
  mode.onchange=()=>{
    sheetUrl.disabled=sheetUrl.parentElement.hidden=mode.value!=='sheet';
    sheetUrl.required=!sheetUrl.disabled;
  };
  form.closest('details').ontoggle=()=>{
    if(form.closest('details').open)document.getElementById('tab-mgr-events').scrollTop=0;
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
    status.scrollIntoView({block:'nearest'});
    return;
  }
  button.disabled=true;
  status.textContent='Публикуем…';
  try{
    await db.createEvent(event);
    form.reset();
    form.elements.mode.onchange();
    document.getElementById('mgr-create').open=false;
    status.textContent='✓ Опубликовано · '+event.title;
    document.getElementById('tab-mgr-events').scrollTop=0;
    await renderMgrEventsTab();
  }catch(e){
    status.textContent=e.message==='conflict'?'Проверь данные и ссылку. Возможно, на эту дату уже есть событие с таким названием.':'Не удалось подтвердить публикацию. Проверь календарь и соединение.';
    status.scrollIntoView({block:'nearest'});
  }finally{button.disabled=false;}
}

function upcoming(events){
  const today=new Date(Date.now()+10800000).toISOString().slice(0,10);
  return events.filter(e=>!e.past && (e.endKey||e.sortKey||e.date)>=today)
    .sort((a,b)=>[a.sortKey||a.date,a.time||''].join().localeCompare([b.sortKey||b.date,b.time||''].join()));
}

function part(tag,cls,text){
  const node=document.createElement(tag);
  node.className=cls;
  node.textContent=text;
  return node;
}

function eventButton(event){
  const row=part('button','mgr-entry','');
  row.type='button';
  const date=part('span','mgr-date','');
  const [day,month]=fmtEvDate(event).split(' ');
  date.append(part('strong','',day),part('span','',month||''));
  const copy=part('span','mgr-copy','');
  const badge=part('span','ev-badge',event.label||'Событие');
  const style=TYPE_STYLE[event.type]||TYPE_STYLE.fun;
  badge.style.background=style.bg;
  badge.style.color=style.color;
  const mode=event.sheetUrl?'Google Таблица':event.internalSignup?'Запись в HiV':'Без записи';
  copy.append(badge,part('strong','',event.title),part('span','mgr-meta',[event.time,mode].filter(Boolean).join(' · ')));
  row.append(date,copy);
  row.onclick=()=>showEventDetails(event,true);
  return row;
}

function renderList(id,events){
  const list=document.getElementById(id);
  list.replaceChildren(...events.map(eventButton));
  if(!events.length)list.textContent='Ближайших событий нет';
}

async function renderMgrEventsTab(){
  const snap=await db.collection('events').get();
  const events=upcoming(snap.docs.map(d=>({...d.data(),id:d.id})));
  renderList('mgr-events-list',events);
  renderMgrMiniEvents(events);
}

function renderMgrMiniEvents(events=upcoming(state.EVENTS_CACHE)){
  renderList('mgr-mini-events',events);
}
