import {createHash} from 'node:crypto';
export function sheetLink(input){
  try{
    const url=new URL(input);
    if(url.origin!=='https://docs.google.com'||url.username||url.password)return;
    const id=url.pathname.match(/^\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]{15,120})(?:\/(?:edit|view|preview)?)?$/)?.[1];
    const gid=new URLSearchParams(url.hash.slice(1)).get('gid')??url.searchParams.get('gid');
    if(!id||gid!==null&&!/^\d{1,12}$/.test(gid))return;
    return 'https://docs.google.com/spreadsheets/d/'+id+'/edit'+(gid===null?'':'?gid='+gid+'#gid='+gid);
  }catch{return;}
}
export function announcement(m){
  const text=m.text||m.caption||'';
  const links=[...(text.match(/https:\/\/docs\.google\.com\/spreadsheets\/[^\s<>"'()]+/gi)||[]).map(u=>u.replace(/[.,!;]+$/,'')),
    ...(m.entities||m.caption_entities||[]).map(e=>e.url)];
  const sheets=[...new Set(links.map(sheetLink).filter(Boolean))];
  if(!sheets.length)return null;
  const time=new Date(m.date*1000+10800000);
  const keys=new Set();
  for(const line of text.split('\n')){
    const match=line.match(/^[^\p{L}\d]*(?:даты? встреч[:\s]+)?(\d{1,2})[./](\d{1,2})(?:[./](20\d\d))?(?=\s|$|[-–—,])/iu);
    if(!match)continue;
    const [,d,mo,y]=match;
    const year=+y||time.getUTCFullYear()+(+mo===1&&time.getUTCMonth()===11?1:+mo===12&&time.getUTCMonth()===0?-1:0);
    if(+mo<1||+mo>12||+d<1||+d>new Date(Date.UTC(year,+mo,0)).getUTCDate())continue;
    keys.add(year+'-'+mo.padStart(2,'0')+'-'+d.padStart(2,'0'));
  }
  return {sheetUrl:sheets.length===1?sheets[0]:null,keys};
}
export function linkRegistration(events,notice,now){
  if(!notice.sheetUrl)return false;
  const today=new Date(now+10800000).toISOString().slice(0,10);
  let changed=false;
  for(const key of notice.keys){
    const choices=Object.values(events).filter(e=>e.sortKey===key);
    if(choices.length!==1)continue;
    const e=choices[0];
    if(e.past||(e.endKey||key)<today||e.sheetUrl)continue;
    e.sheetUrl=notice.sheetUrl;
    if(notice.manual)e.manualSheet=true;
    changed=true;
  }
  return changed;
}

function csvRows(text){
  const rows=[];
  let row=[],field='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){field+='"';i++;}
      else quoted=!quoted;
    }else if(!quoted&&(c===','||c==='\n')){
      row.push(field.trim());field='';
      if(c==='\n'){rows.push(row);row=[];}
    }else field+=c;
  }
  if(quoted)throw Error('Invalid CSV');
  if(row.length||field)rows.push([...row,field.trim()]);
  return rows;
}

export function dateHeader(rows,sortKey){
  const [year,month,day]=sortKey.split('-');
  const matches=[];
  rows.slice(0,8).forEach((headers,index)=>{
    const labels=rows[index+1]||[];
    headers.forEach((value,i)=>{
      const date=value?.trim().match(/^(\d\d?)[./](\d\d?)(?:[./](20\d\d))?(?=\s|$)/);
      if(!date||+date[1]!==+day||+date[2]!==+month||(date[3]&&date[3]!==year))return;
      const labelled=/^(фио|имя)$/i.test(labels[i]?.trim())&&/^(точка|ресторан)$/i.test(labels[i+1]?.trim());
      if(index===0||labelled)matches.push({index,col:i,start:index+(labelled?2:1)});
    });
  });
  if(matches.length!==1)throw Error('Unknown date columns');
  return matches[0];
}

export function registrations(text,event){
  const grid=csvRows(text);
  const {index,col,start}=dateHeader(grid,event.sortKey);
  const no=grid[index].findIndex(x=>/не могу\s+ни в один/i.test(x));
  const rows=grid.slice(start);
  const entries=[];
  for(const i of [col,no]){
    if(i<0)continue;
    rows.forEach((r,n)=>{
      const name=r[i],branch=r[i+1]?.trim().toLowerCase();
      if(!name||!['трубная','труба'].includes(branch))return;
      const key=createHash('sha256').update(JSON.stringify([event.sheetUrl,i,n+start-1,name,branch])).digest('hex').slice(0,24);
      entries.push({name:name.slice(0,120),key,row:n+start+1,declined:i===no});
    });
  }
  return entries;
}

export async function readSheet(event,request=fetch){
  const url=new URL(sheetLink(event.sheetUrl));
  url.pathname=url.pathname.replace(/edit$/,'export');
  url.hash='';
  url.searchParams.set('format','csv');
  const signal=AbortSignal.timeout(15000);
  let response=await request(url,{redirect:'manual',signal});
  if([301,302,303,307,308].includes(response.status)){
    const target=new URL(response.headers.get('location'));
    if(target.protocol!=='https:'||!target.hostname.endsWith('.googleusercontent.com')||target.port||target.username||target.password)throw Error('Restricted sheet');
    response=await request(target,{redirect:'error',signal});
  }
  if(!response.ok||!response.headers.get('content-type')?.startsWith('text/csv'))throw Error('No CSV');
  const chunks=[];
  let size=0;
  for await(const part of response.body){
    if((size+=part.length)>512000)throw Error('Sheet too large');
    chunks.push(part);
  }
  return registrations(Buffer.concat(chunks).toString(),event);
}
