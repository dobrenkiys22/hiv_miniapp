import {randomInt,randomUUID} from 'node:crypto';
import {makePin,matchesPin,pinIndex} from './pin.mjs';

const roleOf=a=>a.role==='manager'?'manager':'employee';
const linkFor=(s,id)=>Object.values(s.links).find(link=>link.id===id);

// The provisioned roster stays immutable. Owner-issued credentials are private
// to the registry and share its compare-and-set with session revocation.
export function applyAccess(roster,access={}){
  for(const entry of Object.values(access)){
    let account=roster.find(a=>a.id===entry.id);
    if(account&&(!account.work||roleOf(account)!==entry.role))continue;
    if(!account){
      account={id:entry.id,work:true,role:entry.role,previous:entry.previous};
      roster.push(account);
    }
    Object.assign(account,{active:entry.status!=='blocked',name:entry.name,
      hash:entry.hash,salt:entry.salt,lookup:entry.lookup});
  }
}

function summary(s){
  return s.roster.filter(a=>a.work).map(a=>{
    const link=linkFor(s,a.id);
    return {id:a.id,role:roleOf(a),blocked:!a.active,issued:!!a.hash,
      linked:!!link,notifications:!!a.active&&Number.isSafeInteger(link?.chatId)&&link.chatId>0,
      revision:s.teamAccess?.[a.id]?.revision||''};
  });
}

async function newCredential(s,id,index){
  for(let i=0;i<5;i++){
    const pin=String(randomInt(100000000)).padStart(8,'0');
    let duplicate=false;
    for(const a of s.roster){
      if(a.hash&&(!index||index.candidate(a,pin))&&await matchesPin(pin,a)){
        duplicate=true;
        break;
      }
    }
    if(duplicate)continue;
    const record=await makePin(pin);
    if(index)record.lookup=index.create({id,...record},pin);
    return {pin,record};
  }
  throw Error('Could not issue PIN');
}

export async function manageAccess(store,{operation,id,role,revision,ownerToken},indexKey){
  if(operation==='list')return {accounts:summary(await store.read())};
  if(!['issue','block','unlink','remove'].includes(operation)||
    !['employee','manager'].includes(role)||typeof id!=='string'||!/^[-\w]{1,100}$/.test(id)||Object.hasOwn(Object.prototype,id))return null;
  const person=await store.teamPerson(role,id,ownerToken);
  if(!person?.name||typeof person.name!=='string'||person.name.length>120||/[<>\x00-\x1f]/.test(person.name))return {error:'missing'};
  const index=pinIndex(indexKey);
  let credential;
  for(let i=0;i<5;i++){
    const s=await store.read();
    const account=s.roster.find(a=>a.id===id);
    if(account&&(!account.work||roleOf(account)!==role))return {error:'role'};
    if(s.work?.revoked?.includes(id))return {error:'removed'};
    const access=s.teamAccess??={};
    if(operation!=='remove'&&revision!==(access[id]?.revision||''))return {error:'changed'};
    if(operation==='unlink'&&(!account?.active||!linkFor(s,id)))return {error:'changed'};
    if(operation==='issue'){
      credential??=await newCredential(s,id,index);
    }
    const previous=access[id]?.previous??account?.previous??s.roster.find(a=>a.work&&a.previous)?.previous;
    access[id]={id,role,name:person.name,previous,revision:randomUUID(),
      status:operation==='unlink'?'unlinked':operation==='issue'?'issued':'blocked',...credential?.record};
    for(const [key,link] of Object.entries(s.links))if(link.id===id)delete s.links[key];
    if(s.work?.notices)s.work.notices=s.work.notices.filter(n=>n.id!==id);
    if(operation==='remove'&&s.calendar?.birthdays)delete s.calendar.birthdays[id];
    if(!await store.save(s)){
      credential=undefined;
      continue;
    }
    applyAccess(s.roster,access);
    return {accounts:summary(s),...(credential?{pin:credential.pin}:{})};
  }
  return {error:'changed'};
}
