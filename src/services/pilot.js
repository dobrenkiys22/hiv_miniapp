import { usePilot } from './firebase.js';

// This adapter only exposes the server-authorized workspace. Never fall back to Firestore.
export function startPilot({pilot, session}) {
  if (!session || !pilot.self) throw Error('Invalid session');
  const listeners = new Set();
  const notice = document.createElement('div');
  notice.className = 's-label';
  if (!pilot.work) {
    notice.textContent = 'Тестовый график · отдельно от ресторана';
    document.getElementById('app-screen').prepend(notice);
    document.getElementById('anon-card').style.display = 'none';
  } else {
    notice.hidden = true;
    document.getElementById('app-screen').prepend(notice);
  }
  function showNews(){
    const el=document.getElementById('swap-news');
    const text=[...(pilot.awaiting||[]).map(d=>d+' · '+pilot.config.month+' · Ждём решения менеджера'),...(pilot.notices||[]).slice().reverse()];
    el.hidden=!text.length;
    el.textContent=text.join('\n');
  }
  showNews();
  let queue = Promise.resolve();
  function send(command) {
    const period = pilot.config.key;
    const task = queue.then(async () => {
      if (!session) throw Error('Expired');
      const response = await fetch('https://hiv-miniapp-api.onrender.com/pilot/action', {
        method:'POST', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error',
        signal:AbortSignal.timeout(30000), body:JSON.stringify({session, command:{...command,period}})
      });
      if (!response.ok) throw Error('Unavailable');
      const data = await response.json();
      if (data.error === 'denied' || (data.pilot && data.pilot.config.key !== period)) {
        session = null;
        clearInterval(timer);
        document.body.textContent = 'Сеанс завершён. Открой приложение заново через Telegram.';
        throw Error('Expired');
      }
      if (command.action==='participants') {
        if (!Array.isArray(data.participants)) throw Error('participants');
        return data.participants;
      }
      if (!data.pilot) throw Error(data.error||'conflict');
      pilot = data.pilot;
      showNews();
      document.dispatchEvent(new Event('hiv-calendar'));
      for (const update of listeners) update();
      if (pilot.work) notice.hidden = true;
      else notice.textContent = 'Тестовый график · отдельно от ресторана';
    });
    queue = task.catch(e => { if(['no_manager','conflict','participants'].includes(e.message))return; notice.hidden=false; notice.textContent = 'Не удалось обновить данные. Проверь соединение.'; });
    return task;
  }
  function rows(name) {
    switch (name) {
      case 'events': return Object.fromEntries((pilot.events||[]).map(e=>[e.id,e]));
      case 'config': return {main:pilot.config};
      case 'managers': return Object.fromEntries((pilot.managers||[]).map(m=>[m.id,m]));
      case 'employees': return Object.fromEntries(pilot.employees.map(e=>[e.id,e.id===pilot.self?{...e,tasks:pilot.tasks||[]}:e]));
      case 'schedules': return {
        [pilot.config.key]:{cells:pilot.cells,managers:pilot.managerCells||{}},
        ...(pilot.nextCells ? {[pilot.config.nextPeriod.key]:{cells:pilot.nextCells}} : {})
      };
      case 'swapRequests': return Object.fromEntries(pilot.requests.map(r=>[r.id,r]));
      case 'wishes': return pilot.wish ? {[(pilot.wishConfig||pilot.config).key+'_'+pilot.self]:pilot.wish} : {};
      default: return {};
    }
  }
  function collection(name,id) {
    const doc = (key,row) => ({id:key,exists:!!row,data:()=>structuredClone(row)});
    function snapshot() {
      const values = rows(name);
      if (id) return doc(id,values[id]);
      const docs = Object.entries(values).map(([k,v])=>doc(k,v));
      return {docs,empty:!docs.length,forEach:fn=>docs.forEach(fn)};
    }
    return {
      doc:key=>collection(name,key),
      where(){return this;}, orderBy(){return this;}, limit(){return this;},
      get:async()=>snapshot(),
      onSnapshot(fn) {
        let last;
        const update = () => {
          const key = JSON.stringify(rows(name));
          if (key !== last) { last = key; fn(snapshot()); }
        };
        listeners.add(update);
        queueMicrotask(update);
        return ()=>listeners.delete(update);
      },
      async set(wish) {
        if (name !== 'wishes') throw Error('Read only');
        await send({action:'wish',wish});
      },
      async add(value) {
        if (name === 'anonymousFeedback' && pilot.work) return send({action:'feedback',text:value.text});
        if (name !== 'swapRequests') throw Error('Read only');
        await send({action:value.type,day:value.day,to:value.toEmployeeId});
      }
    };
  }
  usePilot({isWork:pilot.work===true,get wishConfig(){return pilot.wishConfig;}, get birthdays(){return pilot.birthdays;},collection,isPilot:true,
    get tasks(){return pilot.tasks||[];},
    task:command=>send(command),
    createEvent:event=>send({action:'createEvent',event}),
    hasDutyManager:day=>!pilot.staffedDays||pilot.staffedDays.includes(day),
    get upcomingManager(){return pilot.upcomingManager;},
    participants:id=>send({action:'participants',id}),
    get reviews(){return pilot.manager?pilot.requests:[];},
    get month(){return pilot.config.month;},
    decide:(id,action)=>send({id,action}),
    async book(event,name){
      await send({action:'book',id:event.id,sheetUrl:event.sheetUrl,name});
      return pilot.events.find(e=>e.id===event.id);
    },
    async respond(id,status,reason){
      await send({action:'eventResponse',id,status,reason});
      return pilot.events.find(e=>e.id===id);
    },
    async reply(id,action) {
    try { await send({id,action}); }
    catch { if(session) alert(e.message==='no_manager'?'На этот день пока не назначен менеджер. Попробуй позже.':'Проверь соединение и актуальность заявки.'); }
  }});
  const refresh = () => {
    if (!document.hidden && session) send({action:'read'}).catch(()=>{});
  };
  const timer = setInterval(refresh,pilot.work?90000:20000);
  document.addEventListener('visibilitychange',refresh);
}
