import { db } from '../../services/firebase.js';
const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
export function upcoming(rows,time=Date.now()){
  const moscow=new Date(time+10800000);
  const year=moscow.getUTCFullYear();
  const today=Date.UTC(year,moscow.getUTCMonth(),moscow.getUTCDate());
  return rows.flatMap(({name,date})=>{
    if(!name||!/^\d\d\.\d\d$/.test(date))return [];
    const [day,month]=date.split('.').map(Number);
    for(let y=year;y<=year+8;y++){
      const next=new Date(Date.UTC(y,month-1,day));
      if(next.getUTCDate()!==day||next.getUTCMonth()!==month-1||next<today)continue;
      const days=(next-today)/86400000;
      return days<=30?[{name,day,month,days}]:[];
    }
    return [];
  }).sort((a,b)=>a.days-b.days||a.name.localeCompare(b.name,'ru'));
}
export function renderBirthdays(){
  const card=document.getElementById('bday-card');
  if(!card)return;
  function draw(){
    const items=upcoming(db?.birthdays||[]);
    card.replaceChildren();
    function add(parent,cls,text=''){
      const el=document.createElement('div');
      el.className=cls;
      el.textContent=text;
      parent.append(el);
      return el;
    }
    if(!items.length)add(card,'bday-mini-row','В ближайшие 30 дней нет указанных дней рождения');
    for(const {name,day,month,days} of items){
      const row=add(card,'bday-mini-row');
      add(row,'bm-avatar',name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase());
      const info=add(row,'bm-info');
      add(info,'bm-name',name);
      add(info,'bm-date',day+' '+months[month-1]);
      add(row,'bm-tag',days===0?'🎂 Сегодня!':days===1?'Завтра':'через '+days+' дн.');
    }
  }
  draw();
  document.addEventListener('hiv-calendar',draw);
  document.addEventListener('visibilitychange',draw);
  setInterval(draw,60000);
}
