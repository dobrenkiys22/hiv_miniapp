import {calendarEvent} from './calendar.mjs';

export function publishEvent(s,event,manager,now){
  const {title,sortKey,time,place='',type,desc='',mode,sheetUrl=''}=event||{};
  if(!['none','internal','sheet'].includes(mode)||typeof sortKey!=='string'||
    typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||
    !(Date.parse(sortKey+'T'+time+':00+03:00')>now)||
    typeof place!=='string'||place.length>120||typeof desc!=='string'||
    (mode==='sheet' && (!sheetUrl||typeof sheetUrl!=='string')))return false;
  const entry=calendarEvent({title,sortKey,type,desc:[time+' МСК',place.trim(),desc.trim()].filter(Boolean).join('\n'),
    label:({corp:'Встреча',training:'Обучение',sport:'Спорт',fun:'Событие'})[type],
    sheetUrl:mode==='sheet'?sheetUrl:'',organizers:[{name:manager.name,handle:''}]});
  if(!entry)return false;
  const calendar=s.calendar??={events:{},birthdays:{}};
  if(calendar.events[entry.id])return false;
  calendar.events[entry.id]={...entry,time,internalSignup:mode==='internal'};
  return Buffer.byteLength(JSON.stringify(calendar))<=91000;
}

export function dutyManagers(managers,schedule,day){
  return managers.filter(m=>['Х','У','Д12','В'].includes(schedule?.[m.id]?.days?.[day]) &&
    !m.vacationDays?.includes(day)).map(m=>m.id);
}
