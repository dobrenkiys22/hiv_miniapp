const base='https://firestore.googleapis.com/v1/projects/scheduletrubnaya/databases/(default)/documents';
function decode(v){
  if(v.mapValue)return object(v.mapValue.fields);
  if(v.arrayValue)return (v.arrayValue.values||[]).map(decode);
  if('integerValue' in v)return Number(v.integerValue);
  if('nullValue' in v)return null;
  return v.stringValue??v.booleanValue??v.doubleValue??v.timestampValue;
}
function object(fields){
  return Object.fromEntries(Object.entries(fields||{}).map(([k,v])=>[k,decode(v)]));
}
function encode(value){
  if(value===null)return {nullValue:null};
  if(Array.isArray(value))return {arrayValue:{values:value.map(encode)}};
  if(typeof value==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encode(v)]))}};
  if(typeof value==='string')return {stringValue:value};
  if(typeof value==='boolean')return {booleanValue:value};
  if(Number.isSafeInteger(value))return {integerValue:String(value)};
  throw Error('Unsupported value');
}
export function workStorage(send){
  let staff,until=0;
  return {
    invalidateStaff(){staff=undefined;},
    async getDoc(path){
      const response=await send(base+'/'+path.split('/').map(encodeURIComponent).join('/'));
      if(response.status===404)return null;
      if(!response.ok)throw Error('Document unavailable');
      const d=await response.json();
      return {data:object(d.fields),version:d.updateTime};
    },
    async staff(){
      if(staff&&Date.now()<until)return staff;
      const r=await send(base+'/employees?pageSize=100');
      if(!r.ok)throw Error('Roster unavailable');
      const data=await r.json();
      if(data.nextPageToken)throw Error('Roster incomplete');
      staff=Object.fromEntries((data.documents||[]).map(d=>[d.name.split('/').pop(),object(d.fields)]));
      until=Date.now()+60000;
      return staff;
    },
    async commitWork(s,changes,dutyCheck){
      const demo=JSON.stringify({...s.demo,calendar:s.calendar,responses:s.responses,work:s.work,teamAccess:s.teamAccess});
      if(Buffer.byteLength(demo)>131072)return false;
      const docs=[{path:'hivAuth/registry',version:s.version,data:{demo},mask:['demo']},...changes];
      const writes=docs.map(({path,data,version,mask})=>({
        update:{name:base.slice(base.indexOf('projects/'))+'/'+path,fields:encode(data).mapValue.fields},
        currentDocument:version?{updateTime:version}:{exists:false},
        ...(mask?{updateMask:{fieldPaths:mask}}:{})
      }));
      // Recheck the separate duty roster in the transaction, even if it did not exist.
      let transaction;
      if(dutyCheck){
        const begin=await send(base+':beginTransaction',{method:'POST',body:'{}'});
        if(!begin.ok)throw Error('Transaction unavailable');
        transaction=(await begin.json()).transaction;
        if(!transaction)throw Error('Missing transaction');
        const doc=await send(base+'/'+dutyCheck.path+'?transaction='+encodeURIComponent(transaction));
        const version=doc.ok?(await doc.json()).updateTime:undefined;
        if((!doc.ok&&doc.status!==404)||version!==dutyCheck.version){
          await send(base+':rollback',{method:'POST',body:JSON.stringify({transaction})});
          return false;
        }
      }
      const r=await send(base+':commit',{method:'POST',body:JSON.stringify({writes,transaction})});
      if([409,412].includes(r.status))return false;
      if(!r.ok)throw Error('Commit unavailable');
      if(changes.some(c=>c.path.startsWith('employees/')))until=0;
      return true;
    }
  };
}
