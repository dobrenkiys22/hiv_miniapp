import {range,dateLabel,eventLine,attending} from './messages.mjs';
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
  const label=shift==='Х'?'🕒 Весь день':shift==='У'?'☀️ Утренняя смена':shift==='Д12'?'🌤 Дневная смена · Д12':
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
  const cutoff=Date.parse(cfg.wishDeadline+'+03:00');
  const open=cutoff>now?period(cfg).key:'';
  const deadline=open?dateLabel(cfg.wishDeadline)+' в '+cfg.wishDeadline.slice(11,16)+' МСК':'';
  let publication=null;
  if(cfg.nextPeriod?.published){
    try { publication=period(cfg.nextPeriod); }
    catch { console.warn('Invalid next schedule period'); }
  }
  const published=publication?.key||'';
  const managerPublication=cfg.nextPeriod?.manager?.published?managerMonth(cfg.nextPeriod.manager):null;
  const birthdayTime=new Date(now+10800000).getUTCHours()>=10;
  const next={events:events.map(e=>e.id).sort(),open,evening:old?.evening||''};
  next.published=published;
  next.managerPublished=managerPublication?.key||'';
  next.wishReminder=old?.wishReminder||'';
  next.birthdayDay=old?.birthdayDay||'';
  next.deadline=open?cfg.wishDeadline:'';
  // Don't backfill a deadline that was already less than a day away at rollout.
  if(old?.deadline===undefined && open && cutoff-now<=day)next.wishReminder=open+'|'+cfg.wishDeadline;
  // First run only establishes the baseline. Do not announce historical events.
  if(!old&&evening)next.evening=today;
  if(old){
    const fresh=events.filter(e=>!old.events.includes(e.id));
    if(fresh.length)notify(s,audience.map(a=>a.id),(fresh.length===1?'🎉 Новое событие в HiV!':'🎉 Новые события в HiV!')+'\n\n'+
      fresh.slice(0,5).map(e=>e.title+'\n'+eventLine(e)).join('\n\n')+
      (fresh.length>5?'\nЕщё '+(fresh.length-5)+' в календаре.':'')+'\n\nЗагляни в события, там все подробности ❤️',now,null,'events');
    for(const [target,manager] of [[publication,false],[managerPublication,true]]){
      const field=manager?'managerPublished':'published';
      if(!target||old[field]===target.key||(!manager&&old[field]===undefined))continue;
      const schedule=(await store.getDoc('schedules/'+target.key))?.data;
      const rows=manager?schedule?.managers:schedule?.cells;
      if(!Object.values(rows||{}).some(row=>Object.entries(row.days||{}).some(
        ([d,v])=>d>=target.periodStart&&d<=target.periodEnd&&v&&v!=='off'))){
        next[field]='';
        continue;
      }
      const until=Date.parse(managerMonth(target).iso+'-'+String(target.periodEnd).padStart(2,'0')+'T00:00:00+03:00')+day;
      if(until>now)notify(s,audience.filter(a=>(a.role==='manager')===manager).map(a=>a.id),
        '📅 График готов и опубликован!\n\n🗓 '+range(target)+'\n\nТвои смены уже доступны в приложении. Загляни в график и планируй свои выходные ❤️',now,null,'schedule',{published:target.key,until:Math.min(now+7*day,until)});
    }
    if(birthdayTime && next.birthdayDay!==today){
      next.birthdayDay=today;
      const date=shortDate(today).slice(0,5);
      const birthdays=Object.entries(s.calendar?.birthdays||{}).filter(([id,b])=>
        b.date===date && b.name && !work.revoked?.includes(id) && !s.roster.some(a=>a.id===id&&!a.active));
      const until=Date.parse(moscowDay(now+day)+'T00:00:00+03:00');
      for(const person of audience){
        const own=birthdays.find(([id])=>id===person.id);
        if(own)notify(s,[person.id],'🎂 '+own[1].name+', с днём рождения!\n\nПусть за столом всегда собираются любимые люди, а в графике находится время на мечты. Рады, что ты с нами!\n\nОбнимаем, твоя команда HiV ❤️',now,null,'congratulations',{until});
        const names=birthdays.filter(([id])=>id!==person.id).map(([,b])=>b.name);
        if(names.length)notify(s,[person.id],'🎈 Сегодня '+names.join(', ')+(names.length===1?' отмечает':' отмечают')+
          ' день рождения!\n\nДавай поздравим '+(names.length===1?'вместе':'именинников')+'! Пара тёплых слов сделает этот день ещё приятнее ❤️',now,null,'birthday',{until});
      }
    }
    const reminderKey=open+'|'+cfg.wishDeadline;
    if(open && cutoff-now<=day && next.wishReminder!==reminderKey){
      next.wishReminder=reminderKey;
      // A newly opened short window already has its own announcement.
      if(old.open===open && (old.deadline===cfg.wishDeadline || Date.parse(old.deadline+'+03:00')-now>day)){
        for(const a of audience){
          const target=a.role==='manager'?managerMonth(cfg):cfg;
          const wishPath='wishes/'+(a.role==='manager'?target.key:open)+'_'+a.id;
          notify(s,[a.id],'⏰ Ещё можно выбрать выходные!\n\n📅 '+range(target)+'\nСбор пожеланий закончится '+deadline+
            '.\n\nЕсли есть важные даты, отметь их в HiV и подтверди пожелания ❤️',now,null,'wishReminder',{wishPath,until:cutoff,reminderKey});
        }
      }
    }
    if(old.open!==open){
      for(const manager of [false,true]){
        const recipients=audience.filter(a=>(a.role==='manager')===manager);
        if(!recipients.length)continue;
        const target=manager?managerMonth(cfg):cfg;
        const label=open?'📝 Выбираем выходные!\n\n📅 '+range(target)+'\n⏰ Ждём пожелания до '+deadline+
          '.\n\nОтметь важные даты и подтверди свой выбор в HiV ❤️':'✅ Сбор пожеланий закрыт\n\nСпасибо за ответы! Теперь команда составляет график. Как только он будет готов, загляни в HiV ❤️';
        notify(s,recipients.map(a=>a.id),label,now,null,open?'wishes':'wishesClosed',open?{until:cutoff}:{});
      }
    }
    if(evening&&next.evening!==today){
      const tomorrow=moscowDay(now+day),week=moscowDay(now+7*day);
      const schedulePeriod=[publication,covers(cfg,today)&&cfg,roster.find(a=>a.previous)?.previous].find(c=>covers(c,tomorrow));
      const schedule=schedulePeriod?(await store.getDoc('schedules/'+period(schedulePeriod).key))?.data:null;
      const monthly=await store.getDoc('schedules/managers_'+tomorrow.slice(0,7));
      const showManagers=tomorrow.slice(0,7)===today.slice(0,7)||covers(managerPublication,tomorrow);
      const managerRows=showManagers?(monthly?.data.managers??schedule?.managers):null;
      const staff=await store.staff();
      const d=Number(tomorrow.slice(-2));
      const until=Date.parse(tomorrow+'T00:00:00+03:00');
      for(const event of events.filter(e=>e.sortKey===tomorrow)){
        const ids=audience.filter(a=>attending(s,event.id,a.id)).map(a=>a.id);
        if(ids.length)notify(s,ids,'🎟 Завтра встречаемся!\n\n'+event.title+'\n'+eventLine(event)+
          '\n\nТы в списке участников. До встречи ❤️',now,null,'eventReminder',{eventId:event.id,until});
      }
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
          notify(s,[id],(t.deadline===tomorrow?'🔔 Завтра дедлайн':'⏳ До дедлайна 7 дней')+'\n\n'+t.title+'\n📅 '+dateLabel(t.deadline)+'\n\nКогда всё будет готово, отправь задачу на проверку 🙌',now,null,'reminder');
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
