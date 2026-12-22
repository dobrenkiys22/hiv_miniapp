import {manageAccess} from './team-access.mjs';
import {notify} from './notify.mjs';
import {attending,eventLine} from './messages.mjs';
import {participants} from './participants.mjs';
import {ownerReport} from './responses.mjs';
import {announcement,linkRegistration,sheetLink,readSheet} from './registration.mjs';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';

const iso = (year,month,day)=>{
  const d=new Date(Date.UTC(year,month-1,day));
  return d.getUTCMonth()===month-1 && d.getUTCDate()===day ? d.toISOString().slice(0,10) : null;
};
const months='янв фев мар апр май июн июл авг сен окт ноя дек'.split(' ');
export function parseEvents(text,stamp){
  if(typeof text!=='string'||!Number.isSafeInteger(stamp))return [];
  const sent=new Date(stamp*1000+10800000);
  const explicit=text.match(/^\s*\/events(?:@\w+)?\s+/i);
  const lines=text.slice(explicit?.[0].length||0).split(/\r?\n/);
  const year=lines[0].match(/\b(20\d\d)\b/)?.[1];
  const result=new Map();
  for(const line of lines){
    const m=line.match(/^\s*(?:[•🔸📅▫️-]\s*)*(\d{1,2})\.(\d{1,2})(?:\.(20\d\d))?(?:\s*[-–—]\s*(\d{1,2})\.(\d{1,2}))?\s+(.+?)\s*$/u);
    if(!m)continue;
    // A follow-up registration announcement with times and a link is not a second list.
    if(!explicit && /^в\s+\d\d?[.:]\d\d/i.test(m[6]) && /https?:\/\//i.test(text))continue;
    const [,d,mo,y,end,em,raw]=m;
    const organizers=Array.from(raw.matchAll(/@([a-zA-Z0-9_]{3,32})/g),m=>({name:m[1],handle:m[1]}));
    const title=raw.replace(/@[a-zA-Z0-9_]+/g,'').trim().replace(/^[-–—]\s*/,'').trim();
    if(!title||title.length>180||/[<>"'\\&]|https?:|@/i.test(title))continue;
    const startYear=Number(y||year)||sent.getUTCFullYear()+(+mo===1&&sent.getUTCMonth()===11?1:+mo===12&&sent.getUTCMonth()===0?-1:0);
    const sortKey=iso(startYear,+mo,+d);
    const endKey=end?iso(startYear+(+em<+mo?1:0),+em,+end):sortKey;
    if(!sortKey||!endKey||endKey<sortKey||Date.parse(endKey)-Date.parse(sortKey)>31*86400000)continue;
    const id='tg-'+createHash('sha256').update(sortKey+'|'+title.toLowerCase().replace(/\s+/g,' ')).digest('hex').slice(0,24);
    const type=/футбол|волейбол|спорт|йога|бильярд|⚽|🏐/i.test(title)?'sport':/тренинг|обучение|мастер-класс|лекция/i.test(title)?'training':'fun';
    result.set(id,{id,title,type,sortKey,endKey,date:sortKey+(end?' — '+endKey:''),
      day:d+(end?'–'+end:''),mon:months[+mo-1]+(end&&+em!==+mo?'–'+months[+em-1]:''),
      label:{sport:'Спорт',training:'Обучение',fun:'Событие'}[type],organizers,desc:'',past:false});
  }
  return result.size>=2||explicit?[...result.values()]:[];
}

function equal(a,b){
  return typeof a==='string'&&typeof b==='string'&&b.length>=24&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
}
export function calendarService(store,config,clock=Date.now,sheets,authorize){
  const valid=code=>[0,1].some(n=>equal(code,createHmac('sha256',config.key).update(String(Math.floor(clock()/900000)-n)).digest('hex').slice(0,32)));
  async function update(change){
    for(let i=0;i<5;i++){
      const s=await store.read();
      const c=s.calendar??={birthdays:{},events:{}};
      if(!change(c,s))return c;
      if(Buffer.byteLength(JSON.stringify(c))>91000)throw Error('Calendar full');
      if(await store.save(s))return c;
    }
    throw Error('Busy');
  }
  return {
    accepts:secret=>equal(secret,config.webhook),
    async receive(data){
      const m=data?.message;
      if(!m?.from?.id||m.chat?.type!=='private'||m.chat.id!==m.from.id||String(m.from.id)!==config.owner)return;
      const notice=announcement(m);
      if(notice){
        if(!notice.sheetUrl)return 'multiple_links';
        if(!notice.keys.size)return 'no_dates';
        const resolved=sheets?.resolve?await sheets.resolve(notice):notice;
        if(!resolved)return 'sheet_not_identified';
        let outcome;
        await update(c=>{
          const changed=linkRegistration(c.events,resolved,clock());
          outcome=changed?'linked':'unchanged_or_no_unique_event';
          return changed;
        });
        return outcome;
      }
      const events=parseEvents(m.text||m.caption,m.date);
      if(!events.length)return 'unrecognized';
      await update(c=>{
        const fresh=events.filter(e=>!Object.hasOwn(c.events,e.id));
        for(const e of fresh)c.events[e.id]=e;
        return fresh.length>0;
      });
    },
    async admin(command){
      const {code,ownerToken,action,id,date,name,past,sheetUrl,key,employee,event}=command;
      if(authorize ? !(await authorize(ownerToken)) : !valid(code))return null;
      if(action==='teamAccess'&&authorize){
        const result=await manageAccess(store,command,config.key);
        if(result?.accounts&&command.operation!=='list')store.invalidateStaff?.();
        return result;
      }
      if(action==='checkNotices'&&authorize)return {ok:true};
      if(action==='revokeManager'&&authorize&&typeof id==='string'){
        return update((c,s)=>{
          if(!s.roster.some(a=>a.role==='manager'&&a.id===id))return false;
          delete c.birthdays?.[id];
          const work=s.work??={};
          work.revoked=[...new Set([...(work.revoked||[]),id])];
          for(const [key,link] of Object.entries(s.links))if(link.id===id)delete s.links[key];
          return true;
        });
      }
      if(action==='participants')return participants(await store.read(),id);
      if(action==='responses')return ownerReport(await store.read(),id);
      if(action==='create'){
        const entry=calendarEvent(event);
        if(!entry)return null;
        return update(c=>{
          if(c.events[entry.id])return false;
          c.events[entry.id]=entry;
          return true;
        });
      }
      if(action==='read')return update(()=>false);
      if(/^tg-[a-f0-9]{24}$/.test(id)){
        if(action==='sheet'&&(sheetUrl===''||sheetLink(sheetUrl))){
          return update((c,s)=>{
            if(!c.events[id])return false;
            if(Object.values(s.responses?.[id]||{}).some(r=>['pending','booked'].includes(r.status)))throw Error('Existing bookings');
            c.events[id].sheetUrl=sheetLink(sheetUrl)||'';
            delete c.events[id].manualSheet;
            return true;
          });
        }
        if(action==='sheetCheck'){
          const c=await update(()=>false);
          const target=await sheets.inspect(c.events[id]);
          return {column:target.col,manual:target.manual};
        }
        if(action==='attendance'){
          const c=await update(()=>false);
          const entries=await readSheet(c.events[id]);
          return {entries:entries.map(e=>({...e,employee:c.matches?.[e.key]}))};
        }
        if(action==='match'&&/^[a-f0-9]{24}$/.test(key)&&typeof employee==='string'&&/^[\w-]{0,100}$/.test(employee)){
          return update(c=>{
            if(!c.events[id])return false;
            c.matches??={};
            if(employee)c.matches[key]=employee;
            else delete c.matches[key];
            return true;
          });
        }
      }
      if(action==='birthday'&&/^[\w-]{1,100}$/.test(id)&&typeof name==='string'&&name.length<=120&&
        (date===''||(/^\d\d\.\d\d$/.test(date)&&iso(2000,+date.slice(3),+date.slice(0,2))))){
        return update(c=>{
          if(date)c.birthdays[id]={name,date};
          else delete c.birthdays[id];
          return true;
        });
      }
      if(/^tg-[a-f0-9]{24}$/.test(id)&&['delete','past'].includes(action)){
        return update((c,s)=>{
          if(!c.events[id])return false;
          if(action==='delete'){
            const e=c.events[id],now=clock();
            const start=Date.parse(e.sortKey+'T'+(e.time||'23:59')+':00+03:00');
            if(!e.past && start>now){
              const ids=Object.keys(s.responses?.[id]||{}).filter(person=>attending(s,id,person));
              if(ids.length)notify(s,ids,'📣 Событие отменено\n\n'+e.title+'\n'+eventLine(e)+
                '\n\nВстреча не состоится. Снимать запись не нужно, мы уже всё обновили ❤️',now,null,'cancelled');
            }
            delete c.events[id];
            if(s.responses)delete s.responses[id];
          }
          else c.events[id].past=!!past;
          return true;
        });
      }
      return null;
    }
  };
}

export function calendarEvent(event){
  const {title,sortKey,type,desc='',label='',date='',sheetUrl='',organizers=[]}=event||{};
  const text=(v,max)=>typeof v==='string'&&v.length<=max&&!/[<>]/.test(v);
  if(!text(title,180)||!title.trim()||!text(desc,1600)||!text(label,60)||!text(date,100)||
    !['sport','training','fun','corp'].includes(type)||!/^20\d\d-\d\d-\d\d$/.test(sortKey)||
    iso(...sortKey.split('-').map(Number))!==sortKey||!Array.isArray(organizers)||organizers.length>1||
    (sheetUrl!==''&&!sheetLink(sheetUrl)))return null;
  const safe=[];
  for(const org of organizers){
    if(!text(org?.name,80)||typeof org.handle!=='string'||!/^\w{0,32}$/.test(org.handle))return null;
    safe.push({name:org.name,handle:org.handle});
  }
  const id='tg-'+createHash('sha256').update(sortKey+'|'+title.trim().toLowerCase().replace(/\s+/g,' ')).digest('hex').slice(0,24);
    return {id,title:title.trim(),sortKey,endKey:sortKey,type,desc,label,date:date||sortKey,
      day:sortKey.slice(-2),mon:months[Number(sortKey.slice(5,7))-1],past:false,organizers:safe,
      sheetUrl:sheetLink(sheetUrl)||''};
}
