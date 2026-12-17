let code='';
export const hasCalendarCode=()=>Boolean(code);
export function lockCalendar(){
  code='';
  calendar={events:{},birthdays:{}};
  document.getElementById('events-admin-list')?.replaceChildren();
}
export let calendar={birthdays:{},events:{}};
export async function changeCalendar(change={action:'read'}){
  if(!code)code=prompt('На рабочем столе Mac открой «ХиВ — календарь», затем вставь временный код (⌘V).')?.trim();
  if(!code)throw Error('Календарь закрыт');
  const response=await fetch('https://hiv-miniapp-api.onrender.com/calendar',{
    method:'POST',redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
    body:JSON.stringify({...change,code}),signal:AbortSignal.timeout(90000)
  });
  if(!response.ok){
    if(response.status===403)lockCalendar();
    throw Error('Проверь код календаря и соединение');
  }
  const data=await response.json();
  if(change.action==='sheetCheck')return data;
  if(change.action==='responses')return data.answers;
  if(change.action==='attendance')return data.entries;
  calendar=data;
}
export function validBirthday(s){
  if(!/^\d{2}\.\d{2}$/.test(s))return false;
  const [day,month]=s.split('.').map(Number);
  const d=new Date(Date.UTC(2000,month-1,day));
  return d.getUTCMonth()===month-1&&d.getUTCDate()===day;
}
