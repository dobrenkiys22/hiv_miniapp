import {taskId} from './task-id.mjs';
import {randomUUID} from 'node:crypto';
import {notify} from './notify.mjs';

export const moscowDay=now=>new Date(now+10800000).toISOString().slice(0,10);
export const shortDate=date=>date.split('-').reverse().join('.');
const safe=(v,n)=>typeof v==='string'&&v.length<=n&&!/[<>\u0000]/.test(v);
export function taskView(rows,manager,employeeId,employeeName){
  return (rows||[]).filter(t=>!manager||t.managerId===manager).map(t=>({
    id:taskId(t),employeeId,employeeName,title:t.title,desc:t.desc||'',deadline:t.deadline||'',
    status:t.doneAt?'done':t.status==='pending'?'pending':'active',assignedBy:t.assignedBy||'Администратор'
  }));
}
export async function changeTask(store,s,account,people,cmd,now){
  const manager=account.role==='manager';
  const emp=people.find(p=>p.id===(manager?cmd.employeeId:account.id));
  if(!emp)return;
  const path='employees/'+emp.id;
  const doc=await store.getDoc(path);
  if(!doc?.version)return;
  const tasks=doc.data.tasks||[];
  if(!Array.isArray(tasks))return;
  s.work??={};
  if(cmd.action==='assignTask'){
    const {title,desc='',deadline}=cmd;
    if(!manager||!safe(title,80)||!title.trim()||!safe(desc,300)||typeof deadline!=='string'||
      !/^20\d\d-\d\d-\d\d$/.test(deadline)||!Number.isFinite(Date.parse(deadline))||
      moscowDay(Date.parse(deadline))!==deadline||deadline<moscowDay(now)||tasks.length>=200||
      tasks.some(t=>!t.doneAt&&t.title===title.trim()&&t.deadline===deadline&&t.managerId===account.id))return;
    tasks.push({id:randomUUID(),title:title.trim(),desc:desc.trim(),deadline,managerId:account.id,
      assignedBy:account.name,givenAt:new Date(now).toISOString(),status:'active'});
    notify(s,[emp.id],'📋 У тебя новая задача!\n\n'+title.trim()+'\n\n👤 От кого — '+account.name+'\n📅 Дедлайн — '+shortDate(deadline)+'\n\nКогда всё будет готово, отправь задачу на проверку 🙌',now,null,'task');
  }else{
    const found=tasks.filter(t=>taskId(t)===cmd.id);
    const t=found[0];
    if(found.length!==1||t.doneAt)return;
    const pending=t.status==='pending';
    if(cmd.action==='submitTask'&&!manager&&!pending){
      t.status='pending';
      if(t.managerId)notify(s,[t.managerId],'🔎 Можно проверить задачу\n\n'+t.title+'\n\n👤 Исполнитель — '+emp.name,now,null,'task');
    }else if(manager&&t.managerId===account.id&&pending&&['confirmTask','returnTask'].includes(cmd.action)){
      const done=cmd.action==='confirmTask';
      t.status=done?'done':'active';
      if(done)t.doneAt=shortDate(moscowDay(now));
      notify(s,[emp.id],(done?'✅ Задача принята!':'🔄 Задача вернулась на доработку')+'\n\n'+t.title+(done?'\n\nСпасибо за работу ❤️':'\n\nУточни детали у менеджера и отправь задачу ещё раз 🙌'),now,null,'task');
    }else return;
    s.work.notices=(s.work.notices||[]).filter(n=>n.taskId!==cmd.id);
  }
  return {path,version:doc.version,data:{tasks},mask:['tasks']};
}
