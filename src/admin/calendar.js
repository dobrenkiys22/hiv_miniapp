let unlocked=false;
export const hasCalendarCode=()=>unlocked;
export function lockCalendar(){
  document.getElementById('team-dialog')?.close();
  unlocked=false;
  calendar={events:{},birthdays:{}};
  document.getElementById('events-admin-list')?.replaceChildren();
}
export let calendar={birthdays:{},events:{}};
export async function changeCalendar(change={action:'read'}){
  const ownerToken=await firebase.auth().currentUser?.getIdToken();
  if(!ownerToken)throw Error('Войди через Google');
  const response=await fetch('https://hiv-miniapp-api.onrender.com/calendar',{
    method:'POST',redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
    body:JSON.stringify({...change,ownerToken}),signal:AbortSignal.timeout(90000)
  });
  if(!response.ok){
    if(response.status===403)lockCalendar();
    throw Error('Проверь вход через Google и соединение');
  }
  const data=await response.json();
  if(change.action==='teamAccess'){
    if(!Array.isArray(data.accounts))throw Error(({changed:'Доступ уже изменился. Обнови список.',missing:'Карточка не найдена.',role:'Проверь должность в карточке.',removed:'Аккаунт удалён.'})[data.error]||'Доступ не обновлён. Проверь подключение и обнови список.');
    return data;
  }
  unlocked=true;
  if(change.action==='checkNotices')return data;
  if(change.action==='sheetCheck')return data;
  if(change.action==='participants'){
    if(!Array.isArray(data.participants))throw Error('Не удалось получить записи');
    return data.participants;
  }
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
