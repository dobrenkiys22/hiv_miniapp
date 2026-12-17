import {createHash,sign} from 'node:crypto';
import {dateHeader,sheetLink} from './registration.mjs';

const root='https://sheets.googleapis.com/v4/spreadsheets/';
const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
const normalize=s=>s.trim().toLowerCase().replace(/ё/g,'е').split(/\s+/).sort().join(' ');

export function layout(data,event,gid,name=''){
  const sheet=gid===null?data.sheets[0]:data.sheets.find(s=>s.properties.sheetId===+gid);
  if(!sheet||sheet.properties.hidden||sheet.protectedRanges?.some(r=>!r.warningOnly&&!r.requestingUserCanEdit))
    throw Error('Sheet unavailable');
  const rows=sheet.data[0].rowData;
  const grid=rows.map(row=>(row.values||[]).map(v=>v.formattedValue||''));
  const {index:header,col,start}=dateHeader(grid,event.sortKey);
  if(col>100||!sheet.merges?.some(m=>m.startRowIndex===header&&m.endRowIndex===header+1&&
    m.startColumnIndex===col&&m.endColumnIndex===col+2))throw Error('Unknown template');
  const manual=rows.slice(start).some(row=>row.values?.[col]?.userEnteredValue?.formulaValue);
  const branch=s=>['труба','трубная'].includes(s.trim().toLowerCase());
  let matches=0;
  const conflicts=[];
  for(const [index,row] of rows.slice(start).entries()){
    const n=row.values?.[col]?.formattedValue||'';
    const b=row.values?.[col+1]?.formattedValue||'';
    if(!name||!branch(b)||!n.trim())continue;
    if(normalize(n)===normalize(name))matches++;
    else if(normalize(n).split(' ').some(word=>normalize(name).split(' ').includes(word))){
      // A reviewed namesake is specific to this sheet, event, person, column and row contents.
      const hash=createHash('sha256').update(JSON.stringify([
        event.id,event.sheetUrl,event.sortKey,sheet.properties.sheetId,col,index+start+1,n,b,name
      ])).digest('hex');
      conflicts.push({row:index+start+1,hash});
    }
  }
  return {sheetId:sheet.properties.sheetId,col,manual,matches,ambiguous:conflicts.length>0,conflicts};
}

export function googleSheets(credentials,request=fetch){
  let token,expires=0;
  async function access(){
    if(Date.now()<expires)return token;
    const iat=Math.floor(Date.now()/1000);
    const aud='https://oauth2.googleapis.com/token';
    const payload=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:credentials.client_email,
      scope:'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.metadata.readonly',
      aud,iat,exp:iat+3600});
    const assertion=payload+'.'+sign('RSA-SHA256',Buffer.from(payload),credentials.private_key).toString('base64url');
    const r=await request(aud,{redirect:'error',method:'POST',signal:AbortSignal.timeout(8000),
      body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
    if(!r.ok)throw Error('Sheets authentication failed');
    const data=await r.json();
    if(!data.access_token)throw Error('Missing token');
    token=data.access_token;
    expires=(iat+data.expires_in-120)*1000;
    return token;
  }
  async function call(url,body){
    const bearer=await access();
    const res=await request(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+bearer,
      'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(10000),
      body:body?JSON.stringify(body):undefined});
    if(!res.ok)throw Error('Google unavailable');
    return res.json();
  }
  async function inspect(event,name){
    const url=new URL(sheetLink(event.sheetUrl));
    const file=url.pathname.split('/')[3];
    const fields='sheets(properties(sheetId,hidden),merges,protectedRanges(requestingUserCanEdit,warningOnly),data(rowData(values(formattedValue,userEnteredValue(formulaValue)))))';
    const [meta,data]=await Promise.all([
      call('https://www.googleapis.com/drive/v3/files/'+file+'?fields=trashed,capabilities(canEdit,canModifyContent)&supportsAllDrives=true'),
      call(root+file+'?fields='+encodeURIComponent(fields))
    ]);
    if(meta.trashed||!meta.capabilities?.canEdit||!meta.capabilities?.canModifyContent)throw Error('Read only');
    return {file,...layout(data,event,url.searchParams.get('gid'),name)};
  }
  async function append(target,name){
    const values=Array.from({length:target.col},()=>({}));
    for(const stringValue of [name,'Трубная'])values.push({userEnteredValue:{stringValue}});
    // Append after ALL data, never overwrite a hole in a shared table. No blind retries.
    await call(root+target.file+':batchUpdate',{requests:[{appendCells:{
      sheetId:target.sheetId,rows:[{values}],fields:'userEnteredValue'
    }}]});
  }
  async function resolve(notice){
    const url=new URL(notice.sheetUrl);
    const file=url.pathname.split('/')[3];
    const fields='sheets(properties(sheetId,hidden,title),merges,data(rowData(values(formattedValue,userEnteredValue(formulaValue)))))';
    const data=await call(root+file+'?fields='+encodeURIComponent(fields));
    const gid=url.searchParams.get('gid');
    const choices=[];
    for(const sheet of data.sheets){
      const {sheetId,title}=sheet.properties;
      if(gid!==null&&String(sheetId)!==gid)continue;
      const year=title?.match(/(?:^|[\s'’(])(?:20)?(\d{2})\s*\)?$/)?.[1];
      try{
        const targets=[...notice.keys].map(sortKey=>{
          if(year&&year!==sortKey.slice(2,4))throw Error('Archive');
          return layout({sheets:[sheet]},{sortKey},String(sheetId));
        });
        if(targets.length)choices.push({sheetId,manual:targets.some(t=>t.manual)});
      }catch{continue;}
    }
    if(choices.length!==1)return null;
    const {sheetId,manual}=choices[0];
    url.searchParams.set('gid',sheetId);
    url.hash='gid='+sheetId;
    return {...notice,sheetUrl:url.href,manual};
  }
  return {inspect,append,resolve};
}
