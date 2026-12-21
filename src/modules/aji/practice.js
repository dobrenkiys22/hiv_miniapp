// Local examples only. Never mount live form handlers or read employee data.
export function practice(tour) {
  const panel = document.createElement('section');
  panel.className = 'aji-practice';
  panel.innerHTML = '<strong>Учебный режим · без отправки</strong><div></div>';
  const body = panel.lastElementChild;
  tour.append(panel);
  const days = new Map([[3,1],[6,2]]);
  const reasons = new Map([[6,'Экзамен утром']]);
  let previous, text = 'По пятницам удобнее вечером', shift = 'У';
  function button(label, style, action) {
    const b = document.createElement('button');
    b.className = style;
    b.textContent = label;
    b.onclick = action;
    return b;
  }
  function show(selector) {
    if (previous === selector) return panel;
    previous = selector;
    body.replaceChildren();
    if (selector === '#wishes-period-title' || selector === '#wishes-off-grid') {
      body.innerHTML = '<p>1–15 июня · пример периода</p><div class="wish-day-grid"></div><p>жел. — желательно　 🔒 — обязательно</p>';
      for (let d=1;d<=15;d++) {
        const cell = button('', '', () => {
          days.set(d, ((days.get(d)||0)+1)%3);
          draw();
        });
        function draw() {
          const value = days.get(d)||0;
          cell.className = 'wish-day-cell ' + ['','wdc-soft','wdc-hard'][value];
          cell.innerHTML = d+'<span class="wdc-dow">'+['пн','вт','ср','чт','пт','сб','вс'][(d-1)%7]+'</span><span class="wdc-lbl">'+['–','жел.','🔒'][value]+'</span>';
          cell.setAttribute('aria-label',d+' июня, '+['рабочий день','желательный выходной','обязательный выходной'][value]);
        }
        draw();
        body.querySelector('.wish-day-grid').append(cell);
      }
    } else if (selector === '#wishes-strict-cmt-wrap') {
      const strict = [...days.keys()].filter(d=>days.get(d)===2);
      if (!strict.length) {
        days.set(6,2);
        strict.push(6);
        body.textContent = 'Для примера я отметил 6 июня.';
      }
      for (const d of strict.sort((a,b)=>a-b)) {
        const row = document.createElement('label');
        row.className = 'wish-strict-comment-row';
        row.textContent = '🔒 '+d+' июня';
        const field = document.createElement('input');
        field.className = 'wish-strict-comment-inp';
        field.maxLength = 80;
        field.placeholder = 'Причина выходного';
        field.value = reasons.get(d) || '';
        field.oninput = () => reasons.set(d,field.value);
        row.append(field);
        body.append(row);
      }
    } else if (selector === '.wish-qbtns') {
      body.innerHTML = '<p>Смены на все рабочие дни</p><div class="wish-qbtns"></div>';
      for (const [value,label] of [['У','☀️ Всё утро'],['Д12','🌤 Всё Д12'],['В','🌙 Всё вечер'],['У-Д12','У / Д12'],['Д12-В','Д12 / В'],['','Очистить']]) {
        const choice = button(label,'wish-qbtn',()=>{
          shift = value;
          select();
        });
        choice.dataset.shift = value;
        body.lastElementChild.append(choice);
      }
      function select() {
        for (const b of body.querySelectorAll('button')) b.setAttribute('aria-pressed',String(b.dataset.shift===shift));
      }
      select();
    } else if (selector === '#wish-comment') {
      body.innerHTML = '<p>Общий комментарий</p><textarea class="wish-comment-area" aria-label="Общий комментарий"></textarea>';
      const field = body.lastElementChild;
      field.value = text;
      field.oninput = () => { text=field.value; };
    } else {
      const list = value => [...days.keys()].filter(d=>days.get(d)===value).sort((a,b)=>a-b).join(', ') || '—';
      const summary = document.createElement('p');
      summary.textContent = 'Желательно · '+list(1)+'\nОбязательно · '+list(2)+'\nСмены · '+(shift||'без выбора');
      const send = button('Отправить пожелания · пример','wish-submit-btn',()=>{
        send.textContent = 'Подано ✓ · учебный пример';
        send.disabled = true;
      });
      body.append(summary,send);
    }
    panel.scrollTop = 0;
    return panel;
  }
  return {show,remove:()=>panel.remove()};
}
