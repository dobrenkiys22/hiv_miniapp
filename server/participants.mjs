import {readSheet} from './registration.mjs';

// Only names and registration status leave the server. Decline reasons stay in ownerReport.
export async function participants(s,id,read=readSheet){
  const events=s.calendar?.events||{};
  const team=new Map(s.roster.filter(a=>a.work&&a.active).map(a=>[a.id,a.name]));
  if(id!==undefined){
    const event=typeof id==='string'&&Object.hasOwn(events,id)&&events[id];
    if(!event?.sheetUrl)return {error:'conflict'};
    try{
      const rows=await read(event);
      return {participants:rows.filter(r=>!r.declined).map(r=>team.get(s.calendar.matches?.[r.key])||r.name)};
    }catch{return {error:'sheet'};}
  }
  const result=[];
  for(const event of Object.values(events)){
    const sheet=!!event.sheetUrl;
    const confirmed=[],pending=[],unconfirmed=[];
    for(const [person,reply] of Object.entries(s.responses?.[event.id]||{})){
      if(!team.has(person))continue;
      const name=team.get(person);
      if(reply.status==='booked')confirmed.push(name);
      if(reply.status==='pending')pending.push(name);
      if(reply.status==='coming')(sheet?unconfirmed:confirmed).push(name);
    }
    if(!sheet&&!event.internalSignup&&!confirmed.length&&!pending.length)continue;
    const {id,title,sortKey,endKey,time,past}=event;
    result.push({id,title,sortKey,endKey,time,past,sheet,confirmed,pending,unconfirmed});
  }
  return {participants:result};
}
