import {randomUUID} from 'node:crypto';
import {openForResponse} from './responses.mjs';

export const canBook=a=>a?.active===true&&a.liveSheets===true&&/^\p{L}[\p{L}-]+ +\p{L}[\p{L} -]+$/u.test(a.name);

export async function book(store,sheets,identity,cmd,clock,grant){
  if(!sheets||!/^tg-[a-f0-9]{24}$/.test(cmd.id))return {error:'conflict'};
  const getContext=s=>{
    const link=s.links[identity.key];
    const account=s.roster.find(a=>a.id===link?.id);
    const event=s.calendar?.events?.[cmd.id];
    if(!canBook(account)||link.nonce!==identity.nonce||identity.until<=clock()||
      !openForResponse(event,clock())||account.name!==cmd.name||event.sheetUrl!==cmd.sheetUrl)return null;
    return {account,event};
  };
  const initial=await store.read();
  const context=getContext(initial);
  if(!context)return {error:'conflict'};
  const {account,event}=context;
  const person=account.id;
  const reply=s=>s.responses?.[cmd.id]?.[person];
  const result=s=>({pilot:grant(s,identity.key,clock()).pilot});
  const first=reply(initial);
  if(first?.status==='booked')return result(initial);
  const retry=first?.status==='pending';
  let target;
  try {target=await sheets.inspect(event,account.name);}
  catch{return {error:'unavailable'};}
  if(target.manual&&!target.matches)return {error:'manual'};
  const reviewed=initial.calendar.otherPeople?.[person]?.[event.id];
  const resolved=target.conflicts?.length===1&&target.conflicts[0].hash===reviewed;
  if(target.matches>1||(!target.matches&&target.ambiguous&&!resolved))return {error:'ambiguous'};
  if(retry&&!target.matches)return result(initial);
  // Reserve before the external write. A pending request may only be reconciled by reading.
  const ticket=randomUUID();
  if(!retry){
    if(first&&first.status!=='coming')return {error:'conflict'};
    const s=await store.read();
    if(!getContext(s)||JSON.stringify(reply(s))!==JSON.stringify(first))return {error:'conflict'};
    s.responses??={};
    s.responses[cmd.id]??={};
    s.responses[cmd.id][person]={status:'pending',ticket,at:clock()};
    if(Buffer.byteLength(JSON.stringify(s.responses))>20000||!await store.save(s))return {error:'conflict'};
    if(!target.matches){
      try{
        await sheets.append(target,account.name);
        const verify=await sheets.inspect(event,account.name);
        if(verify.matches!==1||verify.sheetId!==target.sheetId||verify.col!==target.col)return result(s);
      }catch{return result(s);}
    }
  }
  for(let n=0;n<4;n++){
    const s=await store.read();
    if(!getContext(s))return {error:'conflict'};
    if(reply(s)?.ticket!==(retry?first.ticket:ticket))return result(s);
    s.responses[cmd.id][person]={status:'booked',at:clock()};
    if(await store.save(s))return result(s);
  }
  return {error:'retry'};
}
