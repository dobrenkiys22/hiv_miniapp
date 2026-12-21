import { db } from '../../services/firebase.js';

const labels={active:'В работе',pending:'На проверке',late:'Просрочены',done:'Готово'};
const day=now=>new Date(now+10800000).toISOString().slice(0,10);
const chosen=new WeakMap();
function part(tag,cls,text){
  const node=document.createElement(tag);
  node.className=cls;
  node.textContent=text;
  return node;
}
function category(task,today){
  if(task.status==='done'||task.status==='pending')return task.status;
  return task.deadline&&task.deadline<today?'late':'active';
}
export function taskBoard(container,tasks,manager=false,focus){
  const now=Date.now(),today=day(now);
  const groups={active:[],pending:[],late:[],done:[]};
  for(const t of tasks)groups[category(t,today)].push(t);
  const order=Object.keys(labels);
  const current=focus||chosen.get(container)||order.find(k=>groups[k].length)||'active';
  if(focus)chosen.set(container,focus);
  const filters=part('div','task-filters','');
  filters.setAttribute('role','group');
  filters.setAttribute('aria-label','Статус задач');
  container.replaceChildren(filters);
  container.classList.add('task-board');
  for(const key of order){
    const button=part('button','task-filter',labels[key]);
    button.dataset.state=key;
    button.setAttribute('aria-pressed',String(key===current));
    button.append(part('span','',groups[key].length));
    button.onclick=()=>{
      chosen.set(container,key);
      taskBoard(container,tasks,manager);
    };
    filters.append(button);
  }
  const visible=groups[current];
  if(!visible.length)container.append(part('div','task-empty',tasks.length?'В этой категории пока нет задач':'Здесь появятся назначенные задачи'));
  for(const t of visible.sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999'))){
    const card=part('article','card task-card','');
    card.dataset.state=current;
    const person=manager?t.employeeName:'От кого · '+t.assignedBy;
    card.append(part('div','task-person',person),part('strong','',t.title));
    if(t.desc)card.append(part('p','',t.desc));
    const date=t.deadline;
    const relative=date===today?'Сегодня':date===day(now+86400000)?'Завтра':'';
    const due=date?date.split('-').reverse().join('.'):'Без срока';
    card.append(part('div','task-date',date?'Дедлайн · '+due+(relative?' · '+relative:''):due));
    const actions=part('div','task-actions','');
    const status=part('p','task-result','');
    status.setAttribute('role','status');
    function action(text,name){
      const button=part('button','',text);
      button.onclick=async()=>{
        for(const b of actions.children)b.disabled=true;
        const next=name==='submitTask'?'pending':name==='confirmTask'?'done':category({...t,status:'active'},today);
        try{
          await db.task({action:name,id:t.id,employeeId:t.employeeId});
          chosen.set(container,next);
          taskBoard(container,db.tasks,manager,next);
        }catch{
          status.textContent='Не удалось подтвердить изменение. Проверь актуальность задачи и соединение.';
          for(const b of actions.children)b.disabled=false;
        }
      };
      actions.append(button);
    }
    if(manager&&current==='pending'){
      action('Вернуть','returnTask');
      action('Принять','confirmTask');
    }else if(!manager&&['active','late'].includes(current))action('Отправить на проверку','submitTask');
    if(actions.children.length)card.append(actions,status);
    container.append(card);
  }
}
