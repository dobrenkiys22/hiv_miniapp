import { practice } from './practice.js';
import { switchTab, switchSub } from '../../core/navigation.js';
import { setSwapMode } from '../swaps/index.js';
import { steps as employeeSteps } from './steps.js';

const gestures = ['wave', 'like', 'jump', 'heart'];
const find = selector => document.querySelector(selector);
const get = id => document.getElementById('aji-' + id);
const visible = el => el && el.getClientRects().length && el.offsetHeight;

export function welcome(id,autoStart=true,manager=null) {
  const steps = manager?.steps || employeeSteps;
  const screen = manager ? '#manager-app-screen' : '#app-screen';
  const key = (manager ? 'hiv.aji.manager.v1.' : 'hiv.aji.v2.') + id;
  const tour = get('tour');
  const start = get('start');
  const card = get('bubble');
  const ring = get('spot');
  let step = 0, currentTab = 'home', frame, preview;
  let demo;
  function endPractice() {
    demo?.remove();
    demo = null;
  }
  function compact() {
    get('welcome').classList.add('compact');
    start.textContent = 'Подсказки Аджи';
    try { localStorage.setItem(key, '1'); } catch {}
  }
  // Keep the manual invitation if this WebView blocks persistent storage.
  let firstVisit = false;
  try {
    firstVisit = !localStorage.getItem(key);
    if (!firstVisit) compact();
  } catch {}

  function clearPreview() {
    preview?.classList.remove('open');
    preview = null;
  }
  function stop() {
    cancelAnimationFrame(frame);
    clearPreview();
    endPractice();
    manager?.restore();
    tour.close();
    if (visible(start)) start.focus({preventScroll:true});
    else find(screen+' .tb-item.active')?.focus({preventScroll:true});
  }
  function targetFor(tab, selector, mode) {
    const shift = find('#my-strip .day-card.work');
    const event = find('#events-list .ev-card');
    if (mode && !preview) {
      // Only open a read-only preview. The modal guide makes the entire app inert.
      if (mode === 'event' && event) {
        event.click();
        preview = find('#ev-modal');
      } else if (mode !== 'event' && shift) {
        shift.click();
        preview = find('#swap-sheet-backdrop');
        if (mode === 'give') setSwapMode('give');
      }
    }
    if (preview && selector === '#ev-modal-action') {
      const control = find('#ev-modal-action .signup, #ev-modal-action .rsvp-section, #ev-modal-action a[href^="https://docs.google.com/"]');
      if (visible(control)) return control;
    }
    if (selector === '#anon-card') {
      const button = find('#anon-card .anon-trigger');
      return visible(button) ? button : find('#anon-card').closest('.section').querySelector('.s-label');
    }
    const selected = find(selector);
    if (visible(selected) && (!mode || preview)) return selected;
    if (tab === 'wishes') {
      return [find('#wishes-closed'), find('.wish-legend'), find('#wishes-loading')].find(visible);
    }
    if (tab === 'events') return find('#events-month-label');
    return find('#sched-period-label');
  }

  // Follow late content, rotation and the changing height of Telegram's webview.
  function position() {
    const [tab, selector, , copy, , mode] = steps[step];
    if (!manager && tab === 'wishes' && visible(find('#wishes-closed'))) demo ??= practice(tour);
    const [target, text] = manager ? manager.focus(tab, selector, copy)
      : [demo ? demo.show(selector) : targetFor(tab, selector, mode), copy];
    if (!target) return;
    let message = text;
    const feedback = selector === '#anon-card';
    if (feedback && !target.matches('.anon-trigger'))
      message = 'Здесь, внизу главной, можно будет анонимно написать менеджеру. В тестовом профиле отправка отключена.';
    if (demo && selector === '#wishes-period-title')
      message = 'Сейчас сбор закрыт. Давай потренируемся на примере июня! Я уже отметил пару дат. Менеджер этот пример не увидит.';
    if (demo && selector === '#wishes-off-grid')
      message = 'Попробуй нажать на свободную дату. Один раз — желательный выходной, второй — обязательный (обяз.), третий — снять отметку.';
    if (demo && selector === '#wishes-strict-cmt-wrap')
      message = 'К каждому обязательному выходному добавь короткую причину. Попробуй написать свою, без личных подробностей.';
    if (demo && selector === '.wish-qbtns')
      message = 'Я выбрал утро. Попробуй поменять смены для всех рабочих дней. В настоящей форме можно поправить и отдельные даты.';
    if (demo && selector === '#wishes-submit-btn')
      message = 'Проверь даты и нажми учебную кнопку. При открытом сборе дождись статуса «Подано» — тогда менеджер увидит пожелания.';
    if (selector === '#my-strip .day-card.work' && !visible(find(selector)))
      message = 'Пока нет доступной смены для примера. Когда появится, нажми на свой рабочий день — увидишь два варианта.';
    if (selector === '#events-list .ev-card' && !visible(find(selector)))
      message = 'Пока нет карточки для примера. Когда появится встреча или тренинг, нажми на название, чтобы узнать подробности.';
    if (selector === '#ev-modal-action' && preview) {
      if (target.matches('.rsvp-section'))
        message = 'Здесь можно отметить, придёшь ли ты. Если организатор дал отдельную таблицу, проверь ещё и запись в ней.';
      else if (target.matches('a'))
        message = 'Здесь запись через таблицу. Открой её, проверь дату и внеси себя в список. Просто перейти по ссылке недостаточно.';
      else if (!target.matches('.signup'))
        message = 'В этой карточке пока нет записи. Следи за анонсами в канале. Когда запись откроют, ищи кнопку «Записаться» или ссылку на таблицу.';
    }
    if (mode === 'swap' && preview && find('#swap-sheet-content .swap-empty'))
      message = 'На этот день нет подходящих коллег. В другой день выбери из списка того, с кем хочешь поменяться, и отправь запрос. Смены поменяются после согласия коллеги.';
    if (preview && (mode==='swap'||mode==='give') && find('#swap-sheet-content .no-duty'))
      message = 'На эту дату пока нет менеджера. Когда его назначат, вы с коллегой сможете договориться о замене. График изменится после решения менеджера.';
    if (get('copy').textContent !== message) get('copy').textContent = message;
    const scroller = target.closest('.ev-modal-scroll, .tab-content');
    const h = tour.clientHeight, w = tour.clientWidth;
    const gap = 22;
    const available = Math.max(32, h - card.offsetHeight - gap - 28);
    if (demo) {
      target.style.setProperty('--practice-height',available+'px');
      target.style.setProperty('--practice-top',Math.max(10,(available-target.offsetHeight)/2+10)+'px');
    }
    if (scroller) {
      const area = scroller.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      const height = Math.min(available, rect.height, area.height - 8);
      if (feedback) {
        // Keep the feedback button near the bottom, with the guide above it.
        scroller.scrollTop += rect.bottom - area.bottom + 16;
      } else if (rect.top < area.top || rect.top + height > area.bottom ||
          (rect.top < card.offsetHeight + gap + 10 && rect.top + height > available + 14)) {
        const offset = area.top + Math.min(16, Math.max(0, area.height-height));
        scroller.scrollTop += rect.top - offset;
      }
    }
    const r = target.getBoundingClientRect();
    const top = Math.max(5, r.top - 4);
    const above = top >= card.offsetHeight + gap + 10;
    const bottom = Math.min(h-6, r.bottom+4, above ? h : available+14);
    const x = Math.max(5,r.left-4), right = Math.min(w-5,r.right+4);
    const y = above ? top - gap - card.offsetHeight : bottom + gap;
    const left = Math.max(8, Math.min(w-card.offsetWidth-8,
      (x+right)/2 - card.offsetWidth/2 + (step%2 ? 36 : -36)));
    Object.assign(ring.style, { top:top+'px', left:x+'px', width:(right-x)+'px', height:Math.max(8,bottom-top)+'px' });
    Object.assign(card.style, { top:Math.max(6,y)+'px', left:left+'px' });
    card.classList.toggle('above', above);
    card.style.setProperty('--pointer', Math.min(card.offsetWidth-24, Math.max(24,(x+right)/2-left))+'px');
  }
  function show(index) {
    cancelAnimationFrame(frame);
    const [tab, selector, title, , sub, mode] = steps[index];
    const last = index === steps.length-1;
    if (!mode || mode !== steps[step][5]) clearPreview();
    if (tab !== 'wishes') endPractice();
    step = index;
    if (manager) manager.show(tab, selector, sub);
    else if (tab !== currentTab) {
      switchTab(tab, find('[data-aji-tab="' + tab + '"]'));
      currentTab = tab;
      find('#tab-' + tab).scrollTop = 0;
    }
    if (!manager && sub && !find('#sst-'+sub).classList.contains('active')) switchSub(sub);
    get('title').textContent = title;
    get('progress').textContent = (step+1) + ' / ' + steps.length;
    get('next').textContent = last ? 'Готово' : 'Дальше';
    get('back').disabled = !step;
    card.dataset.gesture = last ? 'clap' : gestures[step % gestures.length];
    const face = card.querySelector('.aji-face');
    const before = face.offsetLeft;
    card.classList.toggle('reverse', !!(step%2));
    const distance = before - face.offsetLeft;
    if (distance && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      face.animate([
        { transform: 'translateX(' + distance + 'px)' },
        { transform: 'translate(' + distance/2 + 'px,-10px) scale(.8)', opacity: .35 },
        { transform: 'none' }
      ], {duration: 320, easing: 'ease-out'});
    }
    card.scrollTop = 0;
    if (!tour.open) tour.showModal();
    get('next').focus({preventScroll:true});
    position();
    // Track the sheet entrance until its CSS transition finishes.
    const until = performance.now() + 400;
    function follow(now) {
      position();
      if (now < until) frame = requestAnimationFrame(follow);
    }
    frame = requestAnimationFrame(follow);
  }
  const refresh = () => { if (tour.open) position(); };
  const observer = new ResizeObserver(refresh);
  observer.observe(tour);
  observer.observe(card);
  for (const section of document.querySelectorAll(screen+' .tab-content > *, #ev-modal-action, #swap-sheet')) observer.observe(section);
  tour.oncancel = event => { event.preventDefault(); stop(); };
  get('skip').onclick = compact;
  start.onclick = () => { compact(); show(0); };
  get('next').onclick = () => step < steps.length - 1 ? show(step+1) : stop();
  get('back').onclick = () => show(step-1);
  get('close').onclick = stop;
  if (autoStart && firstVisit && typeof tour.showModal === 'function') start.click();
}
