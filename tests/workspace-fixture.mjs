import {workspace} from '../server/workspace.mjs';

export const now=Date.UTC(2026,11,21),period='2026_Декабрь_16-31',jan='2027_январь_1-15';
const previous={year:2026,month:'Декабрь',periodStart:16,periodEnd:31};
export function fixture(){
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
