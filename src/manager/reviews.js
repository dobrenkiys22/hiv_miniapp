import { db } from '../services/firebase.js';

export function renderReviews(){
  const list=document.getElementById('mgr-review-list');
  const status=document.getElementById('mgr-review-status');
  document.getElementById('mgr-review').hidden=false;
  list.replaceChildren();
  if(!db.reviews.length)list.textContent='Нет заявок на согласование';
  for(const r of db.reviews){
    const card=document.createElement('article');
    card.className='card';
    const title=document.createElement('strong');
    title.textContent=r.day+' · '+db.month+' · '+(r.type==='give'?'Передача смены':'Обмен сменами');
    const info=document.createElement('p');
    const other=r.type==='give'?'выходной':r.toShift;
    info.textContent=r.fromEmployeeName+'  '+r.fromShift+' → '+other+'\n'+r.toEmployeeName+'  '+other+' → '+r.fromShift;
    const actions=document.createElement('div');
    actions.className='mgr-pair';
    for(const [action,label] of [['reject','Отклонить'],['approve','Подтвердить']]){
      const button=document.createElement('button');
      button.textContent=label;
      button.onclick=async()=>{
        for(const b of actions.children)b.disabled=true;
        status.textContent='Проверяем график…';
        try{
          await db.decide(r.id,action);
          status.textContent=action==='approve'?'График обновлён':'Заявка отклонена';
        }catch{
          status.textContent='Решение не подтверждено. Проверь график и обнови приложение.';
          for(const b of actions.children)b.disabled=false;
        }
      };
      actions.append(button);
    }
    card.append(title,info,actions);
    list.append(card);
  }
}
