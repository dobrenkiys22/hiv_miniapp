import test from 'node:test';
import assert from 'node:assert/strict';
import {workspace} from './workspace.mjs';
import {view} from './pilot-data.mjs';
import {workStorage} from './work-storage.mjs';
import {accessService} from './access.mjs';
import {makePin} from './pin.mjs';

const now=Date.UTC(2026,11,21),period='2026_Декабрь_16-31',jan='2027_январь_1-15';
const previous={year:2026,month:'Декабрь',periodStart:16,periodEnd:31};
function fixture(){
  const staff={a:{name:'А',dept:'Зал',managerNote:'private'},b:{name:'Б',dept:'Зал'},c:{name:'С',dept:'Зал'},d:{name:'Д',dept:'Ранеры'}};
  const roster=Object.keys(staff).map(id=>({active:true,id,work:true,previous,name:staff[id].name}));
  roster.push({id:'demo',active:true,name:'Тест'});
  for(const id of ['m','n','z'])roster.push({id,active:true,work:true,role:'manager',name:id,previous});
  const s={roster,demo:{},links:{},attempts:{}};
  const docs={
    'config/main':{month:'январь',year:2027,periodStart:1,periodEnd:15,wishDeadline:'2026-12-21T16:15'},
    ['schedules/'+period]:{managers:{m:{days:{23:'У'}},n:{days:{23:'В'}}},cells:{a:{days:{23:'У'},zones:{23:'бар'}},b:{days:{23:'В'}}}},
    ['schedules/'+jan]:{cells:{a:{days:{1:'В'}}}}
  };
  const store={staff:async()=>staff,getDoc:async key=>docs[key]?{data:structuredClone(docs[key]),version:'1'}:null,
    commitWork:async(_,changes)=>{for(const c of changes)Object.assign(docs[c.path]??={},c.data);return true;}};
  const act=(id,cmd={action:'read'},date=now)=>workspace(store,s,id,date,{period,...cmd});
  return {act,s,store,docs};
}
test('Рабочие и тестовые профили изолированы, смены переключаются по Москве',async()=>{
  const {act,s}=fixture();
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
  assert.deepEqual(sent,[13,14]);
  await act('n',{action:'reject',id});
  await flush();
  assert.deepEqual(sent,[13,14,11,12]);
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
