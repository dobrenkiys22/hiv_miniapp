import { switchMgrTab, switchMgrSub } from '../../manager/navigation.js';

const find = selector => document.querySelector(selector);
const wishesOpen = () => find('#mgr-wishes-btn').style.display !== 'none';

export function managerGuide() {
  const invite = find('#aji-welcome');
  invite.querySelector('p').textContent = 'Покажу, как согласовать замену, посмотреть состав смены и поставить задачу.';
  find('#mgr-review').before(invite);
  find('#manager-app-screen').append(find('#aji-tour'));

  const steps = [
    ['home','#mgr-greeting-name','Гамарджоба! Я Аджи','Давай заглянем в кабинет менеджера. Покажу, где что лежит. Во время экскурсии ничего не отправим.'],
    ['home','#mgr-review','Кто выходит на замену?','Если на эту дату у тебя смена, здесь появятся заявки на обмен и передачу смен. Проверь дату и участников. После подтверждения график обновится.'],
    ['home','#mgr-next-shift-container','Ближайшая смена','Здесь видны дата и смена. Ниже — дни рождения всей команды на ближайшие 30 дней и предстоящие события.'],
    ['sched','#mgr-sched-content','Твой месяц','В «Моём графике» видны твои смены за весь месяц. Выходные скрыты.','mine'],
    ['sched','#msst-next','Кто со мной в смене?','Твои смены отмечены зелёным. Выбери день в «Составе смены», чтобы посмотреть, кто выходит вместе с тобой.','next'],
    ['sched','#msst-all','Весь зал','В общей таблице можно сверить смены команды по дням. Она показывает текущий период сотрудников.','all'],
    ['tasks','#mgr-task-create summary','Как поставить задачу','Выбери сотрудника, напиши, что нужно сделать, и укажи срок. Весь день дедлайна входит в срок.'],
    ['tasks','#mgr-tasks-list','Задачи на проверке','Когда сотрудник сдаст задачу, открой «На проверке». Можно принять работу или вернуть её на доработку.'],
    ['wishes','#wishes-off-grid','Выходные на месяц','Одно нажатие — желательный выходной, два — обязательный, три — снять выбор. Добавь общий комментарий, если нужно, и подтверди отправку.'],
    ['events','#mgr-create summary','Собираем команду','Здесь можно создать событие. Укажи дату, время и место. Во вкладке «Записались» увидишь участников каждого события.'],
    ['events','#mgr-event-form select[name=mode]','Как собрать ответы','Выбери «Ответ в HiV» или добавь ссылку на таблицу. Для простого анонса оставь «Без записи».'],
    ['home','#aji-start','Готово!','Если захочешь пройти экскурсию ещё раз, нажми «Подсказки Аджи» на главной.']
  ];
  let opened;
  function restore() {
    if (opened) opened.open = false;
    opened = null;
  }
  function show(tab, selector, sub) {
    restore();
    if (tab === 'wishes' && !wishesOpen()) tab = 'home';
    const button = find('#mgr-tab-bar [data-mgr-tab="'+tab+'"]');
    if (!button.classList.contains('active')) switchMgrTab(tab, button);
    if (sub) switchMgrSub(sub);
    const details = find(selector)?.closest('details');
    if (details && !details.open) {
      opened = details;
      details.open = true;
    }
    const panel = find(tab === 'wishes' ? '#tab-wishes' : '#tab-mgr-'+tab);
    panel.scrollTop = 0;
  }
  function focus(tab, selector, copy) {
    if (tab === 'wishes') {
      if (!wishesOpen()) return [find('#mgr-tab-bar'),'Сейчас сбор закрыт. Когда он откроется, здесь появятся «Пожелания». Выходные можно выбрать сразу на весь месяц.'];
      if (find('#wishes-edit').offsetHeight) return [find('#wishes-edit'),'Пожелания уже поданы. Если планы изменятся, нажми «Обновить пожелания» и подтверди новые даты до закрытия сбора.'];
    }
    const target = find(selector);
    return [target?.offsetHeight ? target : find('#mgr-tab-bar .active'), copy];
  }
  return {steps, show, focus, restore};
}
