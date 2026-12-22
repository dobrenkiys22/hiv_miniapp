import {managerMonth} from './manager-month.mjs';
import { taskId } from './task-id.mjs';
import {randomUUID} from 'node:crypto';

// Written with the decision. A failed Telegram delivery must never roll back a shift.
export function notify(s,ids,text,now,requestId,kind){
  const work=s.work??={};
  work.notices=(work.notices||[]).filter(n=>n.until>now&&!(n.kind&&n.sent));
  for(const id of new Set(ids)){
    if(kind==='offer'&&!Object.values(s.links).some(l=>l.id===id&&l.chatId))continue;
    work.notices.push({...(kind?{kind}:{}),key:randomUUID(),id,text,until:now+7*86400000,...(requestId?{requestId}:{})});
  }
}

function telegramMessage(n,chatId,manager){
  const tab=n.kind==='task'||n.kind==='reminder'?'tasks':
    n.kind==='events'?'events':n.kind==='wishes'?'wishes':
    manager&&n.requestId?'home':'sched';
  const labels={tasks:'Открыть задачи',events:'Открыть события',wishes:'Открыть пожелания',home:'Открыть заявки',sched:'Открыть график'};
  const url='https://dobrenkiys22.github.io/hiv_miniapp/?tab='+tab;
  // Telegram counts entity offsets in UTF-16, just like JS. User text stays literal.
  const heading=n.kind==='shift'&&n.text.includes('📅 Завтра')?n.text.indexOf('📅 Завтра'):0;
  const length=n.text.slice(heading).split('\n',1)[0].length;
  return {chat_id:chatId,text:n.text,entities:[{type:'bold',offset:heading,length}],
    reply_markup:{inline_keyboard:[[{text:labels[tab],web_app:{url}}]]}};
}

export function delivery(store,token,request=fetch,clock=Date.now){
  let running;
  async function flush(){
    const s=await store.read();
    const due=(s.work?.notices||[]).filter(n=>!n.sent && n.until>clock() && (!n.retry||n.retry<=clock()));
    if(!due.length)return;
    // Reserve this batch before calling Telegram, including during a rolling deploy.
    for(const n of due)n.retry=clock()+300000;
    if(!await store.save(s))return;
    const results=new Map();
    for(const n of due){
      const link=Object.values(s.links).find(l=>l.id===n.id);
      const person=s.roster.find(a=>a.id===n.id&&a.work&&a.active);
      if(!Number.isSafeInteger(link?.chatId)||!person)continue;
      if(n.kind==='reminder'){
        const person=await store.getDoc('employees/'+n.id);
        const t=person?.data.tasks?.find(t=>taskId(t)===n.taskId);
        if(!t||t.doneAt||t.status==='pending'||t.status==='done'){results.set(n.key,true);continue;}
      }
      if(n.kind==='offer'){
        const r=s.work.requests?.find(r=>r.id===n.requestId&&r.status==='pending');
        if(!r||r.declined?.includes(n.id))continue;
      }else if(n.requestId){
        const r=s.work.requests.find(r=>r.id===n.requestId&&r.status==='review');
        if(!r)continue;
        const [year,month]=r.schedId.split('_');
        const schedule=await store.getDoc('schedules/'+managerMonth({year:+year,month}).key)
          ??await store.getDoc('schedules/'+r.schedId);
        if(!['Х','У','Д12','В'].includes(schedule?.data.managers?.[n.id]?.days?.[r.day]))continue;
      }
      let ok=false;
      try{
        const res=await request('https://api.telegram.org/bot'+token+'/sendMessage',{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
          headers:{'Content-Type':'application/json'},body:JSON.stringify(telegramMessage(n,link.chatId,person.role==='manager'))});
        ok=res.ok && (await res.json()).ok===true;
      }catch{}
      results.set(n.key,ok);
    }
    if(!results.size)return;
    for(let i=0;i<4;i++){
      const state=await store.read();
      for(const n of state.work?.notices||[])if(results.has(n.key)){
        if(results.get(n.key))n.sent=true;
        else {n.attempts=(n.attempts||0)+1;n.retry=clock()+Math.min(3600000,60000*2**n.attempts);}
      }
      state.work.notices=state.work.notices.filter(n=>!n.kind||!n.sent);
      if(await store.save(state))return;
    }
  }
  let again=false;
  return ()=>{
    if(running){again=true;return running;}
    running=(async()=>{do{again=false;await flush();}while(again);})()
      .catch(()=>console.warn('Notification delivery deferred')).finally(()=>{running=null;});
    return running;
  };
}
