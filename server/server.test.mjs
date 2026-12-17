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

test('Only a signed launch with an explicit grant receives a profile', async t => {
  const { createHash } = await import('node:crypto');
  const digest = s => createHash('sha256').update(s).digest('hex');
  const grants = {};
  const server = createApp(() => key, grants);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const post = (body, origin = 'https://dobrenkiys22.github.io') =>
    fetch('http://127.0.0.1:' + server.address().port + '/telegram/access',
      { method:'POST', headers:{origin}, body });
  assert.equal((await post(raw, 'https://example.org')).status, 403);
  const pending = await (await post(raw)).json();
  assert.match(pending.code, /^[A-F0-9]{24}$/);
  assert.equal(pending.profiles, undefined);
  const profiles = [digest('employee:alice')];
  grants[digest(pending.code)] = profiles;
  assert.equal((await post(pending.code)).status, 401);
  assert.equal((await post(raw + '&role=manager')).status, 401);
  assert.deepEqual(await (await post(raw)).json(), {profiles});
});

test('Pilot profiles apply only to the confirmed Telegram identity',async () => {
  const { resolveAccess } = await import('./access.mjs');
  const { createHash } = await import('node:crypto');
  const { pilotConfig } = await import('./access.mjs');
  assert.equal(pilotConfig('bad'),null);
  assert.equal(pilotConfig('{}'),null);
  assert.equal(pilotConfig(JSON.stringify({identity:'a'.repeat(64),profiles:['b'.repeat(64)]})).profiles.length,1);
  const testAccount = {identity: createHash('sha256').update('hiv:pilot:v1:42').digest('hex'), profiles:['test']};
  assert.deepEqual(resolveAccess(42,key,{},testAccount), {profiles:['test']});
  assert.equal(resolveAccess(43,key,{},testAccount).profiles, undefined);
});
