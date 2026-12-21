import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';

import {makePin,validPin,matchesPin} from '../server/pin.mjs';

const require = createRequire(import.meta.url);
const endpoint='https://firestore.googleapis.com/v1/projects/scheduletrubnaya/databases/(default)/documents/hivAuth/registry';

async function registry(change) {
  const t=require('firebase-tools/lib/configstore').configstore.get('tokens');
  const token=t.expires_at>Date.now()+60000?t:await require('firebase-tools/lib/auth').getAccessToken(t.refresh_token,[]);
  const params=new URLSearchParams();
  if(change) {
    params.set('currentDocument.updateTime',change.updateTime);
    for(const field of Object.keys(change.fields)) params.append('updateMask.fieldPaths',field);
  }
  const response=await fetch(endpoint+'?'+params,{
    method:change?'PATCH':'GET',signal:AbortSignal.timeout(15000),redirect:'error',
    headers:{Authorization:'Bearer '+token.access_token,'Content-Type':'application/json'},
    body:change?JSON.stringify({fields:change.fields}):undefined
  });
  if([409,412].includes(response.status))throw Error('Stale');
  if(!response.ok) throw Error('Registry unavailable');
  return response.json();
}

const decode=(doc,key)=>JSON.parse(doc.fields[key].stringValue);
const encode=value=>({stringValue:JSON.stringify(value)});
const validName=name=>/^[\p{L}][\p{L} .-]{0,31}$/u.test(name);
export async function changes(doc,input) {
  const old=decode(doc,'roster').filter(a=>!a.work), links=decode(doc,'links');
  if (![0,2].includes(old.length)||input.get('version')!==doc.updateTime) throw Error('Stale');
  const roster=[];
  for(const i of [0,1]) {
    const name=input.get('name'+i)?.trim().replace(/ +/g,' ');
    let pin=input.get('pin'+i);
    if(!name||!validName(name)||(!old[i]&&!pin)||(pin&&!validPin(pin))) throw Error('Invalid');
    const active=input.has('active'+i);
    const id=old[i]?.id||randomUUID();
    if(pin && old[i] && await matchesPin(pin,old[i]))pin='';
    if(pin||!active) for(const [key,link] of Object.entries(links)) if(link.id===id)delete links[key];
    const {salt,hash}=pin?await makePin(pin):old[i];
    const liveSheets=input.has('live'+i);
    if(liveSheets&&!active)throw Error('Inactive'+i);
    if(liveSheets&&!/^\p{L}[\p{L}-]+ +\p{L}[\p{L} -]+$/u.test(name))throw Error('FullName'+i);
    roster.push({id,name,active,salt,hash,liveSheets});
  }
  if(roster[0].name.toLowerCase()===roster[1].name.toLowerCase())throw Error('Duplicate');
  for(const i of [0,1]) {
    const pin=input.get('pin'+i);
    if(pin&&await matchesPin(pin,roster[1-i]))throw Error('Duplicate');
  }
  const team=decode(doc,'roster').filter(a=>a.work);
  for(const a of team)for(const i of [0,1]){
    const pin=input.get('pin'+i);
    if(pin&&await matchesPin(pin,a))throw Error('Duplicate');
  }
  const fields={roster:encode([...roster,...team]),links:encode(links)};
  if(old.some((a,i)=>a.active!==roster[i].active))fields.demo=encode({calendar:decode(doc,'demo').calendar,responses:decode(doc,'demo').responses,work:decode(doc,'demo').work});
  return {fields,updateTime:doc.updateTime};
}

function page(doc,warning='',input=null) {
  const roster=decode(doc,'roster').filter(a=>!a.work), links=Object.values(decode(doc,'links'));
  if(![0,2].includes(roster.length)||roster.some(a=>!validName(a.name)))throw Error('Invalid registry');
  return `<style>body{background:#10141a;color:white;font:16px/1.5 system-ui;max-width:680px;margin:6vh auto;padding:18px}
  section{background:#202832;border-radius:20px;padding:22px;margin:14px 0}b{color:#74e3be}
  input,button{padding:12px;border:0;border-radius:10px;font:inherit;margin:6px 6px 8px 0;max-width:90%}
  label{display:block}button{background:#74e3be;font-weight:bold;cursor:pointer}</style>
  <b>HiV · Только на этом Mac</b><h1>Тестовые сотрудники</h1>
  ${warning?`<p role="alert" style="color:#ffb496">${warning}</p>`:''}
  Для записи укажи имя и фамилию через пробел. Чтобы сохранить текущий PIN и привязку, оставь поле PIN пустым.
  Первый вход закрепит карточку за Telegram. Новый PIN сбросит привязку.
  <form method="post" autocomplete="off"><input type="hidden" name="version" value="${doc.updateTime}">
  ${[0,1].map(i=>{
    const a=roster[i];
    const draft=input?.get('name'+i)?.trim();
    const name=draft&&validName(draft)?draft:a?.name||['Первый Тест','Второй Тест'][i];
    const live=input?input.has('live'+i):a?.liveSheets;
    const active=input?input.has('active'+i):a?.active!==false;
    return `<section><b>Телефон ${i+1} · ${links.some(l=>l.id===a?.id)?'Telegram привязан':'нет привязки'}</b>
    <label>Имя и фамилия <input placeholder="Иван Петров" required maxlength="32" name="name${i}" value="${name}"></label>
    <label>PIN <input type="password" autocomplete="new-password" pattern="[0-9]{8}" inputmode="numeric" maxlength="8" name="pin${i}" ${a?'placeholder="Пусто — без изменений"':'required'}></label>
    <label><input type="checkbox" name="active${i}" ${active?'checked':''}>Вход разрешён</label>
    <label><input type="checkbox" name="live${i}" ${live?'checked':''}>Разрешить реальную запись в таблицы сети</label>
    Только для настоящего имени и фамилии. После подтверждения имя и «Трубная» увидят участники общей таблицы.</section>`;
  }).join('')}
  Изменение разрешения на вход очистит тестовый график и пожелания. Отключение также сбросит привязку.<br>
  <button>Сохранить обе карточки</button></form>`;
}

export async function launch(store=registry) {
  const path='/'+randomUUID();
  let origin;
  const server=createServer(async(req,res)=>{
    const send=(status,html)=>{
      res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
        'Referrer-Policy':'strict-origin','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"});
      res.end('<!doctype html><meta charset="utf-8"><title>HiV · Тест</title>'+html);
    };
    if(req.url!==path||'http://'+req.headers.host!==origin) return send(404,'');
    let doc,input;
    try {
      if(req.method==='GET')return send(200,page(await store()));
      if(req.method!=='POST'||req.headers.origin!==origin||
        req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return send(403,'');
      let body='';
      req.setEncoding('utf8');
      for await(const part of req){body+=part;if(body.length>2048)return send(413,'');}
      doc=await store();
      input=new URLSearchParams(body);
      const change=await changes(doc,input);
      await store(change);
      send(200,'<h2>Карточки сохранены</h2>Закрой и заново открой Mini App через @HiV_MiniApp_bot. Если Telegram уже привязан, PIN вводить не нужно.');
      server.close();
    } catch (error) {
      const field=error.message.match(/^(FullName|Inactive)([01])$/);
      const warning=field?'Телефон '+(Number(field[2])+1)+' — '+(field[1]==='FullName'?
        'для записи укажи имя и фамилию через пробел, например Иван Петров.':
        'сначала разреши вход или отключи запись в таблицы.'):
        error.message==='Duplicate'?'Имена и PIN двух карточек должны отличаться.':
        error.message==='Invalid'?'Проверь имя и PIN. Новый PIN должен состоять из восьми цифр.':'';
      if(warning&&doc)return send(409,page(doc,warning,input));
      const message=error.message==='Stale'?'Данные обновились, пока форма была открыта. Проверь актуальные карточки.':
        'Не удалось получить подтверждение от Firebase. Проверь подключение и вход в аккаунт.';
      send(409,message+' <a href="'+path+'">Открыть форму заново</a>');
    }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  setTimeout(()=>server.close(),600000).unref();
  return {server,url:origin+path};
}

if(import.meta.main){
  const {url}=await launch();
  console.log('Форма откроется в браузере на 10 минут. Закрой это окно для отмены.');
  spawn('/usr/bin/open',[url]);
}
