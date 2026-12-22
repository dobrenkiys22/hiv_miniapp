import {applyAccess} from './team-access.mjs';
import {workStorage} from './work-storage.mjs';
const url = 'https://firestore.googleapis.com/v1/projects/scheduletrubnaya/databases/(default)/documents/hivAuth/registry';

export function firestoreStore(credentials, request = fetch) {
  let token, expires = 0;
  async function access() {
    if (Date.now() < expires) return token;
    const r = await request('https://securetoken.googleapis.com/v1/token?key=' + credentials.apiKey, {
      method:'POST', redirect:'error', signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({grant_type:'refresh_token',refresh_token:credentials.refreshToken})
    });
    if (!r.ok) throw Error('Firebase sign-in failed');
    const data = await r.json();
    if (data.user_id !== credentials.uid || !data.id_token) throw Error('Wrong Firebase identity');
    token = data.id_token;
    expires = Date.now() + (Number(data.expires_in)-120)*1000;
    return token;
  }
  async function send(endpoint, options = {}) {
    const bearer = await access();
    const response = await request(endpoint, { ...options, signal: AbortSignal.timeout(12000),
      redirect:'error', headers:{ Authorization:'Bearer '+bearer,'Content-Type':'application/json' } });
    if (response.status === 401) expires = 0;
    return response;
  }
  return {
    ...workStorage(send),
    async teamPerson(role,id,ownerToken){
      const collection=role==='manager'?'managers':'employees';
      const endpoint=url.replace('hivAuth/registry',collection+'/'+encodeURIComponent(id));
      const r=await request(endpoint+'?mask.fieldPaths=name',{
        headers:{Authorization:'Bearer '+ownerToken},redirect:'error',signal:AbortSignal.timeout(10000)
      });
      if(r.status===404)return null;
      if(!r.ok)throw Error('Profile unavailable');
      return {name:(await r.json()).fields?.name?.stringValue};
    },
    async read() {
      const r = await send(url);
      if (!r.ok) throw Error('Registry unavailable');
      const {fields,updateTime} = await r.json();
      if (fields.owner.stringValue !== credentials.uid || !updateTime) throw Error('Invalid registry');
      const value = field => JSON.parse(fields[field].stringValue);
      const {calendar,responses,work,teamAccess,...demo}=value('demo');
      const roster=value('roster');
      applyAccess(roster,teamAccess);
      for(const row of roster)if(row.role==='manager'&&work?.revoked?.includes(row.id))row.active=false;
      return {version:updateTime, roster, links:value('links'),
        attempts:value('attempts'), demo,calendar,responses,work,teamAccess};
    },
    async save(state) {
      // One compare-and-set across all bindings, counters and test shifts.
      const fields = {};
      const params = new URLSearchParams({'currentDocument.updateTime':state.version});
      for (const k of ['links','attempts','demo']) {
        params.append('updateMask.fieldPaths',k);
        fields[k] = {stringValue: JSON.stringify(k==='demo'?{...state.demo,calendar:state.calendar,responses:state.responses,work:state.work,teamAccess:state.teamAccess}:state[k])};
      }
      const r = await send(url+'?'+params, {method:'PATCH', body:JSON.stringify({fields})});
      if (r.ok) return true;
      if ([400,409,412].includes(r.status) &&
          ['ABORTED','FAILED_PRECONDITION'].includes((await r.json()).error?.status)) return false;
      throw Error('Registry update failed');
    }
  };
}
