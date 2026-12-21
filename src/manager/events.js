import { fmtEvDate } from '../modules/events/data.js';
import { switchMgrTab } from './navigation.js';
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

function heading(event,tag){
  const row=part(tag,'mgr-entry','');
  const date=part('span','mgr-date',fmtEvDate(event));
  const copy=part('span','mgr-copy','');
  const mode=event.sheetUrl?'Google Таблица':event.internalSignup?'Запись в HiV':'Без записи';
  copy.append(part('strong','',event.title),part('span','mgr-meta',[event.time,mode].filter(Boolean).join(' · ')));
  row.append(date,copy);
  return row;
}

async function renderMgrEventsTab(){
  const list=document.getElementById('mgr-events-list');
  const snap=await db.collection('events').get();
  const events=upcoming(snap.docs.map(d=>({...d.data(),id:d.id})));
  const opened=new Set([...list.querySelectorAll('details[open]')].map(row=>row.dataset.id));
  list.replaceChildren();
  if(!events.length)list.textContent='Ближайших событий нет';
  for(const e of events){
    const row=document.createElement('details');
    row.dataset.id=e.id;
    row.open=opened.has(e.id);
    row.append(heading(e,'summary'));
    const info=[e.label,e.desc,...(e.organizers||[]).map(o=>o.name)].filter(Boolean);
    row.append(part('p','',info.join('\n')||'Подробностей пока нет'));
    if(e.sheetUrl && /^https:\/\/docs\.google\.com\/spreadsheets\//.test(e.sheetUrl)){
      const link=part('a','','Открыть таблицу ↗');
      link.href=e.sheetUrl;
      link.target='_blank';
      link.rel='noopener noreferrer';
      row.append(link);
    }
    list.append(row);
  }
  renderMgrMiniEvents(events);
}

function renderMgrMiniEvents(events=upcoming(state.EVENTS_CACHE)){
  const el=document.getElementById('mgr-mini-events');
  el.replaceChildren();
  if(!events.length)el.textContent='Ближайших событий нет';
  for(const event of events){
    const button=heading(event,'button');
    button.onclick=()=>{
      switchMgrTab('events',document.querySelector('#mgr-tab-bar .tb-item:last-child'));
      document.getElementById('mgr-create').open=false;
      const row=[...document.querySelectorAll('#mgr-events-list details')].find(r=>r.dataset.id===event.id);
      if(!row)return;
      row.open=true;
      row.scrollIntoView({block:'center'});
      row.querySelector('summary').focus({preventScroll:true});
    };
    el.append(button);
  }
}
