import {participants} from './participants.mjs';
import {workspace} from './workspace.mjs';
import {book} from './booking.mjs';
import {createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto';
import {validPin,matchesPin,pinIndex} from './pin.mjs';
import {view, mutate} from './pilot-data.mjs';

const deny = {error:'denied'};
export function accessService(store, secret, clock=Date.now,sheets,indexKey) {
  const index=pinIndex(indexKey);
  if (typeof secret !== 'string'||secret.length<32) throw Error('Missing signing key');
  const mac = text=>createHmac('sha256',secret).update(text).digest('hex');
  function session(key,link,now) {
    const payload=Buffer.from(JSON.stringify({key,nonce:link.nonce,until:now+3600000})).toString('base64url');
    return payload+'.'+mac('session:'+payload);
  }
  function verify(ticket,now) {
    if(typeof ticket!=='string'||ticket.length>1024)return null;
    const [payload,sig,extra]=ticket.split('.');
    if(extra!==undefined||!/^[a-f0-9]{64}$/.test(sig||'')||
       !timingSafeEqual(Buffer.from(mac('session:'+payload)),Buffer.from(sig)))return null;
    const value=JSON.parse(Buffer.from(payload,'base64url').toString());
    return value.until>now?value:null;
  }
  const active=(state,link)=>link&&state.roster.find(a=>a.id===link.id&&a.active===true);
  const grant=(s,key,now)=>{
    const link=s.links[key];
    if(active(s,link)?.work) return workspace(store,s,link.id,now).then(result=>result.pilot?{
      profiles:[createHash('sha256').update((result.pilot.manager?'manager:':'employee:')+link.id).digest('hex')],
      session:session(key,link,now),pilot:result.pilot
    }:deny);
    return {profiles:[createHash('sha256').update('employee:'+link.id).digest('hex')],
      session:session(key,link,now),pilot:view(s,link.id,now)};
  };
  async function access(id,pin) {
    const key=mac('tg:'+id);
    for(let i=0;i<5;i++){
      const s=await store.read(),now=clock();
      if(s.links[key]) {
        const link=s.links[key];
        const account=active(s,link);
        if(!account)return deny;
        if(account.work && Number.isSafeInteger(id) && id>0 && link.chatId!==id){
          link.chatId=id;
          if(!await store.save(s))continue;
        }
        return grant(s,key,now);
      }
      if(pin===undefined)return {pending:true};
      if(!validPin(pin))return deny;
      for(const [k,v] of Object.entries(s.attempts))if(v.until<=now)delete s.attempts[k];
      const counter=s.attempts[key]??={n:0,until:now+900000};
      const total=s.attempts.global??={n:0,until:now+900000};
      if(counter.n>=5||total.n>=60)return {error:'limited'};
      counter.n++; total.n++;
      // Persist the attempt before scrypt so parallel requests cannot evade the limit.
      if(!await store.save(s))continue;
      let match=null;
      for(const account of s.roster)if(account.hash&&(!index||index.candidate(account,pin)) && await matchesPin(pin,account)){
        if(match)return deny;
        match=account;
      }
      if(!match?.active)return deny;
      for(let j=0;j<5;j++){
        const fresh=await store.read();
        if(fresh.links[key]||Object.values(fresh.links).some(v=>v.id===match.id))return deny;
        if(!fresh.roster.some(a=>a.active&&a.id===match.id&&a.hash===match.hash))return deny;
        fresh.links[key]={id:match.id,...(match.work&&Number.isSafeInteger(id)&&id>0?{chatId:id}:{}),nonce:randomBytes(16).toString('hex')};
        delete fresh.attempts[key];
        if(await store.save(fresh))return grant(fresh,key,clock());
      }
      return {error:'retry'};
    }
    return {error:'retry'};
  }
  async function action(ticket,cmd) {
    const identity=verify(ticket,clock());
    if(!identity)return deny;
    if(cmd?.action==='book')return book(store,sheets,identity,cmd,clock,grant);
    for(let i=0;i<5;i++){
      const s=await store.read(), link=s.links[identity.key];
      if(!active(s,link)||link.nonce!==identity.nonce)return deny;
      if(cmd?.action==='participants'){
        const user=active(s,link);
        if(!user.work||user.role!=='manager')return deny;
        return participants(s,cmd.id);
      }
      if(active(s,link).work)return cmd?.action?workspace(store,s,link.id,clock(),cmd):deny;
      if(cmd?.action==='read')return {pilot:view(s,link.id,clock())};
      if(!cmd||!mutate(s,link.id,cmd,clock()))return {error:'conflict'};
      if(await store.save(s))return {pilot:view(s,link.id,clock())};
    }
    return {error:'retry'};
  }
  let checkedIndex=false;
  async function probe() {
    const s = await store.read();
    if(index && !checkedIndex){
      console.info("PIN index ready",s.roster.filter(index.indexed).length);
      checkedIndex=true;
    }
    const employee = s.roster.find(a => a.active && a.work);
    if (!employee) return true;
    const grant = await workspace(store,s,employee.id,clock());
    return grant.pilot?.work === true;
  }
  return {access,action,probe};
}
