import {managerMonth} from './manager-month.mjs';
import {period} from './workspace.mjs';
import {taskId} from './task-id.mjs';
import {moscowDay,shortDate} from './tasks.mjs';
import {notify} from './notify.mjs';

const day=86400000;
function shiftMessage(person,iso,rawShift,zone){
  const [shift,inlineZone]=String(rawShift).split('/');
  const name=person.name?.trim();
  const day=new Date(iso);
  const date=day.toLocaleDateString('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'})+', '+
    day.toLocaleDateString('ru-RU',{weekday:'long',timeZone:'UTC'});
  const label=shift==='У'?'☀️ Утренняя смена':shift==='Д12'?'🌤 Дневная смена · Д12':
    /^В(15|16|18)?$/.test(shift)?'🌙 Вечерняя смена'+(shift==='В'?'':' · '+shift):'🕒 Смена · '+shift;
  const place=String(zone||'').trim()||inlineZone?.trim();
  return [
    name?'👋 Привет, '+name+'!':'👋 Привет!',
    '📅 Завтра у тебя смена',
    [date,label,...(place?['📍 Зона — '+place]:[])].join('\n'),
    'До встречи в HiV ❤️'
  ].join('\n\n');
}

function covers(cfg,iso){
  if(!cfg)return false;
  const d=new Date(iso);
  return cfg.year===d.getUTCFullYear()&&cfg.month.toLowerCase()===d.toLocaleString('ru',{month:'long',timeZone:'UTC'}).toLowerCase()
    &&cfg.periodStart<=d.getUTCDate()&&cfg.periodEnd>=d.getUTCDate();
}

export async function plan(store,s,now){
  const cfg=(await store.getDoc('config/main')).data;
  const work=s.work??={};
  const old=work.timeline;
  const today=moscowDay(now);
  const evening=new Date(now+10800000).getUTCHours()>=18;
  const roster=s.roster.filter(a=>a.work&&a.active);
  const audience=roster.filter(a=>Object.values(s.links).some(l=>l.id===a.id&&l.chatId));
  const events=Object.values(s.calendar?.events||{}).filter(e=>!e.past&&(e.endKey||e.sortKey)>=today);
  const open=Date.parse(cfg.wishDeadline+'+03:00')>now?period(cfg).key:'';
  const next={events:events.map(e=>e.id).sort(),open,evening:old?.evening||''};
  // First run only establishes the baseline. Do not announce historical events.
  if(!old&&evening)next.evening=today;
  if(old){
    const fresh=events.filter(e=>!old.events.includes(e.id));
    if(fresh.length)notify(s,audience.map(a=>a.id),'🎉 Новые события в HiV\n'+fresh.slice(0,5).map(e=>
      shortDate(e.sortKey)+(e.time?' · '+e.time:'')+' · '+e.title).join('\n')+
      (fresh.length>5?'\nЕщё '+(fresh.length-5)+' в календаре.':''),now,null,'events');
    if(old.open!==open){
      for(const manager of [false,true]){
        const recipients=audience.filter(a=>(a.role==='manager')===manager);
        if(!recipients.length)continue;
        const range=manager?managerMonth(cfg):cfg;
        const label=open?'📝 Открыт сбор пожеланий на '+cfg.month+' · '+range.periodStart+'–'+range.periodEnd+
          '. До '+shortDate(cfg.wishDeadline.slice(0,10))+' в '+cfg.wishDeadline.slice(11,16)+' МСК.':'✅ Сбор пожеланий закрыт.';
        notify(s,recipients.map(a=>a.id),label,now,null,open?'wishes':'wishesClosed');
      }
    }
    if(evening&&next.evening!==today){
      const tomorrow=moscowDay(now+day),week=moscowDay(now+7*day);
      const schedulePeriod=[cfg,cfg.nextPeriod?.published&&cfg.nextPeriod,roster.find(a=>a.previous)?.previous].find(c=>covers(c,tomorrow));
      const schedule=schedulePeriod?(await store.getDoc('schedules/'+period(schedulePeriod).key))?.data:null;
      const monthly=await store.getDoc('schedules/managers_'+tomorrow.slice(0,7));
      const managerRows=monthly?.data.managers??schedule?.managers;
      const staff=await store.staff();
      const d=Number(tomorrow.slice(-2));
      const until=Date.parse(tomorrow+'T00:00:00+03:00');
      for(const person of audience){
        const id=person.id,manager=person.role==='manager';
        if(!manager&&!staff[id])continue;
        const row=(manager?managerRows:schedule?.cells)?.[id];
        const shift=row?.days?.[d];
        if(shift&&shift!=='off'&&!(manager?person:staff[id]).vacationDays?.includes(d)){
          notify(s,[id],shiftMessage(manager?person:staff[id],tomorrow,shift,row.zones?.[d]),now,null,'shift');
          work.notices.at(-1).until=until;
        }
        if(manager)continue;
        for(const t of staff[id].tasks||[]){
          if(t.doneAt||['pending','done'].includes(t.status)||![tomorrow,week].includes(t.deadline))continue;
          notify(s,[id],(t.deadline===tomorrow?'🔔 Завтра дедлайн':'⏳ До дедлайна 7 дней')+' · '+shortDate(t.deadline)+'\n'+t.title,now,null,'reminder');
          Object.assign(work.notices.at(-1),{taskId:taskId(t),until});
        }
      }
      next.evening=today;
    }
  }
  work.timeline=next;
  return JSON.stringify(old)!==JSON.stringify(next);
}

export function planner(store,deliver,clock=Date.now){
  let pending;
  async function run(){
    for(let i=0;i<4;i++){
      const s=await store.read();
      if(!await plan(store,s,clock())||await store.save(s))break;
    }
    await deliver();
  }
  return ()=>pending??=run().catch(()=>console.warn('Reminder check deferred')).finally(()=>{pending=null;});
}
