import {changeCalendar} from './calendar.js';
import {state} from './shared.js';

const el=id=>document.getElementById('team-'+id);
const dialog=el('dialog');
let accounts=[],generation=0,selected=null;

function node(tag,text,cls=''){
  const item=document.createElement(tag);
  item.textContent=text;
  item.className=cls;
  return item;
}
function button(label,click,cls=''){
  const b=node('button',label,'btn-xs '+cls);
  b.type='button';
  b.onclick=click;
  return b;
}
function people(){
  const group=(list,role)=>list.map(person=>{
    const account=accounts.find(a=>a.id===person.id&&a.role===role);
    const title=role==='manager'?'Менеджер':person.sub||person.dept||'Сотрудник';
    return {role,id:person.id,name:person.name,title,...account};
  });
  return [...group(state.managers,'manager'),...group(state.employees,'employee')];
}
function status(a){
  if(a.blocked)return 'Доступ заблокирован';
  if(a.linked)return a.notifications?'Подключён · Уведомления доступны':'Подключён · Нужно открыть Mini App для уведомлений';
  return a.issued?'PIN выдан · Входа ещё нет':'Без привязки · Нужен PIN';
}
function render(){
  const rows=people();
  const content=el('content');
  content.replaceChildren();
  el('message').textContent='';
  dialog.scrollTop=0;
  const a=selected&&rows.find(p=>p.id===selected.id&&p.role===selected.role);
  el('controls').hidden=!!a;
  if(a){
    content.append(button('‹ Вся команда',()=>{selected=null;render();}),
      node('h3',a.name),node('p',a.title+' · '+status(a)));
    const actions=node('div','','btn-row');
    actions.append(button(a.blocked?'Разблокировать и выдать PIN':a.issued||a.linked?'Заменить PIN':'Выдать PIN',()=>update(a,'issue'),'prim'));
    if(a.linked)actions.append(button('Отвязать Telegram',()=>update(a,'unlink')));
    if(!a.blocked)actions.append(button('Заблокировать',()=>update(a,'block'),'red'));
    content.append(actions,node('p','Новый PIN заменяет старый и завершает предыдущий сеанс. После отвязки для входа нужен новый PIN. Блокировка сохраняет карточку сотрудника.','team-help'));
    return;
  }
  el('summary').textContent='Подключены '+rows.filter(a=>a.linked).length+' из '+rows.length+
    ' · С уведомлениями — '+rows.filter(a=>a.notifications).length;
  const query=el('search').value.toLowerCase().trim(),filter=el('filter').value;
  for(const person of rows){
    if(!person.name.toLowerCase().includes(query))continue;
    if(!({all:true,manager:person.role==='manager',linked:person.linked,free:!person.linked&&!person.blocked,
      silent:!person.notifications,blocked:person.blocked})[filter])continue;
    const row=button('',()=>{selected=person;render();},'team-row');
    const info=node('span','');
    info.append(node('b',person.name),node('small',person.title));
    row.append(info,node('span',status(person),person.blocked?'team-stop':person.notifications?'team-ok':''),node('span','›'));
    content.append(row);
  }
  if(!content.children.length)content.append(node('p','Никого не нашли'));
}
async function request(change){
  const current=++generation;
  el('content').replaceChildren();
  el('controls').hidden=true;
  el('message').textContent='Подожди немного…';
  try{
    const data=await changeCalendar({action:'teamAccess',...change});
    if(current!==generation||!dialog.open)return;
    accounts=data.accounts;
    render();
    return data;
  }catch(error){
    if(current!==generation||!dialog.open)return;
    el('message').textContent=error.message;
    el('content').append(button('Обновить список',load));
  }
}
async function update(a,operation){
  const warning={
    block:'Заблокировать доступ и завершить сеанс?',
    unlink:'Отвязать Telegram и отключить старый PIN?',
    issue:a.blocked?'Разблокировать доступ и выдать новый PIN?':'Выдать новый PIN? Старый PIN и сеанс перестанут работать.'
  };
  if(!confirm(a.name+'\n'+warning[operation]))return;
  const result=await request({operation,id:a.id,role:a.role,revision:a.revision||''});
  if(!result)return;
  if(operation!=='issue'){
    el('message').textContent=operation==='block'?'Доступ заблокирован':'Telegram отвязан';
    return;
  }
  if(!/^\d{8}$/.test(result.pin)){
    el('message').textContent='PIN не получен. Повтори выдачу.';
    return;
  }
  const done=button('Готово',render,'prim');
  el('content').replaceChildren(node('h3',a.name),node('p','PIN для входа в Telegram'),
    node('output',result.pin,'team-pin'),node('p','Передай PIN лично. После закрытия посмотреть его снова нельзя.'),done);
  done.focus();
}
function load(){return request({operation:'list'});}
function open(person){
  selected=person;
  el('filter').value='all';
  el('search').value='';
  dialog.showModal();
  load();
}
if(dialog){
  el('open').onclick=()=>open(null);
  el('close').onclick=()=>dialog.close();
  el('reload').onclick=load;
  el('search').oninput=render;
  el('filter').onchange=render;
  window.addEventListener('pagehide',()=>dialog.close());
  dialog.onclose=()=>{
    generation++;
    accounts=[];
    selected=null;
    el('content').replaceChildren();
    el('search').value='';
    el('message').textContent=el('summary').textContent='';
  };
  document.getElementById('tab-admin').addEventListener('click',event=>{
    const b=event.target.closest('[data-access-id]');
    if(b)open({id:b.dataset.accessId,role:b.dataset.accessRole});
  });
}
