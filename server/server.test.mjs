import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { checkBot, telegramIdentity } from './telegram.mjs';
import { createApp } from './app.mjs';

const key = '1:' + randomBytes(32).toString('hex');
const now = Math.floor(Date.now()/1000);
const user = '{"id":42,"first_name":"Тест"}';
const secret = createHmac('sha256','WebAppData').update(key).digest();
const hash = createHmac('sha256',secret).update('auth_date='+now+'\nuser='+user).digest('hex');
const raw = new URLSearchParams({user,hash,auth_date:now}).toString();

test('Only the designated Telegram bot passes startup verification', async () => {
  const mock = username => async () => Response.json({ok:true,result:{is_bot:true,username}});
  assert.equal(await checkBot(key,mock('HiV_MiniApp_bot')),true);
  assert.equal(await checkBot(key,mock('other_bot')),false);
  assert.equal(await checkBot('',mock('HiV_MiniApp_bot')),false);
  assert.equal(await checkBot(key,async()=>{throw Error()}),false);
});
test('Signed identity, tampering, duplicate fields and age', () => {
  assert.equal(telegramIdentity(raw,key,now),42);
  for(const s of [raw.replace('42','43'),raw+'&user=42',raw+'&hash='+hash,'']) {
    assert.equal(telegramIdentity(s,key,now),null);
  }
  for(const t of [now-31,now+301]) assert.equal(telegramIdentity(raw,key,t),null);
  assert.equal(telegramIdentity(raw,'wrong'),null);
});
test('No key, invalid signature and valid signature return distinct status without user data',async t=>{
  let active;
  const server=createApp(()=>active);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const url='http://127.0.0.1:'+server.address().port;
  const verify=body=>fetch(url+'/telegram/verify',{method:'POST',headers:{origin:'https://dobrenkiys22.github.io'},body});
  assert.equal((await fetch(url+'/health')).status,200);
  assert.equal((await fetch(url+'/ready')).status,503);
  assert.equal((await verify(raw)).status,503);
  active=key;
  assert.equal((await verify('bad')).status,401);
  assert.equal((await verify('x'.repeat(17000))).status,413);
  assert.deepEqual(await (await verify(raw)).json(),{ok:true});
  assert.equal((await fetch(url+'/sendMessage')).status,404);
});

import {accessService} from './access.mjs';
import {makePin,pinIndex} from './pin.mjs';
import {firestoreStore} from './registry.mjs';

const pins=['04938517','74190528'];
const roster=await Promise.all(pins.map(async(pin,i)=>({id:'demo'+i,name:'Demo '+i,active:true,...await makePin(pin)})));
function fixture(indexKey){
  let time=Date.now();
  const state={version:1,roster:structuredClone(roster),links:{},attempts:{},demo:{}};
  const store={read:async()=>structuredClone(state),save:async s=>{
    if(s.version!==state.version)return false;
    Object.assign(state,structuredClone(s),{version:s.version+1});return true;
  }};
  const init=()=>accessService(store,key,()=>time,undefined,indexKey);
  return {state,init,service:init(),advance:n=>{time+=n;}};
}
test('Only a signed launch reaches the PIN binding handler',async t=>{
  const {service,state}=fixture();
  const server=createApp(()=>key,service);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const post=async(path,body,origin='https://dobrenkiys22.github.io')=>
    fetch('http://127.0.0.1:'+server.address().port+path,{method:'POST',headers:{origin},body});
  assert.equal((await post('/telegram/access',raw,'https://example.org')).status,403);
  assert.deepEqual(await (await post('/telegram/access',raw)).json(),{pending:true});
  assert.equal((await post('/telegram/bind',JSON.stringify({initData:raw+'a',pin:pins[0]}))).status,401);
  assert.equal(state.version,1);
  const grant=await (await post('/telegram/bind',JSON.stringify({initData:raw,pin:pins[0],employeeId:'demo1'}))).json();
  assert.equal(grant.pilot.self,'demo0');
  assert.equal((await (await post('/telegram/access',raw)).json()).pilot.self,'demo0');
  for(const field of ['hash','salt','telegramId','pin','nonce'])assert.ok(!JSON.stringify(grant.pilot).includes('"'+field+'"'));
  assert.ok(!JSON.stringify(state).includes(pins[0]));
});

test('Two Telegram identities claiming one PIN produce exactly one binding',async()=>{
  const {service,state}=fixture();
  const results=await Promise.all([service.access(12,pins[0]),service.access(14,pins[0])]);
  assert.equal(results.filter(x=>x.session).length,1);
  assert.equal(Object.keys(state.links).length,1);
  assert.equal((await service.access(16,pins[0])).error,'denied');
});
test('One Telegram account cannot obtain two cards even concurrently',async()=>{
  const {service,state}=fixture();
  const grants=await Promise.all(pins.map(pin=>service.access(12,pin)));
  const ids=new Set(grants.filter(g=>g.session).map(g=>g.pilot.self));
  assert.equal(ids.size,1);
  assert.equal(Object.keys(state.links).length,1);
});
test('Throttle survives server restart, resets after 15 min, and sessions expire',async()=>{
  const f=fixture();
  for(let n=0;n<5;n++)assert.equal((await f.service.access(1,'00000000')).error,'denied');
  assert.equal((await f.init().access(1,pins[0])).error,'limited');
  f.advance(901000);
  const {session}=await f.service.access(1,pins[0]);
  assert.ok(session);
  assert.equal((await f.service.action(session+'a',{action:'read'})).error,'denied');
  f.advance(3600000);
  assert.equal((await f.service.action(session,{action:'read'})).error,'denied');
});
test('Revocation and disabled profile stop both open sessions and subsequent login',async()=>{
  const {service,state}=fixture();
  const a=await service.access(3,pins[0]);
  state.roster[0].active=false;
  assert.equal((await service.access(3)).error,'denied');
  assert.equal((await service.action(a.session,{action:'read'})).error,'denied');
  state.roster[0].active=true;
  state.links={};
  assert.equal((await service.action(a.session,{action:'read'})).error,'denied');
  assert.deepEqual(await service.access(3),{pending:true});
});
test('Only recipient may approve, updates atomic, repeated approval rejected and wishes private',async()=>{
  const {service}=fixture();
  const a=await service.access(1,pins[0]),b=await service.access(2,pins[1]);
  const {key:period,periodStart:day}=a.pilot.config;
  const cmd=(u,action,args={})=>service.action(u.session,{action,period,...args});
  await cmd(a,'swap',{day,to:b.pilot.self});
  const id=(await cmd(b,'read')).pilot.requests[0].id;
  assert.equal((await cmd(a,'accepted',{id})).error,'conflict');
  const results=await Promise.all([cmd(b,'accepted',{id}),cmd(b,'accepted',{id})]);
  assert.equal(results.filter(x=>x.pilot).length,1);
  const current=(await cmd(a,'read')).pilot;
  assert.equal(current.cells.demo0.days[day],'В');
  assert.equal(current.cells.demo1.days[day],'У');
  await cmd(a,'give',{day:day+1});
  const give=(await cmd(b,'read')).pilot.requests[0].id;
  assert.equal((await cmd(b,'accepted',{id:give})).pilot.cells.demo1.days[day+1],'В');
  const wish={offDays:[day],strictDays:[],dayComments:{},dayShifts:{},comment:'Тест',employeeId:'demo1'};
  assert.equal((await cmd(a,'wish',{wish})).pilot.wish.employeeId,'demo0');
  assert.equal((await cmd(b,'read')).pilot.wish,null);
  assert.equal((await cmd(a,'wish',{wish:{...wish,comment:'<script>'}})).error,'conflict');
});
test('Firestore: only scoped mutable fields, with an updateTime precondition',async()=>{
  const responses=[{user_id:'service',expires_in:3600,id_token:'mock'}, {error:{status:'FAILED_PRECONDITION'}}];
  const store=firestoreStore({uid:'service'},async(url,options)=>{
    if(options.method==='PATCH'){
      assert.ok(url.includes('currentDocument.updateTime=version'));
      assert.deepEqual(Object.keys(JSON.parse(options.body).fields),['links','attempts','demo']);
    }
    return Response.json(responses.shift(),{status:responses.length?200:409});
  });
  assert.equal(await store.save({version:'version',links:{},attempts:{},demo:{}}),false);
});

import {parseEvents,calendarService} from './calendar.mjs';
test('Owner calendar: dates, duplicates, secret, private chat only',async()=>{
  const date=Date.UTC(2026,11,18)/1000;
  const text='Зима!\n08.12-09.12 Футбол ⚽ @sample_host\n\n20.12 Тренинг\n31.02 Ошибка\n01.01 Новый год\n22.12 <img>';
  const items=parseEvents(text,date);
  assert.deepEqual(items.map(i=>i.sortKey),['2026-12-08','2026-12-20','2027-01-01']);
  assert.equal(items[0].organizers[0].handle,'sample_host');
  assert.equal(parseEvents('14.12 в 14.00 Встреча\n21.12 в 14.00 Встреча\nhttps://example.org',date).length,0);
  assert.equal(items[0].endKey,'2026-12-09');
  assert.equal(parseEvents('01.02 Встреча',date).length,0);
  assert.equal(parseEvents('/events 01.02 Встреча',date).length,1);
  let state={},writes=0;
  const key=randomBytes(32).toString('hex'),webhook=randomBytes(32).toString('hex');
  const service=calendarService({read:async()=>structuredClone(state),save:async s=>{state=s;writes++;return true;}},{key,webhook,owner:'42'},()=>date*1000);
  assert.equal(service.accepts(webhook),true);
  assert.equal(service.accepts(undefined),false);
  const post=(id,type)=>service.receive({message:{chat:{id,type},from:{id},date,text}});
  await post(42,'group');await post(41,'private');
  assert.equal(writes,0);
  await post(42,'private');await post(42,'private');
  assert.equal(writes,1);
  const code=createHmac('sha256',key).update(String(Math.floor(date/900))).digest('hex').slice(0,32);
  assert.equal(await service.admin({action:'read'}),null);
  const write={code,action:'birthday',id:'staff',name:'Тест'};
  assert.equal(await service.admin({...write,date:'31.02'}),null);
  assert.equal((await service.admin({...write,date:'29.02'})).birthdays.staff.date,'29.02');
  assert.deepEqual((await service.admin({...write,date:''})).birthdays,{});
});

import {announcement,linkRegistration,registrations,sheetLink,readSheet} from './registration.mjs';
test('Sheet announcement matches only one upcoming event per date and preserves gid',async()=>{
  const now=Date.UTC(2026,11,18);
  const url='https://docs.google.com/spreadsheets/d/example_sheet_12345/edit?gid=42#gid=42';
  const notice=announcement({text:'14.12 в 14.00 Тренинг\n21.12 в 14.00 Тренинг\n'+url,date:now/1000});
  const events=[{sortKey:'2026-12-14'},{sortKey:'2026-12-21'}];
  assert.equal(linkRegistration(events,notice,now),true);
  assert.equal(events[0].sheetUrl,undefined);
  assert.equal(events[1].sheetUrl,url);
  assert.equal(linkRegistration(events,notice,now),false);
  assert.equal(linkRegistration([{sortKey:'2026-12-21'},{sortKey:'2026-12-21'}],notice,now),false);
  assert.equal(announcement({caption:'21.12 Ссылка',caption_entities:[{url}],date:now/1000}).sheetUrl,url);
  assert.equal(sheetLink(url.replace('google.com','google.com.example.org')),undefined);
  await assert.rejects(readSheet(events[1],async()=>Response.redirect('https://example.org')));
  const csv='"14.12 красное\n14.00",,"21.12 белое\n14.00",,,не могу ни в один из дней,\r\nА,Трубная,Б,труба ,,В,Трубная\r\n,,Г,Другой';
  assert.deepEqual(registrations(csv,events[1]).map(e=>[e.name,e.declined]),[['Б',false],['В',true]]);
  assert.throws(()=>registrations(csv,{sortKey:'2026-12-22'}));
});

test('Manual events share the private bot calendar and require valid dates',async()=>{
  let state={};
  const key=randomBytes(32).toString('hex');
  const service=calendarService({read:async()=>structuredClone(state),save:async s=>{state=s;return true;}},{key},()=>0);
  const code=createHmac('sha256',key).update('0').digest('hex').slice(0,32);
  const event={title:'Курс',type:'training',sortKey:'2027-02-28'};
  const create=(patch={})=>service.admin({code,action:'create',event:{...event,...patch}});
  assert.equal(await create({sortKey:'2027-02-29'}),null);
  assert.equal(await create({title:'<img>'}),null);
  assert.equal(await create({sheetUrl:'javascript:abc'}),null);
  await create();await create();
  const events=Object.values(state.calendar.events);
  assert.equal(events.length,1);
  assert.equal(events[0].day,'28');
  assert.equal(events[0].mon,'фев');
});

test('Event answers are bound to a verified profile. Only the owner report includes reasons',async()=>{
  const {state,service}=fixture();
  const id='tg-'+'f'.repeat(24);
  state.calendar={events:{[id]:{id,sortKey:'2099-12-01',sheetUrl:'https://example.org'}},birthdays:{}};
  const a=await service.access(1,pins[0]),b=await service.access(2,pins[1]);
  const reply=(status,reason)=>service.action(a.session,{action:'eventResponse',id,status,reason,
    period:a.pilot.config.key,employee:'demo1'});
  assert.equal((await reply('declined','  ')).error,'conflict');
  const message='Семейные обстоятельства';
  const res=await reply('declined',message);
  assert.equal(res.pilot.events[0].myResponse,'declined');
  assert.ok(!JSON.stringify(res).includes(message));
  const other=await service.action(b.session,{action:'read'});
  assert.equal(other.pilot.events[0].myResponse,null);
  assert.ok(!JSON.stringify(other).includes(message));
  const secret=randomBytes(32).toString('hex');
  const admin=calendarService({read:async()=>state},{key:secret},()=>0);
  const code=createHmac('sha256',secret).update('0').digest('hex').slice(0,32);
  assert.equal(await admin.admin({action:'responses',id}),null);
  assert.ok(!JSON.stringify(await admin.admin({action:'read',code})).includes(message));
  const report=async()=> (await admin.admin({action:'responses',id,code})).answers;
  assert.equal((await report())[0].reason,message);
  assert.equal((await report())[1].status,'waiting');
  await reply('clear');
  assert.equal((await report())[0].reason,'');
  await Promise.all([reply('coming'),reply('coming')]);
  assert.equal((await report()).filter(x=>x.status==='coming').length,1);
  state.calendar.events[id].past=true;
  assert.equal((await reply('coming')).error,'conflict');
});

import {googleSheets,layout} from './sheets.mjs';
import {generateKeyPairSync} from 'node:crypto';
test('Sheets writes raw strings at the end of the right sheet without editing existing ranges',async()=>{
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const replies=[];
  const sheets=googleSheets({private_key:privateKey,client_email:'test@example.org'},async (url,options)=>{
    if(url.endsWith('/token'))return Response.json({access_token:'fake',expires_in:3600});
    replies.push(JSON.parse(options.body));
    return Response.json({});
  });
  const event={sortKey:'2026-12-21'};
  const data={sheets:[{properties:{sheetId:12},merges:[{startRowIndex:0,endRowIndex:1,startColumnIndex:2,endColumnIndex:4}],
    data:[{rowData:[{values:[{},{},{formattedValue:'21.12 Тренинг'}]},{values:[{},{},{formattedValue:'Тест Иван'},{formattedValue:'Трубная'}]}]}]}]};
  const target=layout(data,event,'12','Иван Тест');
  assert.equal(target.matches,1);
  assert.throws(()=>layout(data,event,'3'));
  assert.throws(()=>layout(data,{sortKey:'2026-12-15'},'12'));
  await sheets.append({...target,file:'fixture'},'Иван Тест');
  assert.deepEqual(replies,[{requests:[{appendCells:{sheetId:12,rows:[{values:[{},{},{userEnteredValue:{stringValue:'Иван Тест'}},{userEnteredValue:{stringValue:'Трубная'}}]}],fields:'userEnteredValue'}}]}]);
});
test('Live bookings require explicit permission and confirmation, no duplicate after ambiguous network loss',async()=>{
  const {state}=fixture();
  const id='tg-'+'a'.repeat(24);
  const event={id,sortKey:'2099-12-21',sheetUrl:'https://docs.google.com/spreadsheets/d/example_sheet_12345/edit'};
  state.calendar={events:{[id]:event}};
  state.roster[0].name='Иван Тест';
  const store={read:async()=>structuredClone(state),save:async s=>{
    if(s.version!==state.version)return false;
    Object.assign(state,structuredClone(s),{version:s.version+1});return true;
  }};
  let writes=0,matches=0;
  const sheets={inspect:async()=>({matches}),append:async()=>{writes++;throw Error('timeout');}};
  const service=accessService(store,key,Date.now,sheets);
  const {session}=await service.access(1,pins[0]);
  const cmd={action:'book',id,name:'Иван Тест',sheetUrl:event.sheetUrl};
  assert.ok((await service.action(session,cmd)).error);
  state.roster[0].liveSheets=true;
  assert.ok((await service.action(session,{...cmd,name:'Некто Другой'})).error);
  assert.equal(writes,0);
  await Promise.all([service.action(session,cmd),service.action(session,cmd)]);
  assert.equal(writes,1);
  assert.equal((await service.action(session,cmd)).pilot.events[0].myResponse,'pending');
  matches=1;
  assert.equal((await service.action(session,cmd)).pilot.events[0].myResponse,'booked');
  assert.equal(writes,1);
});

test('A reviewed namesake never exempts a different person, changed row, or exact duplicate',async()=>{
  const {state}=fixture();
  const id='tg-'+'b'.repeat(24);
  const event={id,sortKey:'2099-12-21',sheetUrl:'https://docs.google.com/spreadsheets/d/example_sheet_12345/edit'};
  state.calendar={events:{[id]:event}};
  const person=state.roster[0];
  Object.assign(person,{name:'Иван Петров',liveSheets:true});
  const data={sheets:[{properties:{sheetId:12},merges:[{startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:2}],
    data:[{rowData:[{values:[{formattedValue:'21.12 Курс'}]},{values:[{formattedValue:'Петров С'},{formattedValue:'Трубная'}]}]}]}]};
  const rows=data.sheets[0].data[0].rowData;
  const inspect=()=>layout(data,event,'12',person.name);
  const hash=inspect().conflicts[0].hash;
  let writes=0;
  const store={read:async()=>structuredClone(state),save:async s=>{Object.assign(state,s);return true;}};
  const sheets={inspect,append:async()=>{writes++;rows.push({values:[{formattedValue:person.name},{formattedValue:'Трубная'}]});}};
  const service=accessService(store,key,Date.now,sheets);
  const {session}=await service.access(1,pins[0]);
  const book=()=>service.action(session,{action:'book',id,name:person.name,sheetUrl:event.sheetUrl});
  state.calendar.otherPeople={demo1:{[id]:hash}};
  assert.equal((await book()).error,'ambiguous');
  state.calendar.otherPeople.demo0={[id]:hash};
  rows[1].values[0].formattedValue='Петров А';
  assert.equal((await book()).error,'ambiguous');
  rows[1].values[0].formattedValue='Петров С';
  assert.equal((await book()).pilot.events[0].myResponse,'booked');
  assert.equal(writes,1);
  assert.equal(rows[1].values[0].formattedValue,'Петров С');
  assert.equal(inspect().matches,1);
});

test('Slash dates in WELCOME announcement resolve to December tab and respect a totals row',async()=>{
  const text='Даты встреч: \n\n20/12 в 12:00\n23/12 в 12:00\n25/12 в 12:00\nhttps://docs.google.com/spreadsheets/d/example_sheet_12345/edit?usp=sharing';
  const date=Date.UTC(2026,11,18);
  const notice=announcement({text,date:date/1000});
  assert.deepEqual([...notice.keys],['2026-12-20','2026-12-23','2026-12-25']);
  const cols=[2,4,6];
  const row=values=>({values:values.map(formattedValue=>({formattedValue}))});
  const sheet={properties:{sheetId:2,title:'Декабрь 26'},merges:cols.map(i=>({startRowIndex:2,endRowIndex:3,startColumnIndex:i,endColumnIndex:i+2})),
    data:[{rowData:[{},{},row(['','','20.12\n12.00','','23.12','','25.12']),row(['','','ФИО','Точка','ФИО','Точка','ФИО','Точка']),
      {values:Array.from({length:8},()=>({userEnteredValue:{formulaValue:'=COUNT()'}}))}]}]};
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const api=googleSheets({private_key:privateKey,client_email:'test@example.org'},async url=>url.endsWith('/token')?
    Response.json({access_token:'test',expires_in:3600}):Response.json({sheets:[{...sheet,properties:{sheetId:0,title:'Декабрь 24'}},sheet]}));
  const result=await api.resolve(notice);
  assert.ok(result.sheetUrl.endsWith('?gid=2#gid=2'));
  assert.equal(result.manual,true);
  const events=Object.fromEntries([...notice.keys].map(sortKey=>[sortKey,{sortKey}]));
  const state={calendar:{events}};
  const service=calendarService({read:async()=>state,save:async()=>true},{owner:'42'},()=>date,api);
  const update={message:{from:{id:42},chat:{id:42,type:'private'},date:date/1000,text}};
  assert.equal(await service.receive(update),'linked');
  assert.equal(await service.receive(update),'unchanged_or_no_unique_event');
  assert.ok(Object.values(events).every(e=>e.sheetUrl===result.sheetUrl&&e.manualSheet));
  const csv=',,,,\n,,,,\n,,20.12,,23.12,,25.12,,Не могу  ни в один из дней\n,,ФИО,Точка,ФИО,Точка,ФИО,Точка\n,,,,Сотрудник,Трубная,,,Другой,труба';
  assert.deepEqual(registrations(csv,events['2026-12-23']).map(r=>[r.row,r.declined]),[[5,false],[5,true]]);
});

test('PIN index filters candidates, never replaces verification and survives rotation',async()=>{
  const {state,service}=fixture(key);
  const index=pinIndex(key);
  const [a,b]=state.roster;
  a.lookup=index.create(a,pins[0]);
  b.lookup=index.create(b,pins[0]); // incorrect hint must never grant access
  assert.equal(index.candidate(a,pins[1]),false);
  assert.equal(pinIndex(key+'rotated').candidate(a,pins[1]),true);
  assert.equal(index.candidate({...a,hash:b.hash},pins[1]),true);
  assert.equal(index.candidate({...a,lookup:null},pins[1]),true);
  const result=await service.access('100',pins[0]);
  assert.equal(result.pilot.self,a.id);
  assert.ok(!JSON.stringify(result).includes(a.lookup.tag));
  assert.equal((await service.access('101',pins[0])).error,'denied');
  delete state.roster[1].lookup;
  assert.equal((await service.access('101',pins[1])).pilot.self,b.id);
});
