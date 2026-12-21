import {randomUUID} from 'node:crypto';

// Written with the decision. A failed Telegram delivery must never roll back a shift.
export function notify(s,ids,text,now,requestId){
  const work=s.work;
  work.notices=(work.notices||[]).filter(n=>n.until>now).slice(-45);
  for(const id of new Set(ids)){
    work.notices.push({key:randomUUID(),id,text,until:now+7*86400000,...(requestId?{requestId}:{})});
  }
}

export function delivery(store,token,request=fetch,clock=Date.now){
  let running;
  async function flush(){
    const s=await store.read();
    const due=(s.work?.notices||[]).filter(n=>!n.sent && n.until>clock() && (!n.retry||n.retry<=clock()));
    const results=new Map();
    for(const n of due){
      const link=Object.values(s.links).find(l=>l.id===n.id);
      if(!Number.isSafeInteger(link?.chatId)||!s.roster.some(a=>a.id===n.id&&a.work&&a.active))continue;
      if(n.requestId){
        const r=s.work.requests.find(r=>r.id===n.requestId&&r.status==='review');
        if(!r)continue;
        const schedule=await store.getDoc('schedules/'+r.schedId);
        if(!['Х','У','Д12','В'].includes(schedule?.data.managers?.[n.id]?.days?.[r.day]))continue;
      }
      let ok=false;
      try{
        const res=await request('https://api.telegram.org/bot'+token+'/sendMessage',{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
          headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:link.chatId,text:n.text})});
        ok=res.ok && (await res.json()).ok===true;
      }catch{}
      results.set(n.key,ok);
    }
    if(!results.size)return;
    for(let i=0;i<4;i++){
      const state=await store.read();
      for(const n of state.work?.notices||[])if(results.has(n.key)){
        if(results.get(n.key))n.sent=true;
        else {n.attempts=(n.attempts||0)+1;n.retry=clock()+Math.min(3600000,60000*2**n.attempts);}
      }
      if(await store.save(state))return;
    }
  }
  return ()=>running??=flush().catch(()=>console.warn('Notification delivery deferred')).finally(()=>{running=null;});
}
