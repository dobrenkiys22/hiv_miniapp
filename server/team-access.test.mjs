import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarService} from './calendar.mjs';
import {accessService} from './access.mjs';
import {applyAccess} from './team-access.mjs';
import {fixture,now} from '../tests/workspace-fixture.mjs';

function setup(){
  const {store,s}=fixture();
  const key='t'.repeat(40);
  s.roster=s.roster.filter(a=>a.id!=='b');
  store.teamPerson=async(role,id)=>({name:id==='m'?'Мира':'Ася'});
  store.read=async()=>{
    const snapshot=structuredClone(s);
    applyAccess(snapshot.roster,snapshot.teamAccess);
    return snapshot;
  };
  store.save=async snapshot=>{
    const {roster,...fields}=snapshot;
    Object.assign(s,structuredClone(fields));
    return true;
  };
  const calendar=calendarService(store,{key},()=>now,null,async token=>token==='owner');
  const admin=(operation,id='a',revision='',role='employee',ownerToken='owner')=>
    calendar.admin({action:'teamAccess',operation,id,revision,role,ownerToken});
  return {s,admin,store,service:accessService(store,key,()=>now,null,key)};
}

test('Владелец выдаёт PIN новому сотруднику, меняет его, отвязывает Telegram и блокирует повторный вход',async()=>{
  const {admin,service,s}=setup();
  const issue=await admin('issue','b');
  assert.ok(/^\d{8}$/.test(issue.pin));
  assert.ok(!Object.hasOwn(s.teamAccess.b,'pin'));
  const first=await service.access(1001,issue.pin);
  assert.equal(first.pilot.self,'b');
  assert.doesNotMatch(JSON.stringify(first.pilot),/teamAccess|lookup|salt|hash/);
  const list=await admin('list');
  assert.doesNotMatch(JSON.stringify(list),/chatId|nonce|lookup|salt|hash|"pin"/);
  const entry=result=>result.accounts.find(a=>a.id==='b');
  assert.ok(entry(list).linked&&entry(list).notifications);
  assert.equal((await admin('issue','b')).error,'changed');
  const reset=await admin('issue','b',entry(list).revision);
  assert.equal((await service.action(first.session,{action:'read'})).error,'denied');
  assert.equal((await service.access(1001,issue.pin)).error,'denied');
  const second=await service.access(1002,reset.pin);
  assert.equal(second.pilot.self,'b');
  const unlink=await admin('unlink','b',entry(reset).revision);
  assert.ok(!entry(unlink).linked&&!entry(unlink).issued&&!entry(unlink).blocked);
  assert.equal((await service.access(1002,reset.pin)).error,'denied');
  assert.equal((await service.action(second.session,{action:'read'})).error,'denied');
  const restored=await admin('issue','b',entry(unlink).revision);
  const active=await service.access(1003,restored.pin);
  const block=await admin('block','b',entry(restored).revision);
  assert.ok(entry(block).blocked&&!entry(block).notifications);
  assert.equal((await service.action(active.session,{action:'read'})).error,'denied');
  assert.equal((await service.access(1003,restored.pin)).error,'denied');
  const reopened=await admin('issue','b',entry(block).revision);
  assert.equal((await service.access(1004,reopened.pin)).pilot.self,'b');
});

test('Управление доступом только владельцу и только для существующей рабочей роли',async()=>{
  const {admin,store,s,service}=setup();
  for(const op of ['list','issue','block','remove','unlink']){
    assert.equal(await admin(op,'a','','employee','stranger'),null);
  }
  assert.equal((await admin('issue','demo')).error,'role');
  assert.equal((await admin('issue','a','','manager')).error,'role');
  assert.equal(await admin('issue','__proto__'),null);
  const result=await admin('issue','m','','manager');
  const manager=await service.access(1011,result.pin);
  assert.ok(manager.pilot.manager);
  await admin('remove','m','','manager');
  assert.equal((await service.action(manager.session,{action:'read'})).error,'denied');
  assert.equal(Object.keys(s.links).length,0);
  store.teamPerson=async()=>null;
  assert.equal((await admin('issue')).error,'missing');
});

import {firestoreStore} from './registry.mjs';
test('Реестр сохраняет закрытые данные отдельно от демо и сверяет должность с карточкой владельца',async()=>{
  const field=value=>({stringValue:JSON.stringify(value)});
  const fields={owner:{stringValue:'service'},roster:field([]),links:field({}),attempts:field({}),demo:field({})};
  const store=firestoreStore({uid:'service'},async(url,options)=>{
    if(url.includes('securetoken.googleapis.com'))return Response.json({user_id:'service',expires_in:3600,id_token:'mock'});
    if(url.includes('/managers/')){
      assert.ok(url.includes('/managers/m?mask.fieldPaths=name'));
      assert.ok(options.headers.Authorization==='Bearer owner');
      return Response.json({fields:{name:{stringValue:'Мира'}}});
    }
    if(options.method==='PATCH'){
      const change=JSON.parse(options.body);
      assert.deepEqual(Object.keys(change.fields),['links','attempts','demo']);
      Object.assign(fields,change.fields);
      return Response.json({});
    }
    return Response.json({fields,updateTime:'stamp'});
  });
  const calendar=calendarService(store,{key:'x'.repeat(40)},()=>now,null,async token=>token==='owner');
  const response=await calendar.admin({action:'teamAccess',operation:'issue',role:'manager',id:'m',revision:'',ownerToken:'owner'});
  assert.ok(response.accounts[0].issued);
  const stored=await store.read();
  assert.equal(stored.roster[0].role,'manager');
  assert.ok(stored.roster[0].hash&&stored.roster[0].lookup);
  assert.deepEqual(stored.demo,{});
  assert.equal((await calendar.admin({action:'read',ownerToken:'owner'})).teamAccess,undefined);
});
