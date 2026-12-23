import {when,shiftLabel} from './messages.mjs';
import {managerMonth,months} from './manager-month.mjs';
import {changeTask,taskView} from './tasks.mjs';
import {dutyManagers,publishEvent} from './manager.mjs';
import {notify} from './notify.mjs';
import {randomUUID} from 'node:crypto';
import {eventView,respond} from './responses.mjs';
import {validWish} from './pilot-data.mjs';

const conflict = {error:'conflict'};
const text = v => typeof v==='string' && !/[<>\u0000-\u001f]/.test(v) ? v : '';
export function period(c) {
  const {year,month,periodStart,periodEnd}=c;
  const m=months.indexOf(text(month).toLowerCase());
  if(m<0||![year,periodStart,periodEnd].every(Number.isInteger)||year<2020||year>2100||
    periodStart<1||periodEnd<periodStart||periodEnd>new Date(Date.UTC(year,m+1,0)).getUTCDate())throw Error('Invalid period');
  return {year,month,periodStart,periodEnd,key:year+'_'+month+'_'+periodStart+'-'+periodEnd};
}
const dateOf=(cfg,d)=>Date.UTC(cfg.year,months.indexOf(cfg.month.toLowerCase()),d)-10800000;
function publicCells(raw, people, cfg) {
  const cells={};
  for (const {id} of people) {
    const row=raw[id], days={},zones={};
    for(let d=cfg.periodStart;d<=cfg.periodEnd;d++){
      if (row?.days?.[d]) {
        const shift=text(row.days[d]);
        if (!shift || /['"\\]/.test(shift)) throw Error('Invalid shift');
        days[d]=shift;
      }
      if(row?.zones?.[d])zones[d]=text(row.zones[d]);
    }
    cells[id]={days,zones};
  }
  return cells;
}
export async function workspace(store,s,self,now,cmd={action:'read'}) {
  const account=s.roster.find(a=>a.id===self&&a.active&&a.work===true);
  if(!account)return {error:'denied'};
  const [settings,staff]=await Promise.all([store.getDoc('config/main'),store.staff()]);
  const manager=account.role==='manager';
  const managers=s.roster.filter(a=>a.active&&a.work&&a.role==='manager');
  const people=s.roster.filter(a=>a.role!=='manager'&&a.work===true&&a.active&&Object.hasOwn(staff,a.id)).map(({id})=>{
    const row=staff[id];
    const person={id,name:text(row.name),dept:text(row.dept),sub:text(row.sub)};
    if(!person.name||!/^[-\w]+$/.test(id))throw Error('Invalid profile');
    if(id===self){
      person.vacationDays=(row.vacationDays||[]).filter(Number.isInteger);
      person.maxConsecutive=Number.isInteger(row.maxConsecutive)?row.maxConsecutive:3;
    }
    return person;
  });
  const me=people.find(e=>e.id===self);
  if(!manager&&!me)return {error:'denied'};
  const w=period(settings.data);
  const deadline=settings.data.wishDeadline;
  // The roster is signed off by the owner. Never guess a schedule from a demo period.
  const prior=account.previous && period(account.previous);
  const cfg=prior && dateOf(prior,prior.periodEnd+1)>now && dateOf(w,w.periodStart)>now ? prior : {...w};
  const publication=settings.data.nextPeriod;
  const staffPeriod=publication?.published?period(publication):null;
  const managerPeriod=publication?.manager?.published?managerMonth(publication.manager):null;
  const next=!manager&&staffPeriod&&dateOf(staffPeriod,staffPeriod.periodStart)>now&&staffPeriod.key!==cfg.key?staffPeriod:null;
  const showStaff=dateOf(cfg,cfg.periodStart)<=now||staffPeriod?.key===cfg.key;
  const month=managerMonth(cfg);
  const target=manager?managerMonth(w):w;
  const wishId='wishes/'+target.key+'_'+self;
  const showManagers=dateOf(month,1)<=now||managerPeriod?.key===month.key;
  const upcoming=manager&&managerPeriod&&managerPeriod.iso>month.iso?managerPeriod:null;
  const [schedule,wish,future,monthly,nextMonthly]=await Promise.all([store.getDoc('schedules/'+cfg.key),
    store.getDoc(wishId),next?store.getDoc('schedules/'+next.key):null,
    store.getDoc('schedules/'+month.key),
    upcoming&&upcoming.key!==month.key?store.getDoc('schedules/'+upcoming.key):null]);
  const managerRows=showManagers?(monthly?.data.managers??schedule?.data.managers??{}):{};
  if(showStaff&&!schedule?.data.cells&&!manager)throw Error('Missing published schedule');
  const cells=publicCells(showStaff?schedule?.data.cells||{}:{},people,cfg);
  const rawWish=wish?.data;
  const saved=rawWish?.employeeId===self&&rawWish.period===target.key?{
    offDays:rawWish.offDays,strictDays:rawWish.strictDays,dayComments:rawWish.dayComments,
    dayShifts:rawWish.dayShifts,comment:rawWish.comment}:null;
  const cutoff=typeof deadline==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(deadline)
    ? Date.parse(deadline+'+03:00'):NaN;
  const wishConfig={...target,wishDeadline:new Date(Number.isFinite(cutoff)?cutoff:0).toISOString()};
  if(future?.data.cells)cfg.nextPeriod={...next,published:true};
  const nextCells=cfg.nextPeriod&&!manager?publicCells(future.data.cells,[me],next):null;

  const available=(id,d)=>!(staff[id]?.vacationDays||[]).includes(d);
  const shift=(id,d)=>cells[id]?.days[d]||'off';
  const runner=id=>staff[id]?.dept?.toLowerCase().includes('ран');
  function eligible(r,id) {
    return id!==r.fromEmployeeId && !!cells[id] && !!cells[r.fromEmployeeId] &&
      runner(id)===runner(r.fromEmployeeId)&&available(id,r.day)&&available(r.fromEmployeeId,r.day)&&
      shift(r.fromEmployeeId,r.day)===r.fromShift&&
      (r.type==='give'?shift(id,r.day)==='off':r.toEmployeeId===id&&shift(id,r.day)===r.toShift);
  }
  const duty=d=>dutyManagers(managers,managerRows,d);
  const reviewable=r=>r.status==='review'&&eligible(r,r.toEmployeeId);
  const participants=r=>[r.fromEmployeeId,r.toEmployeeId];
  const requests=(schedule?.data.cells ? s.work?.requests||[] : []).filter(r=>r.schedId===cfg.key&&dateOf(cfg,r.day+1)>now&&
    (r.status==='review'?reviewable(r):people.some(a=>eligible(r,a.id)&&!r.declined?.includes(a.id))));
  const pending=requests.filter(reviewable);
  const view=()=>({pilot:{work:true,self,config:cfg,wishConfig,employees:people,cells,nextCells,wish:saved,
    tasks:people.filter(p=>manager||p.id===self).flatMap(p=>taskView(staff[p.id].tasks,manager?self:null,p.id,p.name)),
    events:eventView(s,self,now),birthdays:Object.values(s.calendar?.birthdays||{}),
    ...(manager?{manager:true,managers:managers.map(({id,name})=>({id,name})),
      managerCells:publicCells(managerRows,managers,month),
      ...(nextMonthly?.data.managers?.[self]?{upcomingManager:{month:upcoming,
        row:publicCells(nextMonthly.data.managers,[account],upcoming)[self]}}:{})}:{}),
    notices:(s.work?.notices||[]).filter(n=>n.id===self&&n.until>now&&!n.requestId&&!n.kind).slice(-5).map(n=>n.text),
    staffedDays:Array.from({length:cfg.periodEnd-cfg.periodStart+1},(_,i)=>cfg.periodStart+i).filter(d=>duty(d).length),
    awaiting:manager?[]:pending.filter(r=>participants(r).includes(self)).map(r=>r.day),
    requests:manager?pending.filter(r=>duty(r.day).includes(self)):
      requests.filter(r=>r.status==='pending'&&eligible(r,self)&&!r.declined?.includes(self)).map(({declined,...r})=>r)}});
  if(cmd.action==='read')return view();
  if(cmd.period!==cfg.key)return conflict;
  const writes=[];
  if(['assignTask','submitTask','confirmTask','returnTask'].includes(cmd.action)){
    const write=await changeTask(store,s,account,people,cmd,now);
    if(!write)return conflict;
    writes.push(write);
  }else if(manager&&cmd.action!=='wish'){
    if(cmd.action==='createEvent'){
      if(!publishEvent(s,cmd.event,account,now))return conflict;
    }else{
      const r=pending.find(x=>x.id===cmd.id);
      if(!r||!duty(r.day).includes(self)||!['approve','reject'].includes(cmd.action))return conflict;
      const d=r.day, raw=schedule.data.cells;
      const approved=cmd.action==='approve';
      const ids=participants(r);
      if(approved){
        const from=raw[r.fromEmployeeId],to=raw[r.toEmployeeId]??={};
        for(const field of ['days','zones']){
          const a=from[field]??={}, b=to[field]??={};
          const old=a[d];
          if(r.type==='swap'&&b[d]&&b[d]!=='off')a[d]=b[d];else delete a[d];
          if(old)b[d]=old;else delete b[d];
        }
        writes.push({path:'schedules/'+cfg.key,version:schedule.version,data:{cells:raw},mask:['cells']});
      }
      s.work.requests=requests.filter(x=>x!==r&&(!approved||x.day!==d||!participants(x).some(id=>ids.includes(id))));
      s.work.notices=(s.work.notices||[]).filter(n=>n.requestId!==r.id);
      for(const id of ids){
        const after=raw[id]?.days?.[d];
        notify(s,[id],approved
          ? '✅ Замена согласована!\n\nМенеджер подтвердил замену на '+when(cfg,d)+'.\nТеперь у тебя '+shiftLabel(after||'off')+'.\n\nСпасибо за взаимовыручку ❤️'
          : '❌ Замена отклонена\n\nМенеджер не согласовал замену на '+when(cfg,d)+'. Твой график остаётся прежним.',now);
      }
    }
  }else if(cmd.action==='wish'){
    const author=manager?{name:account.name,dept:'Менеджеры',sub:'Менеджеры',maxConsecutive:3}:me;
    const v=cmd.wish;
    if(!Number.isFinite(cutoff)||now>=cutoff||v?.period!==target.key||!validWish(v,target))return conflict;
    const {offDays,strictDays,dayComments,dayShifts,comment}=v;
    if(manager&&(Object.keys(dayComments).length||Object.keys(dayShifts).length))return conflict;
    const off=new Set([...offDays,...strictDays]);
    if(off.size!==offDays.length+strictDays.length||[...off].some(d=>!available(self,d))||
       Object.keys(dayComments).some(d=>!strictDays.includes(+d)))return conflict;
    let n=0;
    for(let d=target.periodStart;d<=target.periodEnd;d++){
      n=off.has(d)?n+1:0;
      if(n>author.maxConsecutive)return conflict;
    }
    writes.push({path:wishId,version:wish?.version,data:{employeeId:self,period:target.key,name:author.name,dept:author.dept,sub:author.sub,
      offDays,strictDays,dayComments,dayShifts,comment,shiftGroups:[],submittedAt:new Date(now).toISOString()}});
  }else if(cmd.action==='feedback'){
    if(typeof cmd.text!=='string'||!cmd.text.trim()||cmd.text.length>2000||/[<>]/.test(cmd.text))return conflict;
    writes.push({path:'anonymousFeedback/'+randomUUID(),data:{text:cmd.text.trim(),submittedAt:new Date(now).toISOString(),replied:false}});
  }else if(cmd.action==='eventResponse'){
    if(!respond(s,self,cmd,now))return conflict;
  }else if(['swap','give'].includes(cmd.action)){
    const d=cmd.day, other=cmd.action==='swap'?people.find(a=>a.id===cmd.to):null;
    if(!Number.isInteger(d)||d<cfg.periodStart||d>cfg.periodEnd||dateOf(cfg,d+1)<=now||
      shift(self,d)==='off'||!available(self,d)||requests.some(r=>r.day===d&&r.fromEmployeeId===self))return conflict;
    if(!duty(d).length)return {error:'no_manager'};
    if(pending.some(r=>r.day===d&&participants(r).some(id=>id===self||id===other?.id)))return conflict;
    const r={id:randomUUID(),day:d,type:cmd.action,status:'pending',schedId:cfg.key,
      fromEmployeeId:self,fromEmployeeName:me.name,fromShift:shift(self,d),
      toEmployeeId:other?.id||null,toEmployeeName:other?.name||null,toShift:other?shift(other.id,d):null};
    if(cmd.action==='swap'&&(!other||r.toShift==='off'))return conflict;
    if(!people.some(a=>eligible(r,a.id)))return conflict;
    requests.push(r);
    s.work={...s.work,requests};
    const recipients=people.filter(p=>eligible(r,p.id)).map(p=>p.id);
    notify(s,recipients,(other?'🔄 Предложение обменяться сменами':'🙌 Можно взять смену')+
      '\n\n'+me.name+(other?' предлагает обмен на ':' отдаёт смену на ')+when(cfg,d)+'.\n'+
      (other?'Твоя смена — '+r.toShift+' → '+r.fromShift:'🕒 '+shiftLabel(r.fromShift))+
      '\n\nЕсли тебе удобно, открой график и ответь на предложение.',now,r.id,'offer');
  }else if(['accepted','declined'].includes(cmd.action)){
    const r=requests.find(r=>r.id===cmd.id&&r.status==='pending'&&eligible(r,self)&&!r.declined?.includes(self));
    if(!r)return conflict;
    if(cmd.action==='accepted'){
      const ids=duty(r.day);
      if(!ids.length)return {error:'no_manager'};
      if(pending.some(x=>x.day===r.day&&participants(x).some(id=>id===self||id===r.fromEmployeeId)))return conflict;
      s.work.notices=(s.work.notices||[]).filter(n=>n.requestId!==r.id);
      Object.assign(r,{status:'review',toEmployeeId:self,toEmployeeName:me.name,toShift:shift(self,r.day)});
      delete r.declined;
      notify(s,ids,'🔄 Нужна твоя помощь с заменой\n\n📅 '+when(cfg,r.day)+'\n'+r.fromEmployeeName+' ('+r.fromShift+') и '+me.name+
        ' ('+(r.type==='give'?'выходной':r.toShift)+') договорились о замене.\n\nПроверь заявку в HiV.',now,r.id);
      notify(s,[r.fromEmployeeId],'🤝 Есть согласие на '+(r.type==='give'?'замену':'обмен')+'!\n\n'+me.name+
        (r.type==='give'?' берёт твою смену на ':' подтверждает обмен на ')+when(cfg,r.day)+
        '.\n\nОсталось дождаться решения менеджера. Пока график без изменений.',now,r.id,'waiting');
    }else if(r.type==='swap'){
      s.work.requests=requests.filter(x=>x!==r);
      s.work.notices=(s.work.notices||[]).filter(n=>n.requestId!==r.id);
      notify(s,[r.fromEmployeeId],'💬 Обмен не получился\n\n'+me.name+' не сможет поменяться сменами '+when(cfg,r.day)+'.\n\nМожешь предложить обмен кому-то ещё ❤️',now);
    }
    else (r.declined??=[]).push(self);
  }else return conflict;
  // A rejection also requires the manager to still be on duty at commit time.
  if(cmd.action==='reject')
    writes.push({path:'schedules/'+cfg.key,version:schedule.version,data:{cells:schedule.data.cells},mask:['cells']});
  const dutyCheck=['approve','reject'].includes(cmd.action)?{path:'schedules/'+month.key,version:monthly?.version}:null;
  if(!await store.commitWork(s,writes,dutyCheck))return conflict;
  return workspace(store,s,self,now);
}
