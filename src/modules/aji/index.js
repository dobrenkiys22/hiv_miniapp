import { switchTab } from '../../core/navigation.js';

const steps = [
  ['sched', 'График', 'В «Моих сменах» твои рабочие дни. В «Составе смены» видно, с кем работаешь.'],
  ['wishes', 'Пожелания', 'Когда сбор открыт, отметь выходные и удобные смены. Не забудь отправить пожелания до дедлайна.'],
  ['events', 'События', 'Нажми на тренинг, чтобы узнать время и место. Если запись открыта, в карточке будет кнопка или ссылка.'],
  ['game', 'Игра', 'Проверь, как хорошо знаешь меню, и зарабатывай хинкали за правильные ответы.'],
  ['home', 'Теперь ты в курсе!', 'Чтобы снова пройти экскурсию, нажми «Подсказки Аджи» на главной.']
];

export function welcome(id) {
  const get = name => document.getElementById('aji-' + name);
  const key = 'hiv.aji.v1.' + id;
  const tour = get('tour');
  const start = get('start');
  let step = 0;
  function compact() {
    get('welcome').classList.add('compact');
    start.textContent = 'Подсказки Аджи';
    try { localStorage.setItem(key, '1'); } catch {}
  }
  try { if (localStorage.getItem(key)) compact(); } catch {}
  function close() {
    tour.hidden = true;
    document.removeEventListener('keydown', escape);
  }
  function escape(event) {
    if (event.key === 'Escape') close();
  }
  function show(index) {
    step = index;
    const [tab, title, copy] = steps[index];
    const last = index === steps.length - 1;
    const button = document.querySelector('[data-aji-tab="' + tab + '"]');
    switchTab(tab, button);
    document.getElementById('tab-' + tab).scrollTop = 0;
    tour.hidden = false;
    tour.classList.toggle('applause', last);
    get('title').textContent = last ? title : (index + 1) + ' / 4 · ' + title;
    get('copy').textContent = copy;
    get('next').textContent = last ? 'Готово' : 'Дальше';
    get('close').hidden = last;
    get('next').focus({ preventScroll: true });
  }
  get('skip').onclick = compact;
  start.onclick = () => {
    compact();
    document.addEventListener('keydown', escape);
    show(0);
  };
  get('next').onclick = () => {
    if (step < steps.length - 1) show(step + 1);
    else { close(); start.focus({ preventScroll: true }); }
  };
  get('close').onclick = close;
  document.querySelector('#app-screen .tab-bar').addEventListener('click', close);
}
