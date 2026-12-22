import { db } from '../../services/firebase.js';
import { state } from '../../core/state.js';

export function showSignup(action, event) {
  if (!db?.isPilot || !event.accepting) return;
  const panel=document.createElement('section');
  panel.className='signup';
  action.prepend(panel);
  const title=document.createElement('strong');
  const help=document.createElement('p');
  const person=state.currentEmployee;
  const name=person.fullName||person.name;
  help.textContent=event.liveBooking?'После подтверждения имя и «Трубная» появятся в общей таблице сети. Причина отказа в таблицу не попадёт.':db.isWork?'Отметка в HiV не бронирует место. Для участия заполни таблицу организатора.':'Тест HiV · Место у организатора не бронируется. Для реальной записи заполни таблицу ниже.';
  if(event.internalSignup)help.textContent='Ответ сохранится в HiV. Дополнительная запись не нужна.';
  if(event.manualSheet)help.textContent='В этой таблице есть строка итогов. Для записи открой лист ниже и следуй инструкции организатора.';
  const defaultHelp=help.textContent;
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
      event=status==='book'?await db.book(event,name):await db.respond(event.id,status,reason);
      render();
    } catch (e) {
      for(const field of controls.children)field.disabled=false;
      error.textContent=e.message==='manual'?'Открой таблицу ниже для записи.':e.message==='ambiguous'?'Похожая запись уже есть. Сверь имя в таблице.':
        status==='book'?'Нет подтверждения. Проверь таблицу перед повторной записью.':'Проверь связь и открой событие заново.';
    }
  }
  function render(){
    controls.replaceChildren();
    error.textContent='';
    help.textContent=defaultHelp;
    panel.classList.remove('signup-saved');
    if(!event?.accepting){title.textContent='Запись закрыта';return;}
    if(event.myResponse==='booked'){
      title.textContent='Запись в таблице подтверждена';
      help.textContent='Для отмены свяжись с организатором.';
      return;
    }
    if(event.myResponse==='pending'){
      title.textContent='Запись пока не подтверждена';
      help.textContent='Сверь таблицу. Повторная проверка не добавит новую строку.';
      button('Проверить запись',()=>save('book'),true);
      return;
    }
    if(event.myResponse&&!(event.liveBooking&&event.myResponse==='coming')){
      title.textContent=event.myResponse==='coming'?(db.isWork?'Ответ в HiV сохранён':'Запись в тестовом HiV сохранена'):'Ты отметил, что не сможешь прийти';
      if(event.myResponse==='coming'){
        panel.classList.add('signup-saved');
        if(event.internalSignup)help.textContent='Дополнительная запись не нужна.';
      }
      button('Снять ответ в HiV',()=>save('clear'));
      return;
    }
    title.textContent='Сможешь прийти?';
    if(!event.manualSheet)button('Записаться',()=>{
      controls.replaceChildren();
      title.textContent=name+' · Трубная · '+event.date;
      if(event.liveBooking)button('Записаться в общую таблицу',()=>save('book'),true);
      else button('Подтвердить в HiV',()=>save('coming'),true);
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
