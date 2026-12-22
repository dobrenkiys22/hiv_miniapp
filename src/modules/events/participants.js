function node(tag,cls,text=''){
  const el=document.createElement(tag);
  el.className=cls;
  el.textContent=text;
  return el;
}

function group(label,names){
  const block=node('section','attendee-group');
  block.append(node('strong','',label+' · '+names.length));
  const list=node('ul','');
  for(const name of [...names].sort((a,b)=>a.localeCompare(b,'ru')))list.append(node('li','',name));
  block.append(list);
  return block;
}

function eventCard(event,load){
  const card=node('article','attendee-card');
  const date=event.sortKey.split('-').reverse().join('.');
  card.append(node('small','',[date,event.time,event.sheet?'Google Таблица':'HiV'].filter(Boolean).join(' · ')),
    node('h3','',event.title));
  if(!event.sheet||event.confirmed.length){
    card.append(group(event.sheet?'Подтверждено через HiV':'Записались',event.confirmed));
  }
  if(event.unconfirmed.length)card.append(group('Ответили «Приду» в HiV без подтверждения из таблицы',event.unconfirmed));
  if(event.pending.length)card.append(group('Требуют проверки',event.pending));
  if(event.sheet){
    const button=node('button','','Показать записи из таблицы');
    const result=node('div','');
    result.setAttribute('role','status');
    button.onclick=async()=>{
      button.disabled=true;
      result.textContent='Читаем таблицу…';
      try{
        const names=await load(event.id);
        if(!card.isConnected)return;
        result.replaceChildren(group('Записались в таблице · Трубная',names));
        button.textContent='Обновить список из таблицы';
      }catch{
        result.textContent='Не удалось прочитать таблицу. Проверь доступ и дату события.';
        button.textContent='Повторить';
      }finally{button.disabled=false;}
    };
    card.append(result,button);
  }
  return card;
}

export function setupParticipants(root,load){
  const [mainButton,listButton]=root.querySelectorAll('.event-switch button');
  const main=root.querySelector('.event-main');
  const panel=root.querySelector('.event-participants');
  let version=0;
  function select(show){
    version++;
    main.hidden=show;
    panel.hidden=!show;
    mainButton.setAttribute('aria-pressed',String(!show));
    listButton.setAttribute('aria-pressed',String(show));
    root.scrollTop=0;
    panel.replaceChildren();
    if(show){
      main.querySelectorAll('[id^="responses-"],[id^="attendance-"]').forEach(el=>el.replaceChildren());
      refresh();
    }
  }
  async function refresh(){
    const request=++version;
    const update=node('button','attendee-refresh','Обновить');
    update.onclick=refresh;
    update.disabled=true;
    const status=node('div','attendee-status','Загружаем записи…');
    status.setAttribute('role','status');
    panel.replaceChildren(update,status);
    try{
      const events=await load();
      if(request!==version)return;
      const today=new Date(Date.now()+10800000).toISOString().slice(0,10);
      const past=[],future=[];
      for(const event of events){
        (event.past||(event.endKey||event.sortKey)<today?past:future).push(event);
      }
      const order=(a,b)=>(a.sortKey+(a.time||'')).localeCompare(b.sortKey+(b.time||''));
      status.textContent=future.length?'Ближайшие события · '+future.length:'Нет предстоящих событий с записью';
      for(const event of future.sort(order))panel.append(eventCard(event,load));
      if(past.length){
        const archive=node('details','attendee-past');
        archive.append(node('summary','','Прошедшие события · '+past.length));
        for(const event of past.sort(order).reverse())archive.append(eventCard(event,load));
        panel.append(archive);
      }
    }catch{
      status.textContent='Не удалось загрузить записи. Нажми «Обновить».';
    }finally{update.disabled=false;}
  }
  mainButton.onclick=()=>select(false);
  listButton.onclick=()=>select(true);
}

export function resetParticipants(root){
  root.querySelector('.event-switch button[aria-pressed="false"]:first-child')?.click();
}
