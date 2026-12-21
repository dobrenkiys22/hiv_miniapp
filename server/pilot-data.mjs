import {eventView,respond} from './responses.mjs';
import { randomUUID } from 'node:crypto';
export function demoPeriod(now) {
  const d = new Date(now + 3*3600000);
  const year=d.getUTCFullYear(), idx=d.getUTCMonth();
  const month=['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'][idx];
  const periodStart = d.getUTCDate() <= 15 ? 1 : 16;
  const periodEnd = periodStart === 1 ? 15 : new Date(Date.UTC(year,idx+1,0)).getUTCDate();
  const key = [year,month,periodStart+'-'+periodEnd].join('_');
  return {year,month,periodStart,periodEnd,key};
}

function rows(s) {
  return s.roster.filter(x=>x.active&&!x.work).map(x=>({id:x.id,name:x.name,dept:'Зал',sub:'Офики',vacationDays:[]}));
}
function cells(s, cfg) {
  const result={};
  for (const [i,person] of rows(s).entries()) {
    const days={};
    for (let d=cfg.periodStart;d<=cfg.periodEnd;d++) {
      const slot=(d-cfg.periodStart)%3;
      days[d]=s.demo.cells?.[person.id]?.days?.[d] || (i===0?['У','В','off']:['В','off','У'])[slot];
    }
    result[person.id]={days,zones:{}};
  }
  return result;
}
export function view(s,self,now) {
  const config=demoPeriod(now);
  if (s.demo.key!==config.key) s.demo={key:config.key};
  return {self,config,birthdays:Object.values(s.calendar?.birthdays||{}),events:eventView(s,self,now),employees:rows(s),cells:cells(s,config),
    requests:(s.demo.requests||[]).filter(r=>r.toEmployeeId===self),
    wish:s.demo.wishes?.[self]||null};
}

export function validWish(w,config) {
  const day=d=>Number.isInteger(d)&&d>=config.periodStart&&d<=config.periodEnd;
  const validDays=a=>Array.isArray(a)&&a.length<=31&&a.every(day)&&new Set(a).size===a.length;
  const validMap=(map,test)=>map && typeof map==='object' && !Array.isArray(map) &&
    Object.entries(map).every(([k,v])=>String(+k)===k && day(+k)&&test(v));
  const text=t=>typeof t==='string' && t.length<=500 && !/[<>]/.test(t);
  return w && text(w.comment) && validDays(w.offDays) && validDays(w.strictDays) &&
    validMap(w.dayComments,text) && validMap(w.dayShifts,v=>['У','Д12','В','У-Д12','Д12-В','Любая',''].includes(v));
}

// No document paths, employee names, initiating identity or replacement grids from clients.
export function mutate(s,self,cmd,now) {
  const current=view(s,self,now);
  const {config,employees,cells}=current;
  if (cmd.period!==config.key) return false;
  if (cmd.action==='eventResponse') return respond(s,self,cmd,now);
  if (cmd.action==='wish') {
    const w=cmd.wish;
    if (!validWish(w,config)) return false;
    const {offDays,strictDays,dayShifts,dayComments,comment}=w;
    s.demo.wishes??={};
    s.demo.wishes[self]={offDays,strictDays,dayShifts,dayComments,comment,period:config.key,employeeId:self,
      submittedAt:new Date(now).toISOString()};
    return true;
  }
  const requests=s.demo.requests??=[];
  if (['swap','give'].includes(cmd.action)) {
    const day=cmd.day;
    const from=employees.find(e=>e.id===self), to=employees.find(e=>e.id!==self);
    if (!from||!to||!Number.isInteger(day)||day<config.periodStart||day>config.periodEnd||
        requests.some(r=>r.day===day)|| (cmd.action==='swap'&&cmd.to!==to.id)) return false;
    const fromShift=cells[self].days[day], toShift=cells[to.id].days[day];
    if(fromShift==='off'||(cmd.action==='give')!==(toShift==='off'))return false;
    requests.push({id:randomUUID(),type:cmd.action,status:'pending',schedId:config.key,day,
      fromEmployeeId:self,fromEmployeeName:from.name,fromShift,
      toEmployeeId:to.id,toEmployeeName:to.name,toShift});
    return true;
  }
  const index=requests.findIndex(r=>r.id===cmd.id&&r.toEmployeeId===self);
  if (index<0 || !['accepted','declined'].includes(cmd.action)) return false;
  const r=requests[index];
  if (cmd.action==='accepted') {
    if(cells[r.fromEmployeeId]?.days[r.day]!==r.fromShift||cells[self]?.days[r.day]!==r.toShift)return false;
    cells[self].days[r.day]=r.fromShift;
    cells[r.fromEmployeeId].days[r.day]=r.toShift;
    s.demo.cells=cells;
  }
  requests.splice(index,1);
  return true;
}
