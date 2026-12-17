import { db } from '../../services/firebase.js';
import { state } from '../../core/state.js';

export function showSignup(action, event) {
  if (!db?.isPilot || !event.accepting) return;
  const panel=document.createElement('section');
  panel.className='signup';
  action.prepend(panel);
  const title=document.createElement('strong');
  const help=document.createElement('p');
  help.textContent='Тест HiV · Место у организатора не бронируется. Для реальной записи заполни таблицу ниже.';
  const controls=document.createElement('div');
  const error=document.createElement('div');
  error.setAttribute('role','alert');
  panel.append(title,help,controls,error);

  function button(label,fn,primary=false){
    const el=document.createElement('button');
    el.type='button';
    el.className=primary?'primary':'';
    el.textContent=label;
    el.onclick=fn;
    controls.append(el);
  }
  async function save(status,reason){
    for(const field of controls.children)field.disabled=true;
    error.textContent='Сохраняем…';
    try {
      event=await db.respond(event.id,status,reason);
      render();
    } catch {
      for(const field of controls.children)field.disabled=false;
      error.textContent='Ответ не сохранён. Проверь связь и открой событие заново.';
    }
  }
  function render(){
    controls.replaceChildren();
    error.textContent='';
    if(!event?.accepting){title.textContent='Запись закрыта';return;}
    if(event.myResponse){
      title.textContent=event.myResponse==='coming'?'Запись в тестовом HiV сохранена':'Ты отметил, что не сможешь прийти';
      button('Снять ответ в HiV',()=>save('clear'));
      return;
    }
    title.textContent='Сможешь прийти?';
    button('Записаться',()=>{
      controls.replaceChildren();
      const person=state.currentEmployee;
      title.textContent=(person.fullName||person.name)+' · Трубная · '+event.date;
      button('Подтвердить в HiV',()=>save('coming'),true);
      button('Назад',render);
    },true);
    button('Не смогу',()=>{
      controls.replaceChildren();
      title.textContent='Причину увидит только владелец';
      const field=document.createElement('textarea');
      field.maxLength=300;
      field.placeholder='Укажи причину отказа';
      field.setAttribute('aria-label','Причина отказа');
      controls.append(field);
      button('Отправить отказ',()=>{
        if(!field.value.trim()){error.textContent='Укажи причину отказа';return;}
        save('declined',field.value.trim());
      },true);
      button('Назад',render);
      field.focus();
    });
  }
  render();
}
