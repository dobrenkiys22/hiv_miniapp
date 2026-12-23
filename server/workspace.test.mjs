import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,now,period,jan} from '../tests/workspace-fixture.mjs';
import {view} from './pilot-data.mjs';
import {workStorage} from './work-storage.mjs';
import {accessService} from './access.mjs';
import {makePin} from './pin.mjs';

test('Рабочие и тестовые профили изолированы, смены переключаются по Москве',async()=>{
  const {act,s,docs}=fixture();
  docs['config/main'].nextPeriod={year:2027,month:'январь',periodStart:1,periodEnd:15,published:true};
  const dec=(await act('a')).pilot;
  assert.equal(dec.config.key,period);
  assert.equal(dec.nextCells.a.days[1],'В');
  assert.equal(dec.employees.length,4);
  assert.ok(!JSON.stringify(dec).includes('private'));
  assert.equal((await act('demo')).error,'denied');
  assert.deepEqual(view(s,'demo',now).employees.map(x=>x.id),['demo']);
  assert.equal((await act('c',undefined,Date.UTC(2026,11,31,21))).pilot.config.key,jan);
});
test('Обмен доступен только получателю и переносит зону, отдача только свободным коллегам',async()=>{
  const {act}=fixture();
  const swap={action:'swap',day:23,to:'b'};
  assert.equal((await act('a',{...swap,day:19})).error,'conflict');
  await act('a',swap);
  const {id}=(await act('b')).pilot.requests[0];
  assert.equal((await act('c',{action:'accepted',id})).error,'conflict');
  const waiting=await act('b',{action:'accepted',id});
  assert.equal(waiting.pilot.cells.b.days[23],'В');
  assert.deepEqual(waiting.pilot.awaiting,[23]);
  assert.equal((await act('z')).pilot.requests.length,0);
  assert.equal((await act('m')).pilot.requests.length,1);
  assert.equal((await act('n')).pilot.requests.length,1);
  for(const role of ['b','z'])assert.equal((await act(role,{action:'approve',id})).error,'conflict');
  const result=await act('m',{action:'approve',id});
  assert.equal((await act('n',{action:'approve',id})).error,'conflict');
  assert.match((await act('b')).pilot.notices[0],/подтвердил/);
  assert.equal(result.pilot.cells.b.days[23],'У');
  assert.equal(result.pilot.cells.b.zones[23],'бар');
  assert.equal((await act('b',{action:'accepted',id})).error,'conflict');
  await act('b',{action:'give',day:23});
  assert.equal((await act('d')).pilot.requests.length,0);
  const give=(await act('c')).pilot.requests[0];
  await act('c',{action:'accepted',id:give.id});
  const assigned=(await act('n',{action:'approve',id:give.id})).pilot.cells;
  assert.equal(assigned.c.days[23],'У');
  assert.equal(assigned.b.days[23],undefined);
});
test('Пожелания принадлежат автору и закрываются по сроку. Анонимка не содержит автора',async()=>{
  const {act,docs}=fixture();
  const cmd={action:'wish',wish:{employeeId:'b',period:jan,offDays:[],strictDays:[2],dayComments:{2:'Экзамен'},dayShifts:{},comment:''}};
  const monthly={action:'wish',wish:{...cmd.wish,period:'managers_2027-01',strictDays:[31],dayComments:{},comment:'Тест'}};
  assert.equal((await act('m',cmd)).error,'conflict');
  assert.equal((await act('m',monthly)).pilot.wish.comment,'Тест');
  assert.equal(docs['wishes/managers_2027-01_m'].dept,'Менеджеры');
  assert.equal((await act('n')).pilot.wish,null);
  assert.equal((await act('a',monthly)).error,'conflict');
  for(const extra of [{dayComments:{31:'Причина'}},{dayShifts:{1:'У'}},{offDays:[32]}]){
    assert.equal((await act('m',{...monthly,wish:{...monthly.wish,...extra}})).error,'conflict');
  }
  assert.equal((await act('m',monthly,Date.UTC(2026,11,21,13,15))).error,'conflict');
  await act('a',cmd);
  assert.equal(docs['wishes/'+jan+'_a'].employeeId,'a');
  assert.equal((await act('b')).pilot.wish,null);
  assert.equal((await act('a',cmd,Date.UTC(2026,11,21,13,16))).error,'conflict');
  await act('a',{action:'feedback',text:'Тест'});
  assert.deepEqual(Object.keys(docs[Object.keys(docs).find(k=>k.startsWith('anonymousFeedback/'))]).sort(),['replied','submittedAt','text']);
});
test('Запись обмена использует версии обоих документов',async()=>{
  const store=workStorage(async(url,request)=>{
    assert.ok(url.endsWith(':commit'));
    const {writes}=JSON.parse(request.body);
    assert.deepEqual(writes.map(x=>x.currentDocument.updateTime),['r1','s1']);
    assert.deepEqual(writes.map(x=>x.updateMask.fieldPaths),[['demo'],['cells']]);
    return new Response(null,{status:409});
  });
  assert.equal(await store.commitWork({version:'r1',demo:{}},[{path:'schedules/'+period,version:'s1',mask:['cells'],data:{cells:{}}}]),false);
});
test('Рабочий PIN открывает реальный профиль и не переносится на второй Telegram',async()=>{
  const {s,store}=fixture();
  s.roster=s.roster.slice(0,1);
  const pin='57849301';
  Object.assign(s.roster[0],await makePin(pin));
  store.read=async()=>structuredClone(s);
  store.save=async fresh=>{Object.assign(s,structuredClone(fresh));return true;};
  const service=accessService(store,'x'.repeat(40),()=>now);
  const grant=await service.access('first',pin);
  assert.equal(grant.pilot.work,true);
  assert.equal((await service.access('second',pin)).error,'denied');
  assert.equal((await service.action(grant.session,{action:'read'})).pilot.config.key,period);
});

import {verifyOwner} from './owner.mjs';
import {calendarService} from './calendar.mjs';
test('Для календаря сервер проверяет именно Google-сессию владельца',async()=>{
  const check=token=>verifyOwner(token,async(url,options)=>{
    assert.ok(url.endsWith('/hivAccess/owner'));
    return options.headers.Authorization==='Bearer owner.test.session'
      ? Response.json({fields:{uid:{stringValue:'owner'}}}) : new Response(null,{status:403});
  });
  const calendar=calendarService({read:async()=>({calendar:{events:{},birthdays:{}}})},{},Date.now,null,check);
  assert.equal(await calendar.admin({action:'read',code:'old'}),null);
  assert.equal(await calendar.admin({action:'read',ownerToken:'other.test.session'}),null);
  assert.deepEqual((await calendar.admin({action:'read',ownerToken:'owner.test.session'})).events,{});
});

import {delivery} from './notify.mjs';
test('Без дежурного обмен закрыт, при отказе график прежний, уведомления только участникам',async()=>{
  const {act,docs,s,store}=fixture();
  const schedule=docs['schedules/'+period];
  const before=structuredClone(schedule);
  delete schedule.managers;
  const swap={action:'swap',to:'b',day:23};
  assert.equal((await act('a',swap)).error,'no_manager');
  schedule.managers=before.managers;
  await act('a',swap);
  const id=s.work.requests[0].id;
  await act('b',{action:'accepted',id});
  const sent=[];
  s.links=Object.fromEntries(['a','b','m','n','z'].map((id,i)=>[id,{id,chatId:i+11}]));
  const flush=delivery({...store,read:async()=>s,save:async()=>true},'fake',async(_,opts)=>{
    sent.push(JSON.parse(opts.body).chat_id);
    return Response.json({ok:true});
  },()=>now);
  await flush();await flush();
  assert.deepEqual(sent,[13,14,11]);
  await act('n',{action:'reject',id});
  await flush();
  assert.deepEqual(sent,[13,14,11,11,12]);
  assert.deepEqual(schedule,before);
  assert.equal((await act('m',{action:'approve',id})).error,'conflict');
});
test('Изменение графика до решения отменяет возможность согласования',async()=>{
  const {act,docs,s}=fixture();
  await act('a',{action:'give',day:23});
  const id=s.work.requests[0].id;
  await act('c',{action:'accepted',id});
  const {cells,managers}=docs['schedules/'+period];
  delete managers.m;
  assert.equal((await act('m',{action:'approve',id})).error,'conflict');
  cells.a.days[23]='Д12';
  assert.equal((await act('n',{action:'approve',id})).error,'conflict');
  assert.ok((await act('a',{action:'give',day:23})).pilot);
  assert.notEqual(s.work.requests[0].id,id);
});
test('Событие публикует только менеджер, повтор и чужие ссылки отклоняются',async()=>{
  const {act,s}=fixture();
  const event={title:'Планёрка',sortKey:'2026-12-24',time:'13:00',type:'corp',mode:'internal',place:'Зал'};
  const create={action:'createEvent',event};
  assert.ok((await act('a',create)).error);
  assert.ok((await act('m',{...create,event:{...event,mode:'sheet',sheetUrl:'https://example.org'}})).error);
  assert.ok((await act('m',create)).pilot);
  assert.ok((await act('n',create)).error);
  const [result]=(await act('a')).pilot.events;
  assert.equal(result.accepting,true);
  assert.match(result.desc,/13:00 МСК/);
  assert.ok((await act('a',{action:'eventResponse',id:result.id,status:'declined',reason:'личное'})).pilot);
  assert.ok(!JSON.stringify((await act('m')).pilot).includes('личное'));
  assert.equal(Object.keys(s.calendar.events).length,1);
});

import {plan} from './reminders.mjs';
test('Задачи изолированы по исполнителю и автору, проверка и возврат требуют правильного статуса',async()=>{
  const {act,store,docs,s}=fixture();
  const staff=await store.staff();
  docs['employees/a']=staff.a;
  const cmd={action:'assignTask',employeeId:'a',title:'Меню',deadline:'2026-12-28'};
  for(const deadline of ['','2026-12-20','2027-02-29'])assert.ok((await act('m',{...cmd,deadline})).error);
  assert.ok((await act('b',cmd)).error);
  const [task]=(await act('m',cmd)).pilot.tasks;
  assert.equal((await act('n')).pilot.tasks.length,0);
  assert.equal((await act('b')).pilot.tasks.length,0);
  assert.equal((await act('a')).pilot.tasks[0].title,'Меню');
  assert.ok((await act('m',cmd)).error);
  const submit={action:'submitTask',id:task.id};
  const confirm={action:'confirmTask',employeeId:'a',id:task.id};
  assert.ok((await act('m',confirm)).error);
  assert.ok((await act('b',submit)).error);
  assert.equal((await act('a',submit)).pilot.tasks[0].status,'pending');
  assert.ok((await act('n',confirm)).error);
  assert.equal((await act('m',{...confirm,action:'returnTask'})).pilot.tasks[0].status,'active');
  await act('a',submit);
  assert.equal((await act('m',confirm)).pilot.tasks[0].status,'done');
  assert.deepEqual(s.work.notices.map(n=>n.id),['a','m','a','m','a']);
});
test('В 18 МСК напоминаем один раз за 7 и 1 день, пропускаем готовые и отправленные на проверку',async()=>{
  const {s,store,docs}=fixture();
  s.links={x:{id:'a',chatId:10},y:{id:'m',chatId:11}};
  const staff=await store.staff();
  staff.a.tasks=[{title:'Меню',deadline:'2026-12-28'},{title:'Зал',deadline:'2026-12-22'},
    {title:'Готово',deadline:'2026-12-22',doneAt:'вчера'},{title:'Сдано',deadline:'2026-12-28',status:'pending'}];
  docs['schedules/'+period].cells.a.days[22]='Д12';
  docs['schedules/'+period].managers.m.days[22]='В';
  const at=Date.UTC(2026,11,21,15);
  await plan(store,s,at-60000);
  assert.ok(!s.work.notices);
  await plan(store,s,at);
  const notes=s.work.notices;
  assert.equal(notes.length,4);
  assert.deepEqual(notes.filter(n=>n.kind==='shift').map(n=>n.id),['a','m']);
  assert.match(notes.map(n=>n.text).join(' '),/7 дней/);
  assert.equal(await plan(store,s,at+300000),false);
  assert.equal(s.work.notices.length,4);
  await plan(store,s,Date.UTC(2026,11,27,15));
  assert.equal(s.work.notices.filter(n=>n.text.includes('Меню')).length,1);
  assert.match(s.work.notices[0].text,/Завтра дедлайн/);
});
test('Смена на границе года, только новые события и переходы сбора',async()=>{
  const {s,store,docs}=fixture();
  s.links={x:{id:'a',chatId:10}};
  const event={id:'old',sortKey:'2027-01-03',title:'Старое'};
  s.calendar={events:{old:event}};
  docs['config/main'].nextPeriod={year:2027,month:'январь',periodStart:1,periodEnd:15,published:true};
  const at=Date.UTC(2026,11,31,15);
  await plan(store,s,at-1);
  docs['config/main'].wishDeadline='2027-01-01T10:00';
  s.calendar.events.new={...event,id:'new',title:'Новое'};
  await plan(store,s,at);
  assert.deepEqual(s.work.notices.map(n=>n.kind),['events','wishes','shift']);
  assert.doesNotMatch(s.work.notices[0].text,/Старое/);
  await plan(store,s,Date.UTC(2027,0,1,7));
  assert.match(s.work.notices.at(-1).text,/закрыт/);
});
test('Повторная доставка после сбоя не дублирует успех и исключает уже сданные задания',async()=>{
  const {s,store,docs}=fixture();
  let time=now;
  const task={id:'a1',title:'Пример',status:'active'};
  docs['employees/a']={tasks:[task]};
  s.links={a:{id:'a',chatId:10}};
  const notice={id:'a',until:now+86400000,text:'test'};
  s.work={notices:[{...notice,key:'one'},{...notice,key:'two',kind:'reminder',taskId:'a1'}]};
  let calls=0;
  const send=delivery({...store,read:async()=>structuredClone(s),save:async v=>{Object.assign(s,v);return true;}},'mock',async()=>{
    calls++;
    return Response.json({ok:calls===1});
  },()=>time);
  await send();
  await send();
  assert.equal(calls,2);
  task.status='pending';
  time+=600000;
  await send();
  assert.equal(calls,2);
  assert.equal(s.work.notices.length,1);
  assert.equal(s.work.notices[0].sent,true);
});

test('Telegram: смены с зоной и без неё, заголовок и кнопки по ролям',async()=>{
  const {s,store,docs}=fixture();
  s.links={a:{id:'a',chatId:10},m:{id:'m',chatId:11}};
  const schedule=docs['schedules/'+period];
  schedule.cells.a.zones[23]='  Бар  ';
  schedule.managers.m.zones={23:'   '};
  const at=Date.UTC(2026,11,22,15);
  await plan(store,s,at-60000);
  await plan(store,s,at);
  const messages=[];
  const send=delivery({...store,read:async()=>s,save:async()=>true},'mock',async(_,opts)=>{
    messages.push(JSON.parse(opts.body));
    return Response.json({ok:true});
  },()=>at);
  await send();
  const button=m=>m.reply_markup.inline_keyboard[0][0];
  const employee=messages.find(m=>m.chat_id===10);
  const manager=messages.find(m=>m.chat_id===11);
  assert.match(employee.text,/Привет, А!.*23 декабря, среда.*Утренняя смена\n📍 Зона — Бар\n/s);
  assert.doesNotMatch(manager.text,/📍|Зона|undefined|\n\n\n/);
  const [{offset,length,type}]=employee.entities;
  assert.equal(type,'bold');
  assert.equal(employee.text.slice(offset,offset+length),'📅 Завтра у тебя смена');
  assert.equal(button(employee).text,'Открыть график');
  messages.length=0;
  s.work.notices=['task','reminder','events','wishes','wishes'].map((kind,i)=>({
    kind,id:i===4?'m':'a',key:String(i),text:'<Меню> & зал',until:at+1000,taskId:'t'
  }));
  docs['employees/a']={tasks:[{id:'t'}]};
  await send();
  assert.deepEqual(messages.map(m=>new URL(button(m).web_app.url).searchParams.get('tab')),
    ['tasks','tasks','events','wishes','wishes']);
  assert.ok(messages.every(m=>m.text==='<Меню> & зал'&&!m.parse_mode));
});

test('Менеджеры: дежурства и выходные на месяц независимо от половины графика',async()=>{
  const {act,docs,s,store}=fixture();
  docs['schedules/managers_2026-12']={cells:{},managers:{m:{days:{1:'Х',22:'У',31:'Х'}}}};
  const pilot=(await act('m')).pilot;
  assert.equal(pilot.managerCells.m.days[1],'Х');
  assert.equal(pilot.wishConfig.periodEnd,31);
  const old=docs['schedules/'+period];
  delete docs['schedules/'+period];
  assert.equal((await act('m')).pilot.managerCells.m.days[31],'Х');
  await assert.rejects(act('a'),/Missing published schedule/);
  docs['schedules/'+period]=old;
  assert.equal(pilot.config.periodStart,16);
  assert.equal((await act('a')).pilot.wishConfig.periodEnd,15);
  assert.deepEqual((await act('a')).pilot.staffedDays,[22,31]);
  s.links={m:{id:'m',chatId:10}};
  const at=Date.UTC(2026,11,21,15);
  await plan(store,s,at-60000);
  await plan(store,s,at);
  assert.equal(s.work.notices[0].kind,'shift');
});

test('Смена дежурного между проверкой и записью отменяет согласование',async()=>{
  for(const changed of [false,true]){
    const calls=[];
    const store=workStorage(async(url,request)=>{
      const action=url.split(':').at(-1);
      if(action==='beginTransaction')return Response.json({transaction:'mock'});
      if(url.includes('managers_2026-12?transaction=mock'))return Response.json({updateTime:changed?'new':'old'});
      assert.equal(JSON.parse(request.body).transaction,'mock');
      calls.push(action);
      return Response.json({});
    });
    assert.equal(await store.commitWork({version:'v',demo:{}},[],{path:'schedules/managers_2026-12',version:'old'}),!changed);
    assert.deepEqual(calls,[changed?'rollback':'commit']);
  }
});

test('Ключи месяца менеджеров совпадают в браузере и на сервере',async()=>{
  const server=await import('./manager-month.mjs');
  const browser=await import('../src/utils/manager-month.mjs');
  for(const month of server.months){
    const cfg={year:2028,month:month.toUpperCase()};
    assert.deepEqual(server.managerMonth(cfg),browser.managerMonth(cfg));
  }
});

test('Дата удалённого менеджера исчезает из общего календаря, другие даты остаются',async()=>{
  const {s}=fixture();
  s.calendar={events:{},birthdays:{m:{name:'М',date:'20.01'},a:{name:'А',date:'10.01'}}};
  const service=calendarService({read:async()=>s,save:async()=>true},{},Date.now,null,async token=>token==='owner');
  const cmd={action:'revokeManager',id:'m'};
  assert.equal(await service.admin(cmd),null);
  assert.ok(s.calendar.birthdays.m);
  await service.admin({...cmd,ownerToken:'owner'});
  assert.deepEqual(Object.keys(s.calendar.birthdays),['a']);
});

test('Записались: только владелец и рабочий менеджер, без отказов и личных причин',async()=>{
  const {s,store}=fixture();
  const id='tg-'+'a'.repeat(24);
  s.calendar={events:{[id]:{id,title:'Курс',internalSignup:true,sortKey:'2027-01-03'}}};
  s.responses={[id]:{a:{status:'coming'},b:{status:'declined',reason:'Личное'},demo:{status:'coming'}}};
  s.roster=s.roster.filter(a=>['a','b','m'].includes(a.id));
  const {createHmac}=await import('node:crypto');
  const secret='x'.repeat(40);
  for(const id of ['a','m'])s.links[createHmac('sha256',secret).update('tg:'+id).digest('hex')]={id,nonce:id};
  store.read=async()=>structuredClone(s);
  const api=accessService(store,secret,()=>now);
  const cmd={action:'participants'};
  const employee=await api.access('a'),mgr=await api.access('m');
  assert.equal((await api.action(employee.session,cmd)).error,'denied');
  assert.equal((await api.action(employee.session,{...cmd,id})).error,'denied');
  const result=await api.action(mgr.session,cmd);
  assert.deepEqual(result.participants[0].confirmed,['А']);
  assert.ok(!JSON.stringify(result).includes('Личное'));
  assert.equal((await api.action(mgr.session,{...cmd,id})).error,'conflict');
  const admin=calendarService(store,{},()=>now,null,async token=>token==='owner');
  assert.equal(await admin.admin(cmd),null);
  assert.deepEqual(await admin.admin({...cmd,ownerToken:'owner'}),result);
  delete s.responses[id].a;
  assert.deepEqual((await api.action(mgr.session,cmd)).participants[0].confirmed,[]);
  s.roster.find(a=>a.id==='m').active=false;
  assert.equal((await api.action(mgr.session,cmd)).error,'denied');
});

test('Записались: статусы Google и имена из листа не смешиваются с ответами HiV',async()=>{
  const {participants}=await import('./participants.mjs');
  const {s}=fixture();
  s.calendar={events:{course:{id:'course',sheetUrl:'test'},none:{id:'none'}},matches:{x:'a'}};
  s.responses={course:{a:{status:'booked'},b:{status:'pending'},c:{status:'coming'},demo:{status:'coming'}}};
  const {participants:rows}=await participants(s);
  assert.equal(rows.length,1);
  assert.deepEqual(rows[0].confirmed,['А']);
  assert.deepEqual(rows[0].pending,['Б']);
  assert.deepEqual(rows[0].unconfirmed,['С']);
  assert.deepEqual(await participants(s,'course',async()=>[{key:'x',name:'А.'},{name:'Д'},{name:'Б',declined:true}]),{participants:['А','Д']});
  assert.equal((await participants(s,'course',async()=>{throw Error('offline')})).error,'sheet');
});

test('Новый график после публикации, пожелания только не подавшим и правильные кнопки',async()=>{
  const {store,s,docs}=fixture();
  const cfg=docs['config/main'];
  cfg.wishDeadline='2026-12-22T12:00';
  const at=Date.UTC(2026,11,21,9);
  s.links={a:{id:'a',chatId:10},b:{id:'b',chatId:11},m:{id:'m',chatId:12}};
  await plan(store,s,at-1);
  cfg.nextPeriod={month:'январь',year:2027,periodStart:1,periodEnd:15,published:true};
  const schedule=docs['schedules/'+jan];
  docs['schedules/'+jan]={cells:{}};
  await plan(store,s,at-1);
  assert.ok(!s.work.notices?.length);
  docs['schedules/'+jan]=schedule;
  await plan(store,s,at);
  docs['wishes/'+jan+'_a']={employeeId:'a'};
  docs['wishes/managers_2027-01_m']={employeeId:'m'};
  const sent=[];
  const send=delivery({...store,read:async()=>s,save:async()=>true},'mock',async(_,opts)=>{
    sent.push(JSON.parse(opts.body));return Response.json({ok:true});
  },()=>at);
  await send();
  schedule.cells.a.days[1]='У';
  assert.equal(await plan(store,s,at+300000),false);
  await send();
  assert.deepEqual(sent.map(m=>m.chat_id),[10,11,11]);
  assert.match(sent[0].text,/Привет, А!.*📅 График готов и опубликован!.*🗓 1–15 января.*планируй свои выходные ❤️/s);
  assert.match(sent[2].text,/Ещё можно выбрать выходные.*22 декабря в 12:00 МСК/s);
  assert.match(sent[2].reply_markup.inline_keyboard[0][0].web_app.url,/tab=wishes/);
  assert.equal(sent[2].text.slice(sent[2].entities[0].offset).split('\n')[0],'⏰ Ещё можно выбрать выходные!');
});

test('Дни рождения в 10 МСК, включая менеджеров, без повторов и уведомления о себе',async()=>{
  const {store,s}=fixture();
  const at=Date.UTC(2026,11,21,7);
  s.links={a:{id:'a',chatId:10},m:{id:'m',chatId:12}};
  s.calendar={birthdays:{m:{name:'Мира',date:'21.12'}}};
  await plan(store,s,at-1);
  assert.ok(!s.work.notices);
  await plan(store,s,at);
  await plan(store,s,at+300000);
  assert.deepEqual(s.work.notices.map(n=>[n.id,n.kind]),[['a','birthday'],['m','congratulations']]);
  assert.match(s.work.notices[0].text,/Мира отмечает/);
  assert.match(s.work.notices[1].text,/Мира, с днём рождения/);
  assert.equal(s.work.notices[1].until,Date.UTC(2026,11,21,21));
});

test('Напоминание и отмена только для записанных, снятый ответ и архив не получают сообщения',async()=>{
  const {store,s}=fixture();
  const at=Date.UTC(2026,11,21,15);
  const id='tg-'+'a'.repeat(24);
  s.calendar={events:{[id]:{id,sortKey:'2026-12-22',time:'19:30',title:'Встреча'}}};
  s.responses={[id]:{a:{status:'coming'},b:{status:'booked'},c:{status:'pending'},d:{status:'declined'}}};
  s.links=Object.fromEntries(['a','b','c','d'].map((id,i)=>[id,{id,chatId:i+10}]));
  await plan(store,s,at-1);
  await plan(store,s,at);
  assert.deepEqual(s.work.notices.map(n=>n.id),['a','b']);
  delete s.responses[id].a;
  s.calendar.events[id].sheetUrl='https://example.test/registration';
  s.responses[id].c={status:'coming'};
  const db={...store,read:async()=>s,save:async()=>true};
  const messages=[];
  const send=delivery(db,'mock',async(_,opts)=>{
    messages.push(JSON.parse(opts.body));return Response.json({ok:true});
  },()=>at);
  await send();
  const calendar=calendarService(db,{},()=>at,null,async()=>true);
  await calendar.admin({action:'delete',id});
  await calendar.admin({action:'delete',id});
  await send();
  assert.deepEqual(messages.map(m=>m.chat_id),[11,11]);
  assert.match(messages[0].text,/Завтра встречаемся.*Встреча.*19:30 МСК/s);
  assert.match(messages[1].text,/Событие отменено.*Встреча/s);
  s.calendar.events[id]={id,sortKey:'2026-12-20',title:'Архив'};
  s.responses[id]={b:{status:'coming'}};
  await calendar.admin({action:'delete',id});
  assert.equal(s.work.notices.length,0);
});

test('Имя принявшего обмен получает автор, после решения ожидание снято',async()=>{
  const {s,act}=fixture();
  await act('a',{action:'swap',to:'b',day:23});
  const id=s.work.requests[0].id;
  await act('b',{action:'accepted',id});
  const waiting=s.work.notices.filter(n=>n.kind==='waiting');
  assert.deepEqual(waiting.map(n=>n.id),['a']);
  assert.match(waiting[0].text,/Б подтверждает обмен на 23 декабря.*решения менеджера/s);
  await act('m',{action:'approve',id});
  assert.ok(!s.work.notices.some(n=>n.kind==='waiting'));
});

test('Публикации независимы, скрытие не удаляет смены и не дублирует рассылку',async()=>{
  const {act,docs,s,store}=fixture();
  const cfg=docs['config/main'];
  const month={year:2027,month:'январь',published:true};
  docs['schedules/managers_2027-01']={cells:{},managers:{m:{days:{2:'Х'}}}};
  s.links={a:{id:'a',chatId:10},m:{id:'m',chatId:11}};
  await plan(store,s,now);
  assert.equal((await act('a')).pilot.nextCells,null);
  assert.ok(!(await act('m')).pilot.upcomingManager);
  cfg.nextPeriod={manager:month};
  await plan(store,s,now+1);
  assert.equal((await act('m')).pilot.upcomingManager.row.days[2],'Х');
  assert.equal((await act('a')).pilot.nextCells,null);
  assert.deepEqual(s.work.notices.map(n=>n.id),['m']);
  assert.match(s.work.notices[0].text,/1–31 января/);
  Object.assign(cfg.nextPeriod,month,{periodStart:1,periodEnd:15});
  await plan(store,s,now+2);
  assert.equal((await act('a')).pilot.nextCells.a.days[1],'В');
  cfg.nextPeriod.manager.published=false;
  await plan(store,s,now+3);
  assert.ok(!(await act('m')).pilot.upcomingManager);
  assert.equal((await act('a')).pilot.nextCells.a.days[1],'В');
  cfg.nextPeriod.published=false;
  await plan(store,s,now+4);
  assert.equal((await act('a')).pilot.nextCells,null);
  assert.deepEqual(s.work.notices.map(n=>n.id),['m','a']);
  assert.equal(docs['schedules/managers_2027-01'].managers.m.days[2],'Х');
});
