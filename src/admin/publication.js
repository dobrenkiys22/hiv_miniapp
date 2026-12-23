import {state} from './shared.js';
import {toast} from './ui.js';
import {changeCalendar} from './calendar.js';
import {currentMonth,oldRows} from './manager-month.js';
import {managerMonth,selectedMonth} from '../utils/manager-month.mjs';

let saving=false;
const dates=({year,month,periodStart,periodEnd})=>({year,month,periodStart,periodEnd});
const key=p=>p&&[p.year,p.month,p.periodStart+'-'+p.periodEnd].join('_');
const todayISO=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);
const iso=(p,d)=>managerMonth(p).iso+'-'+String(d).padStart(2,'0');
const label=p=>p.periodStart+'–'+p.periodEnd+' · '+p.month+' '+p.year;
const hasShifts=(rows,p)=>Object.values(rows||{}).some(row=>Object.entries(row.days||{}).some(
  ([d,v])=>d>=p.periodStart&&d<=p.periodEnd&&v&&v!=='off'));
const stored=(cfg,manager)=>manager?cfg.nextPeriod?.manager:cfg.nextPeriod;
const published=p=>p?.published?key(p):'';

export function renderPublication(){
  if(!state.appCfg.month)return;
  const picker=document.getElementById('manager-month');
  const month=currentMonth()?.cfg||(picker.value?selectedMonth(picker.value):managerMonth(state.appCfg));
  for(const manager of [false,true]){
    const target=manager?month:dates(state.appCfg);
    const audience=manager?'менеджерам':'сотрудникам';
    const current=stored(state.appCfg,manager);
    const hide=published(current)===key(target);
    const button=document.getElementById(manager?'publish-managers':'publish-staff');
    const started=hide&&iso(target,target.periodStart)<=todayISO();
    button.disabled=saving||started;
    button.classList.toggle('published',hide);
    const title=document.createElement('strong'),subtitle=document.createElement('span');
    title.textContent=started?'✓ Опубликовано '+audience:hide?'✓ Скрыть '+(manager?'у менеджеров':'у сотрудников'):'Опубликовать '+audience;
    subtitle.textContent=label(target);
    button.replaceChildren(title,subtitle);
    button.onclick=()=>publish(manager,target,current,hide);
  }
}

async function publish(manager,target,current,hide){
  if(saving)return;
  const group=manager?'менеджеров':'сотрудников';
  const date=managerMonth(target);
  const today=todayISO();
  if(!hide&&iso(target,target.periodEnd)<today)return toast('Этот период уже закончился');
  if(hide&&iso(target,target.periodStart)<=today)return toast('Скрыть можно только будущий график');
  const question=hide?'Скрыть график у '+group+'? Смены сохранятся.':
    'Опубликовать график для '+group+' и отправить уведомление в Telegram?';
  const replace=!hide&&published(current)?'\nЗаменит публикацию за '+label(current):'';
  if(!confirm(question+'\n'+label(target)+replace))return;
  saving=true;
  renderPublication();
  try{
    const config=state.db.collection('config').doc('main');
    const schedule=state.db.collection('schedules').doc(manager?date.key:key(target));
    const legacy=manager&&!hide&&!(await schedule.get()).exists?await oldRows(date):null;
    const updated=await state.db.runTransaction(async tx=>{
      const cfg=(await tx.get(config)).data();
      if(published(stored(cfg,manager))!==published(current)||(!manager&&key(cfg)!==key(target)))
        throw Error('changed');
      if(!hide){
        const snap=await tx.get(schedule);
        const rows=manager?(snap.exists?snap.data().managers:legacy):snap.data()?.cells;
        if(!hasShifts(rows,target))throw Error('empty');
        if(manager&&!snap.exists)tx.set(schedule,{cells:{},managers:rows});
      }
      const entry={...dates(target),published:!hide};
      const nextPeriod={...cfg.nextPeriod,...(manager?{manager:entry}:entry)};
      tx.update(config,{nextPeriod});
      return nextPeriod;
    });
    state.appCfg.nextPeriod=updated;
    toast((hide?'График скрыт у ':'График опубликован для ')+group);
    void changeCalendar({action:'checkNotices'}).catch(()=>{});
  }catch(e){
    toast(e.message==='empty'?'Сначала поставь смены на выбранные даты':
      e.message==='changed'?'Период или публикация изменились. Обнови страницу':'Не удалось изменить публикацию');
  }finally{
    saving=false;
    renderPublication();
  }
}
