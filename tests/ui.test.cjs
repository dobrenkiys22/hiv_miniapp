const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const fs = require('node:fs');

let browser;
before(async () => { browser = await chromium.launch({ channel: 'chrome' }); });
after(async () => { await browser?.close(); });

// Runs inside each fresh browser context. Never load the real Firebase SDK.
function fakeFirebase({ peer, request, denied, outside, guest, stranger }) {
  window.readAttempts = 0;
  window.collectionsRead = [];
  if (!outside) window.Telegram = { WebApp: { initData:'signed-test', ready() {}, expand() {}, close() { localStorage.setItem('test-closed','yes'); } } };
  const data = window.testData = {
    hivAccess: { owner: {uid:'owner'} },
    config: { main: { wishDeadline:'2030-07-30T18:00', periodStart: 1, periodEnd: 15, month: 'август', year: 2030, managerPin: '3210' } },
    employees: { alice: { name: 'Алиса Тест', pin: '1234', dept: 'Зал', sub: 'Офики', order: 1, vacationDays: [3] } },
    managers: { bob: { name: 'Борис', password: '5678' } },
    schedules: { '2030_август_1-15': { cells: { alice: { days: { 1: 'У' } } }, managers: {} } },
    wishes: {}, events: {test:{title:'Тренинг',type:'training',date:'2030-08-03',sortKey:'2030-08-03',desc:'',organizers:[]}}, swapRequests: {}, anonymousFeedback: {}
  };
  if (peer) {
    data.employees.eva = { name: 'Ева Тест', pin: '8765', dept: 'Зал', sub: 'Офики', order: 2 };
    data.schedules['2030_август_1-15'].cells.eva = { days: { 1: 'В' } };
  }
  if (request) data.swapRequests.example = request;
  function ref(name, id) {
    window.readAttempts++;
    window.collectionsRead.push(name);
    if (denied) throw Error('permission-denied');
    const rows = data[name];
    if (!rows) throw Error(name);
    function snapshot() {
      if (id) return { id, exists: !!rows[id], data: () => structuredClone(rows[id]) };
      const docs = Object.keys(rows).map(key => ref(name, key).snapshot());
      return { docs, size: docs.length, empty: !docs.length, forEach: fn => docs.forEach(fn) };
    }
    return {
      id, snapshot, doc: key => ref(name, key), async get() { return snapshot(); },
      where() { return this; }, orderBy() { return this; }, limit() { return this; },
      onSnapshot(fn) { queueMicrotask(() => fn(snapshot())); return () => {}; },
      async add(value) {
        if (!['employees','managers','swapRequests'].includes(name)) throw Error('Unexpected add');
        rows.example = structuredClone(value);
        return { id: 'example' };
      },
      async update(patch) {
        if (!['swapRequests', 'schedules'].includes(name)) throw Error('Unexpected update');
        for (const [path, value] of Object.entries(patch)) {
          const keys = path.split('.');
          const key = keys.pop();
          const target = keys.reduce((obj, k) => obj[k], rows[id]);
          target[key] = structuredClone(value);
        }
      },
      async set(value) {
        if (window.failWish && name === 'wishes') throw Error('Offline');
        if (name !== 'wishes') throw Error('Unexpected write: ' + name);
        rows[id] = structuredClone(value);
      }
    };
  }
  window.twemoji = { parse() {} };
  const auth = {
    currentUser: guest ? null : { uid:stranger?'other':'owner',getIdToken:async()=> 'owner.test.session',emailVerified:true,providerData:[{providerId:'google.com'}] },
    onAuthStateChanged(fn) { queueMicrotask(() => fn(this.currentUser));return () => {}; }
  };
  window.firebase = { apps: [], initializeApp() {}, auth:()=>auth, firestore: () => ({ collection: ref, async runTransaction(fn) {
    return fn({get:r=>r.get(),update:(r,patch)=>Object.assign(data.config[r.id],structuredClone(patch)),set:(r,value)=>{data.schedules[r.id]=structuredClone(value);}});
  } }) };
}

async function open(t, admin = false, options = {}) {
  const page = await browser.newPage({
    viewport: admin ? { width: 1440, height: 900 } : { width: 390, height: 844 },
    serviceWorkers: 'block', offline: true
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  page.setDefaultTimeout(4000);
  const file = admin ? 'admin.html' : 'index.html';
  const base = 'https://app.test/hiv_miniapp/';
  const url = base + file + (options.tab?'?tab='+options.tab:'');
  await page.addInitScript(fakeFirebase, options);
  await page.route('**/*', route => {
    const req = route.request();
    const parsed = new URL(req.url());
    if (req.url() === 'https://hiv-miniapp-api.onrender.com/telegram/access') {
      assert.equal(req.method(), 'POST');
      assert.equal(req.postData(), 'signed-test');
      const profiles = (options.roles || ['employee:alice']).map(role =>
        require('node:crypto').createHash('sha256').update(role).digest('hex'));
      return route.fulfill({ status: options.status || 200,
        headers: { 'Access-Control-Allow-Origin': 'https://app.test' },
        json: options.pending ? {pending:true} : {profiles} });
    }
    if (admin && parsed.pathname==='/calendar') {
      assert.equal(req.postDataJSON().ownerToken,'owner.test.session');
      return route.fulfill({headers:{'Access-Control-Allow-Origin':'https://app.test'},json:{events:{},birthdays:{}}});
    }
    if (parsed.href.startsWith(base + 'src/')) {
      const path = parsed.href.slice(base.length).split('?')[0];
      if (options.cachedAdmin && !parsed.search && path==='src/admin/main.js') {
        const previous=fs.readFileSync(path,'utf8').replace("import './team-access.js';",'');
        return route.fulfill({contentType:'application/javascript',body:previous});
      }
      if (!fs.existsSync(path)) {
        errors.push('Missing: ' + path);
        return route.abort();
      }
      return route.fulfill({ path, contentType: path.endsWith('.jpg') ? 'image/jpeg' : path.endsWith('.css') ? 'text/css' : 'application/javascript' });
    }
    if (req.url() === url && req.isNavigationRequest())
      return route.fulfill({ contentType: 'text/html', body: fs.readFileSync(file, 'utf8') });
    if (parsed.origin === 'https://app.test') errors.push('Wrong asset path: ' + parsed.pathname);
    if (['fetch', 'xhr'].includes(req.resourceType())) errors.push('Unexpected request: ' + req.resourceType());
    return route.fulfill({ contentType: req.resourceType() === 'stylesheet' ? 'text/css' : 'application/javascript', body: '' });
  });
  await page.goto(url);
  assert.ok(await page.evaluate(() => Array.from(document.querySelectorAll('link[href*="src/"]')).every(el => el.sheet?.cssRules.length)));
  return page;
}

async function login(page) {
  await page.waitForSelector('#app-screen');
  if (await page.isVisible('#aji-tour')) await page.click('#aji-close');
}

test('Вне Telegram и до подтверждения привязки нет чтения базы', async t => {
  for (const [options, label] of [[{outside:true}, /Открыть бота/], [{pending:true}, /Введи PIN/]]) {
    const p = await open(t, false, options);
    await p.getByText(label).waitFor();
    assert.equal(await p.evaluate(() => window.readAttempts), 0);
    assert.equal(await p.isVisible('#app-screen'), false);
  }
});

test('Выбор ограничен разрешёнными карточками', async t => {
  const p = await open(t, false, { peer:true, roles:['employee:alice','manager:bob'] });
  await p.waitForSelector('#access-actions button');
  assert.equal(await p.locator('#access-actions button').count(), 2);
  assert.equal(await p.getByText(/Ева Тест/).count(), 0);
  await p.getByRole('button',{name:/Менеджер/}).click();
  await p.waitForSelector('#manager-app-screen');
  await p.click('#aji-close');
  await p.reload();
  await p.waitForSelector('#manager-app-screen');
  await p.click('[onclick="doManagerLogout()"]');
  await p.waitForSelector('#access-actions button');
  await p.getByRole('button',{name:/Сотрудник/}).click();
  await p.waitForSelector('#app-screen');
});

test('Вход заново проверяется при перезагрузке, выход закрывает Mini App', async t => {
  const p = await open(t);
  await login(p);
  await p.reload();
  await p.locator('#greeting-name').filter({ hasText: 'Алиса' }).waitFor();
  await p.click('[onclick="doLogout()"]');
  await p.waitForFunction(() => localStorage.getItem('test-closed') === 'yes');
});

test('Сотрудник: график, события и магазин', async t => {
  const p = await open(t);
  await login(p);
  for (const tab of ['sched', 'events']) {
    await p.click(`button.tb-item[onclick^="switchTab('${tab}'"]`);
    await p.waitForSelector('#tab-' + tab);
    if (tab === 'sched') {
      await p.click('#sst-next');
      const grid = p.locator('#sub-next .wish-day-grid');
      await grid.waitFor({timeout:3000});
      await grid.locator('button').last().click();
      assert.equal(await grid.locator('button').last().getAttribute('aria-pressed'),'true');
      await p.click('#sst-all');
      await p.waitForSelector('#full-table-a .ft-row-me');
      assert.equal(await p.locator('#full-table-a .ft-head-day').count(),7);
    }
  }
  assert.equal(await p.isVisible('[data-aji-tab="game"]'), false);
  await p.evaluate(() => document.querySelector('[data-aji-tab="game"]').click());
  await p.click('.hinkali-hist-btn');
  await p.locator('#shop-main').filter({ hasText: 'Десерт' }).waitFor();
});

test('Пожелания: отпуск заблокирован, выходной и комментарий сохранены', async t => {
  const p = await open(t);
  await login(p);
  await p.click(`button.tb-item[onclick^="switchTab('wishes'"]`);
  const days = p.locator('.wish-day-cell');
  assert.ok(await days.nth(2).isDisabled());
  await days.first().click();
  await p.fill('#wish-comment', 'Тест');
  await p.setViewportSize({width:320,height:700});
  await p.click('#wishes-submit-btn');
  assert.ok(await p.locator('#wishes-confirm').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await p.click('#wishes-confirm [value=cancel]');
  assert.deepEqual(await p.evaluate(()=>window.testData.wishes),{});
  await p.click('#wishes-submit-btn');
  await p.click('#wishes-confirm [value=send]');
  await p.waitForSelector('#wishes-edit');
  await p.waitForSelector('#wishes-status-badge');
  assert.equal(await p.isVisible('#wishes-form'),false);
  assert.ok(await p.isVisible('#wishes-edit svg'));
  assert.ok(await p.isVisible('#wishes-period-title'));
  assert.equal(await p.locator('#wishes-period-title').evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)');
  await p.click('[data-aji-tab=home]');
  await p.click('[data-aji-tab=wishes]');
  await p.click('#wishes-edit');
  assert.equal(await p.inputValue('#wish-comment'),'Тест');
  await p.fill('#wish-comment','Обновлено');
  await p.evaluate(()=>{window.failWish=true;});
  await p.click('#wishes-submit-btn');
  await p.click('#wishes-confirm [value=send]');
  await p.getByText('Не удалось отправить. Повторить').waitFor();
  assert.equal(await p.inputValue('#wish-comment'),'Обновлено');
  await p.evaluate(()=>{window.failWish=false;});
  await p.click('#wishes-submit-btn');
  await p.click('#wishes-confirm [value=send]');
  await p.waitForSelector('#wishes-edit');
  const saved = await p.evaluate(() => window.testData.wishes['2030_август_1-15_alice']);
  assert.deepEqual(saved.offDays, [1]);
  assert.equal(saved.comment, 'Обновлено');
});

test('Менеджер: кабинет и рабочие вкладки', async t => {
  const p = await open(t, false, { roles: ['manager:bob'] });
  await p.locator('#mgr-greeting-name').filter({ hasText: 'Борис' }).waitFor();
  await p.click('#aji-close');
  assert.equal(await p.getByRole('button',{name:'Состав',exact:true}).count(),0);
  await p.click('#mgr-wishes-btn');
  await p.waitForSelector('.wish-day-cell');
  assert.equal(await p.locator('.wish-day-cell').count(),31);
  await p.locator('.wish-day-cell').first().click();
  await p.locator('.wish-day-cell').first().click();
  assert.equal(await p.isVisible('#wishes-strict-cmt-wrap'),false);
  assert.equal(await p.isVisible('.wish-qbtns'),false);
  await p.fill('#wish-comment','Смена');
  await p.click('#wishes-submit-btn');
  await p.click('#wishes-confirm [value=send]');
  await p.waitForSelector('#wishes-edit');
  assert.equal(await p.evaluate(()=>window.testData.wishes['managers_2030-08_bob'].comment),'Смена');
  for (const tab of ['sched', 'tasks', 'events']) {
    await p.click(`#mgr-tab-bar button[onclick^="switchMgrTab('${tab}'"]`);
    await p.waitForSelector('#tab-mgr-' + tab);
  }
});

test('Администратор: вход владельца и управление графиком', async t => {
  const p = await open(t, true);
  await p.waitForSelector('#screen-manager');
  for (const tab of ['wishes', 'vacations', 'status', 'schedule']) {
    await p.click('[data-tab="' + tab + '"]');
    await p.waitForSelector('#tab-' + tab);
  }
  assert.match(await p.innerText('#tab-schedule'), /Алиса/);
});

test('Игра: правильный ответ начисляет баллы, следующий вопрос реагирует на нажатие', async t => {
  const p = await open(t);
  await login(p);
  await p.evaluate(() => document.querySelector('[data-aji-tab="game"]').click());
  const balance = p.locator('.hinkali-count');
  const before = Number(await balance.innerText());
  await p.getByRole('button', { name: 'Чабер', exact: true }).click();
  assert.ok(Number(await balance.innerText()) > before);
  await p.click('.quiz-next-btn');
  await p.click('.tf-false');
  await p.waitForSelector('.quiz-next-btn');
});

test('Смена: открытие рабочего дня и переход к передаче без отправки', async t => {
  const p = await open(t);
  await login(p);
  await p.click(`button[onclick^="switchTab('sched'"]`);
  await p.click('#tab-sched .day-card.work');
  await p.waitForSelector('#swap-sheet-backdrop.open');
  await p.click('#swap-tab-give');
  await p.waitForSelector('#swap-tab-give.active');
});

test('Настройки на телефоне скрывают очистку периода до раскрытия', async t => {
  const p = await open(t, true);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForSelector('#screen-manager');
  await p.getByRole('button', { name: 'Настройки', exact: true }).click();
  const cleanup = p.getByRole('button', { name: 'Очистить расписание' });
  assert.equal(await cleanup.isVisible(), false);
  await p.click('.period-cleanup summary');
  assert.equal(await cleanup.isVisible(), true);
  assert.equal(await p.locator('#cfg-ckey, script[src*="onesignal"]').count(), 0);
});

test('Администратор: дополнительные вкладки и открытие редактора смены', async t => {
  const p = await open(t, true);
  await p.waitForSelector('#screen-manager');
  for (const tab of ['exceptions', 'history', 'events', 'feedback', 'admin', 'schedule']) {
    await p.click('[data-tab="' + tab + '"]');
    await p.waitForSelector('#tab-' + tab);
  }
  await p.evaluate(async()=>{
    const {state}=await import('./src/admin/shared.js');
    const {renderSchedGrid}=await import('./src/admin/schedule.js');
    state.wishesArr=[{employeeId:'alice',strictDays:[1,2,4],dayComments:{1:'Экзамен <утром>',2:'   ',4:'Поездка'}}];
    renderSchedGrid();
  });
  const popup=p.locator('#cell-popup');
  for(const [day,reason] of [[1,'Экзамен <утром>'],[2,''],[4,'Поездка']]){
    await p.click(`#tab-schedule [data-empid="alice"][data-day="${day}"]`);
    assert.equal(await popup.locator('.pop-wish strong').innerText(),'Просит выходной');
    assert.deepEqual(await popup.locator('.pop-wish div').allTextContents(),reason?[reason]:[]);
    const box=await popup.boundingBox();
    assert.ok(box.y>=0 && box.y+box.height<=900 && box.x+box.width<=1440);
    await p.click(`#tab-schedule [data-empid="alice"][data-day="${day}"]`);  }
});

test('События: из списка открывается карточка выбранного мероприятия', async t => {
  const p = await open(t);
  await login(p);
  await p.click(`button[onclick^="switchTab('events'"]`);
  const card = p.locator('#events-list .ev-card').first();
  const title = await card.locator('.ev-ttl').innerText();
  await card.click();
  await p.waitForSelector('#ev-modal.open');
  assert.equal(await p.innerText('#ev-modal-title'), title);
});

for (const accept of [true, false]) {
  test('Обмен в двух браузерных профилях: ' + (accept ? 'принятие' : 'отказ'), async t => {
    const sender = await open(t, false, { peer: true });
    const schedule = `button[onclick^="switchTab('sched'"]`;
    await login(sender);
    await sender.click(schedule);
    await sender.click('#tab-sched .day-card.work');
    await sender.click('.swap-emp-item');
    await sender.click('#swap-send-btn');
    const request = await sender.evaluate(() => window.testData.swapRequests.example);
    assert.equal(request.fromEmployeeId, 'alice');
    assert.equal(request.toEmployeeId, 'eva');
    assert.equal(request.status, 'pending');

    // Transfer only the pending document. Each browser has its own local storage.
    const receiver = await open(t, false, { peer: true, request, roles: ['employee:eva'] });
    await login(receiver);
    await receiver.click(schedule);
    await receiver.click(accept ? '.swap-req-btn.accept' : '.swap-req-btn.decline');
    const data = await receiver.evaluate(() => window.testData);
    assert.equal(data.swapRequests.example.status, accept ? 'accepted' : 'declined');
    const cells = data.schedules[request.schedId].cells;
    assert.equal(cells.alice.days[1], accept ? 'В' : 'У');
    assert.equal(cells.eva.days[1], accept ? 'У' : 'В');
  });
}

test('При отказе базы вход закрыт на обеих страницах', async t => {
  for (const admin of [false, true]) {
    const p = await open(t, admin, { denied: true });
    await p.getByText(admin ? /Доступ к базе закрыт/ : /Не удалось подтвердить/).waitFor();
    if (admin) assert.equal(await p.isVisible('#screen-login'), false);
    else assert.equal(await p.isVisible('#app-screen'), false);
  }
});

test('Старые локальные данные не обходят привязку и удаляются', async t => {
  const p = await open(t, false, {pending:true});
  await p.evaluate(() => {
    localStorage.setItem('hiv_session_v1', JSON.stringify({id:'alice',pin:'1234'}));
    localStorage.setItem('hiv_mgr_session', JSON.stringify({id:'bob'}));
  });
  await p.reload();
  await p.getByText(/Введи PIN/).waitFor();
  assert.equal(await p.evaluate(() => localStorage.length), 0);
  assert.equal(await p.evaluate(() => window.readAttempts), 0);
});

test('Привязка PIN открывает только тестовый график', async t => {
  const p = await open(t,false,{pending:true});
  const {view} = await import('../server/pilot-data.mjs');
  const roster = [{id:'demo',active:true,name:'Тест'}];
  const pilot = view({roster,demo:{}},'demo',Date.now());
  const profiles = [require('node:crypto').createHash('sha256').update('employee:demo').digest('hex')];
  await p.route('**/telegram/bind',route=>{
    assert.equal(route.request().postDataJSON().initData,'signed-test');
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'https://app.test'},json:{pilot,profiles,session:'mock'}});
  });
  await p.getByLabel('PIN',{exact:true}).fill('81746293');
  await p.click('#access-actions button');
  await login(p);
  await p.getByText(/Тестовый график/).waitFor();
  await p.emulateMedia({ reducedMotion:'reduce' });
  await p.click('#aji-start');
  for (let i=0; i<3; i++) await p.click('#aji-next');
  await assertFeedbackSpot(p, '#tab-home .section:last-child .s-label');
  assert.match(await p.innerText('#aji-copy'), /отправка отключена/);
  await p.click('#aji-close');
  assert.equal(await p.evaluate(()=>window.readAttempts),0);
  assert.doesNotMatch(await p.evaluate(()=>JSON.stringify(localStorage)),/81746293|mock/);
});

test('Дни рождения по Москве, Новый год, 29 февраля, граница 30 дней',async()=>{
  const {upcoming}=await import('../src/modules/home/birthdays.js');
  const rows=['01.01','31.12','29.02','31.01','30.01','31.04'].map(date=>({date,name:'Тест'}));
  assert.deepEqual(upcoming(rows,Date.parse('2026-12-30T21:00Z')).map(x=>x.days),[0,1,30]);
  assert.deepEqual(upcoming(rows,Date.parse('2028-02-28T15:00Z')).map(x=>x.days),[1]);
});
test('Админка сохраняет день рождения отдельно от открытых карточек',async t=>{
  const p=await open(t,true);
  await p.waitForSelector('#screen-manager');
  await p.click('[data-tab="admin"]');
  const birthdays={};
  await p.route('**/calendar',route=>{
    const {action,id,date,name}=route.request().postDataJSON();
    if(action==='birthday')birthdays[id]={name,date};
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'https://app.test'},json:{birthdays,events:{}}});
  });
  p.on('dialog',d=>d.accept('mock'));
  await p.fill('#ne-name','Тест');
  await p.fill('#ne-pin','9988');
  await p.fill('#ne-birthday','31.04');
  await p.click('[onclick="addEmp()"]');
  assert.equal(await p.evaluate(()=>window.testData.employees.example),undefined);
  await p.fill('#ne-birthday','29.02');
  await p.click('[onclick="addEmp()"]');
  await p.locator('#elr-example').getByText(/29\.02/).waitFor();
  assert.equal(birthdays.example.date,'29.02');
  assert.doesNotMatch(JSON.stringify(await p.evaluate(()=>window.testData.employees)),/29\.02/);
});

test('Сверка записей отделяет короткие имена и сохраняет ручной выбор',async t=>{
  const p=await open(t,true);
  await p.waitForSelector('#screen-manager');
  await p.click('[data-tab="events"]');
  const id='tg-abc';
  const calendar={birthdays:{},events:{[id]:{id,title:'Курс',sheetUrl:'https://docs.google.com/',date:'2030-01-01'}}};
  let saved;
  await p.route('**/calendar',route=>{
    const {action,employee}=route.request().postDataJSON();
    if(action==='match')saved=employee;
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'https://app.test'},json:action==='attendance'?{entries:[{key:'a',row:3,name:'Алиса',declined:false,employee:saved}]}:calendar});
  });
  p.on('dialog',d=>d.accept('mock'));
  await p.getByRole('button',{name:'Открыть календарь Telegram'}).click();
  await p.getByText('Сверить запись',{exact:true}).click();
  const box=p.locator('#attendance-'+id);
  await box.getByText('Без подтверждённого совпадения · 1').waitFor();
  await box.locator('select').selectOption('alice');
  await box.getByText('Все сопоставлены').waitFor();
  assert.equal(saved,'alice');
});

test('Админка открывает календарь приложения без старых записей, прошедшие свернуты',async t=>{
  const p=await open(t,true);
  await p.waitForSelector('#screen-manager');
  const events={
    old:{id:'old',sortKey:'2020-01-01',title:'Прошлое'},
    later:{id:'later',sortKey:'2090-05-02',title:'Позже'},
    first:{id:'first',sortKey:'2090-05-01',title:'Первое'}
  };
  p.on('dialog',d=>d.accept('mock'));
  await p.route('**/calendar',route=>{
    const {action,event}=route.request().postDataJSON();
    if(action==='create')events.new={id:'new',...event};
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'https://app.test'},json:{birthdays:{},events}});
  });
  await p.click('[data-tab="events"]');
  const box=p.locator('#events-admin-list');
  await box.getByText('Первое').waitFor();
  assert.match(await box.innerText(),/Первое[\s\S]*Позже/);
  assert.doesNotMatch(await box.innerText(),/Тренинг|Прошлое/);
  await box.locator('summary').click();
  await box.getByText('Прошлое',{exact:true}).waitFor();
  await p.getByText('Добавить событие вручную').click();
  await p.fill('#ev-title','Вручную');
  await p.fill('#ev-sort-key','2090-05-03');
  await p.click('[onclick="addEvent()"]');
  await box.getByText('Вручную',{exact:true}).waitFor();
  events.first.title='Новое название';
  await p.click('[data-tab="admin"]');
  await p.click('[data-tab="events"]');
  await box.getByText('Новое название').waitFor();
});

test('Запись и обязательная причина отказа в тестовом календаре',async t=>{
  const p=await open(t,false,{pending:true});
  const {view}=await import('../server/pilot-data.mjs');
  const id='tg-'+'a'.repeat(24);
  const events={[id]:{id,title:'Курс',sortKey:'2099-12-21',date:'21 декабря',type:'training',sheetUrl:'https://docs.google.com/spreadsheets/d/example_sheet_12345/edit'}};
  const pilot=view({roster:[{id:'demo',active:true,name:'Тест'}],demo:{},calendar:{events}},'demo',Date.now());
  const profiles=[require('node:crypto').createHash('sha256').update('employee:demo').digest('hex')];
  const headers={'Access-Control-Allow-Origin':'https://app.test'};
  await p.route('**/telegram/bind',route=>route.fulfill({headers,json:{pilot,profiles,session:'fixture'}}));
  const sent=[];
  await p.route('**/pilot/action',route=>{
    const {command}=route.request().postDataJSON();
    if(command.action==='eventResponse'){
      sent.push(command);
      pilot.events[0].myResponse=command.status==='clear'?null:command.status;
    }
    return route.fulfill({headers,json:{pilot}});
  });
  await p.getByLabel('PIN',{exact:true}).fill('81746293');
  await p.click('#access-actions button');
  await login(p);
  await p.click('#mini-events-container .mini-event-row');
  const panel=p.locator('.signup');
  await panel.getByText('Записаться',{exact:true}).click();
  await panel.getByText('Подтвердить в HiV').click();
  await p.waitForSelector('.signup-saved');
  assert.equal(await p.locator('.signup strong').evaluate(el=>getComputedStyle(el).color),'rgb(255, 105, 105)');
  await panel.getByText('Снять ответ в HiV').click();
  await p.waitForSelector('.signup-saved',{state:'detached'});
  await panel.getByText('Не смогу').click();
  await panel.getByText('Отправить отказ').click();
  assert.equal(sent.length,2);
  await panel.getByLabel('Причина отказа').fill('Личное');
  await panel.getByText('Отправить отказ').click();
  await panel.getByText(/Ты отметил/).waitFor();
  assert.deepEqual(sent.map(e=>e.status),['coming','clear','declined']);
  assert.equal(sent[2].reason,'Личное');
  assert.doesNotMatch(await p.evaluate(()=>JSON.stringify(localStorage)),/Личное/);
});

test('Ответы HiV открываются отдельно и скрываются при уходе из событий',async t=>{
  const p=await open(t,true);
  await p.waitForSelector('#screen-manager');
  const id='tg-'+'a'.repeat(24);
  const event={id,title:'Курс',sortKey:'2099-12-21',date:'21 декабря',sheetUrl:'https://docs.google.com/spreadsheets/d/example_sheet_12345/edit'};
  p.on('dialog',d=>d.accept('owner'));
  await p.route('**/calendar',route=>{
    const {action}=route.request().postDataJSON();
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'https://app.test'},json:action==='responses'?
      {answers:[{name:'Один',status:'declined',reason:'<b>Личное</b>'},{name:'Два',status:'waiting'}]}:
      {birthdays:{},events:{[id]:event}}});
  });
  await p.click('[data-tab="events"]');
  await p.getByText('Ответы HiV',{exact:true}).click();
  const box=p.locator('#responses-'+id);
  await box.getByText('Не ответили · 1').waitFor();
  assert.match(await box.innerText(),/<b>Личное<\/b>/);
  await p.click('[data-tab="admin"]');
  assert.equal(await box.textContent(),'');
});

test('Разрешённая запись требует отдельного подтверждения и проверяет результат',async t=>{
  const p=await open(t,false,{pending:true});
  const {view}=await import('../server/pilot-data.mjs');
  const id='tg-'+'a'.repeat(24);
  const events={[id]:{id,title:'Курс',sortKey:'2099-12-21',date:'21 декабря',type:'training',sheetUrl:'https://docs.google.com/spreadsheets/d/example_sheet_12345/edit'}};
  const pilot=view({roster:[{id:'demo',active:true,name:'Иван Тест',liveSheets:true}],demo:{},calendar:{events}},'demo',Date.now());
  const profiles=[require('node:crypto').createHash('sha256').update('employee:demo').digest('hex')];
  const headers={'Access-Control-Allow-Origin':'https://app.test'};
  await p.route('**/telegram/bind',route=>route.fulfill({headers,json:{pilot,profiles,session:'fixture'}}));
  const sent=[];
  await p.route('**/pilot/action',route=>{
    const {command}=route.request().postDataJSON();
    if(command.action==='book'){
      sent.push(command);
      pilot.events[0].myResponse=sent.length===1?'pending':'booked';
    }
    return route.fulfill({headers,json:{pilot}});
  });
  await p.getByLabel('PIN',{exact:true}).fill('81746293');
  await p.click('#access-actions button');
  await login(p);
  await p.click('#mini-events-container .mini-event-row');
  const panel=p.locator('.signup');
  await panel.getByText('Записаться',{exact:true}).click();
  assert.equal(sent.length,0);
  await panel.getByText('Записаться в общую таблицу').click();
  await panel.getByText('Проверить запись').click();
  await panel.getByText('Запись в таблице подтверждена').waitFor();
  assert.equal(sent[0].name,'Иван Тест');
  assert.equal(sent[0].sheetUrl,events[id].sheetUrl);
});

test('Пожелания: поиск, группы, общий комментарий и сохранение темы', async t => {
  const p = await open(t, true);
  await p.waitForSelector('#screen-manager');
  await p.click('#theme-toggle');
  await p.click('[data-tab="wishes"]');
  await p.evaluate(async () => {
    const { state } = await import('./src/admin/shared.js');
    const { renderWishes } = await import('./src/admin/wishes.js');
    state.wishesArr = [
      { employeeId: 'alice', name: 'Алиса Тест', comment: 'Общий <текст>', strictDays: [2] },
      { name: 'Пётр Тест', sub: 'ПРО' },
      { name: 'Ира Тест', dept: 'Ранеры' },
      { name: 'Менеджер Тест', dept: 'Менеджеры', employeeId: 'bob' },
      { name: 'Архив' }
    ];
    renderWishes();
  });
  assert.deepEqual(await p.locator('#wishes-body h3').allTextContents(),
    ['ПРО · 1', 'Официанты · 1', 'Раннеры · 1', 'Менеджеры · 1', 'Без группы · 1']);
  assert.equal(await p.innerText('.wc-comment'), 'Общий <текст>');
  await p.fill('#wish-search', 'тест ПЕТ');
  assert.equal(await p.innerText('.wc-name'), 'Пётр Тест');
  await p.selectOption('#wish-role', 'Раннеры');
  assert.equal(await p.locator('.wish-card').count(), 0);
  await p.fill('#wish-search', '');
  assert.equal(await p.innerText('.wc-name'), 'Ира Тест');
  await p.selectOption('#wish-role', 'Менеджеры');
  assert.equal(await p.innerText('.wc-name'), 'Менеджер Тест');
  await p.reload();
  await p.waitForSelector('#screen-manager');
  assert.equal(await p.getAttribute('#theme-toggle', 'aria-pressed'), 'true');
});

test('Аджи проводит экскурсию, запоминает выбор и даёт повторить подсказки', async t => {
  const p = await open(t);
  await p.waitForSelector('#aji-tour[open]');
  await p.setViewportSize({ width: 320, height: 568 });
  assert.match(await p.innerText('#aji-copy'),/Я Аджи/);
  for (let i=0; i<20; i++) {
    const tab = i<4 ? 'home' : i<10 ? 'sched' : i<16 ? 'wishes' : i<19 ? 'events' : 'home';
    assert.equal(await p.getAttribute('#app-screen .tb-item.active', 'data-aji-tab'), tab);
    assert.equal(await p.innerText('#aji-progress'), (i+1)+' / 20');
    const gesture = i === 19 ? 'clap' : ['wave', 'like', 'jump', 'heart'][i % 4];
    assert.equal(await p.locator('#aji-bubble .aji-face').evaluate(e => getComputedStyle(e).animationName), 'aji-' + gesture);
    if (i===3) await assertFeedbackSpot(p, '#anon-card .anon-trigger');
    if (i===6) await p.waitForSelector('#swap-sheet-backdrop.open');
    if (i===7) await p.waitForSelector('#swap-tab-give.active');
    if (i===12) assert.match(await p.innerText('#aji-copy'), /каждому обязательному/);
    if (i===17) await p.waitForSelector('#ev-modal.open');
    if (i===18) assert.match(await p.innerText('#aji-copy'), /нет записи/);
    assert.ok(await p.locator('#aji-bubble').evaluate(e => e.scrollWidth <= e.clientWidth));
    await p.click('#aji-next');
  }
  assert.deepEqual(await p.evaluate(() => window.testData.swapRequests), {});
  assert.deepEqual(await p.evaluate(() => window.testData.wishes), {});
  assert.equal(await p.isVisible('#aji-tour'), false);
  await p.reload();
  await p.waitForSelector('#app-screen');
  assert.equal(await p.isVisible('#aji-tour'), false);
  assert.equal(await p.isVisible('#aji-skip'), false);
  await p.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await p.locator('#aji-welcome .aji-face').evaluate(e => getComputedStyle(e).animationName), 'none');
  await p.click('#aji-start');
  await p.click('#aji-next');
  await p.click('#aji-back');
  assert.equal(await p.innerText('#aji-progress'), '1 / 20');
  assert.equal(await p.getAttribute('#aji-bubble', 'data-gesture'), 'wave');
  assert.equal(await p.locator('#aji-bubble .aji-face').evaluate(e => getComputedStyle(e).animationName), 'none');
  await p.click('#aji-close');
  assert.equal(await p.isVisible('#aji-tour'), false);
});

test('Аджи объясняет закрытый сбор и не меняет пожелания', async t => {
  const p = await open(t);
  await login(p);
  await p.emulateMedia({ reducedMotion:'reduce' });
  await p.evaluate(() => { window.testData.config.main.wishDeadline = '2000-01-01'; });
  await p.click('#aji-start');
  for (let i=0; i<10; i++) await p.click('#aji-next');
  await p.waitForSelector('#wishes-closed');
  await p.locator('#aji-copy').filter({ hasText: 'сбор закрыт' }).waitFor();
  await p.click('#aji-next');
  const panel=p.locator('.aji-practice');
  const day=panel.locator('.wish-day-cell').first();
  await day.click();
  assert.match(await day.getAttribute('class'),/wdc-soft/);
  await day.click();
  assert.match(await day.getAttribute('class'),/wdc-hard/);
  await p.click('#aji-next');
  await panel.locator('input').first().fill('Учёба');
  await p.click('#aji-next');
  await panel.getByText('Всё вечер',{exact:false}).click();
  await p.click('#aji-next');
  await panel.locator('textarea').fill('Пример');
  await p.click('#aji-next');
  await panel.locator('button').click();
  assert.match(await panel.innerText(),/Подано/);
  await p.click('#aji-next');
  assert.equal(await panel.count(),0);
  await p.click('#aji-back');
  await panel.waitFor();
  await p.keyboard.press('Escape');
  assert.equal(await panel.count(),0);
  assert.equal(await p.isVisible('#wishes-form'),false);
  assert.equal(await p.isVisible('#aji-tour'), false);
  assert.deepEqual(await p.evaluate(() => window.testData.wishes), {});
});

async function assertFeedbackSpot(p, selector) {
  await p.waitForFunction(selector => {
    const target = document.querySelector(selector).getBoundingClientRect();
    const spot = document.querySelector('#aji-spot').getBoundingClientRect();
    const home = document.querySelector('#tab-home').getBoundingClientRect();
    const bubble = document.querySelector('#aji-bubble').getBoundingClientRect();
    return target.height > 0 && target.bottom <= home.bottom &&
      Math.abs(spot.top - target.top + 4) < 1 && spot.bottom >= target.bottom &&
      bubble.bottom < spot.top;
  }, selector);
}

test('Декабрь и январь разделены, обмен доступен только для текущего графика', async t => {
  const p = await open(t);
  await login(p);
  await p.clock.setFixedTime(new Date('2026-12-31T12:00:00Z'));
  await p.evaluate(() => {
    const nextPeriod = { year:2027, month:'январь',periodStart:1,periodEnd:15,published:true };
    window.testData.config.main = { year:2026,month:'Декабрь',periodStart:16,periodEnd:31,nextPeriod };
    window.testData.schedules['2026_Декабрь_16-31'] = {cells:{alice:{days:{31:'У'}}}};
    window.testData.schedules['2027_январь_1-15'] = {cells:{alice:{days:{1:'В'}}}};
  });
  await p.click('[data-aji-tab="sched"]');
  await p.waitForSelector('#my-strip-next .work');
  assert.equal(await p.locator('#my-strip-next [onclick]').count(),0);
  assert.equal(await p.innerText('#my-strip .today .dc-num'),'31');
  await p.evaluate(() => {window.testData.config.main = window.testData.config.main.nextPeriod;});
  await p.click('[data-aji-tab="sched"]');
  await p.locator('#sched-period-label').filter({hasText:'январь'}).waitFor();
  await p.click('[data-aji-tab="home"]');
  await p.locator('#next-shift-container').filter({hasText:'ЗАВТРА'}).waitFor();
  await p.clock.setFixedTime(new Date('2026-12-31T21:01:00Z'));
  await p.click('[data-aji-tab="sched"]');
  await p.waitForSelector('#my-strip .today');
  assert.equal(await p.innerText('#my-strip .today .dc-num'),'1');
});

test('До подтверждения Google нет чтения данных, чужой профиль не получает график', async t => {
  for (const opts of [{guest:true},{stranger:true}]) {
    const p = await open(t,true,opts);
    await p.waitForSelector('#owner-login');
    assert.deepEqual(await p.evaluate(()=>Array.from(new Set(window.collectionsRead))),opts.guest ? [] : ['hivAccess']);
    assert.equal(await p.isVisible('#screen-manager'),false);
  }
});

test('Рабочий вход через Telegram показывает декабрь и январь, без прямого чтения Firestore',async t=>{
  const p=await open(t,false,{pending:true});
  await p.clock.setFixedTime(new Date('2026-12-21T12:00:00Z'));
  const {workspace}=await import('../server/workspace.mjs');
  const previous={year:2026,month:'Декабрь',periodStart:16,periodEnd:31};
  const docs={'config/main':{year:2027,month:'январь',periodStart:1,periodEnd:15,wishDeadline:'2026-12-21T16:15'},
    'schedules/2026_Декабрь_16-31':{cells:{alice:{days:{23:'У'}}}},
    'schedules/2027_январь_1-15':{cells:{alice:{days:{2:'В'}}}}};
  docs['config/main'].nextPeriod={year:2027,month:'январь',periodStart:1,periodEnd:15,published:true};
  const {pilot}=await workspace({staff:async()=>({alice:{name:'Алиса',dept:'Зал'}}),getDoc:async key=>docs[key]?{data:docs[key]}:null},
    {roster:[{id:'alice',work:true,active:true,previous}]},'alice',Date.UTC(2026,11,21,12));
  const profiles=[require('node:crypto').createHash('sha256').update('employee:alice').digest('hex')];
  pilot.tasks=[{id:'one',employeeId:'alice',assignedBy:'Иван',deadline:'2026-12-22',title:'Меню',status:'active'}];
  await p.route('**/telegram/bind',route=>route.fulfill({headers:{'Access-Control-Allow-Origin':'https://app.test'},json:{pilot,profiles,session:'mock'}}));
  await p.route('**/pilot/action',route=>{
    if(route.request().postDataJSON().command.action==='submitTask')pilot.tasks[0].status='pending';
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'https://app.test'},json:{pilot}});
  });
  await p.getByLabel('PIN',{exact:true}).fill('81746293');
  await p.click('#access-actions button');
  await p.waitForSelector('#aji-tour[open]');
  assert.equal(await p.innerText('#aji-progress'),'1 / 20');
  await p.click('#aji-close');
  assert.equal(await p.isVisible('#anon-card'),true);
  await p.click('#tb-ach-btn');
  await p.getByText('Отправить на проверку').click();
  await p.waitForSelector('#tab-ach-content article[data-state=pending]');
  assert.equal(await p.getByText(/Тестовый график/).count(),0);
  await p.click('[data-aji-tab="sched"]');
  await p.waitForSelector('#my-strip-next .work');
  assert.equal(await p.innerText('#my-strip .work .dc-num'),'23');
  assert.equal(await p.innerText('#my-strip-next .work .dc-num'),'2');
  await p.click('[data-aji-tab="wishes"]');
  assert.equal(await p.innerText('#wishes-period-title'),'Январь 2027, 1–15');
  assert.equal(await p.evaluate(()=>window.readAttempts),0);
});

test('PIN explains invalid input and blocks repeated submissions while waiting',async t=>{
  const p=await open(t,false,{pending:true});
  let requests=0;
  let release;
  const wait=new Promise(resolve=>{release=resolve;});
  await p.route('**/telegram/bind',async route=>{
    requests++;
    await wait;
    await route.fulfill({headers:{'Access-Control-Allow-Origin':'https://app.test'},json:{error:'denied'}});
  });
  const field=p.getByLabel('PIN',{exact:true});
  await field.fill('1234');
  await p.click('#access-actions button');
  await p.getByText(/ровно 8 цифр/).waitFor();
  assert.equal(requests,0);
  await field.fill('0123 4567');
  await p.click('#access-actions button');
  await p.getByText(/Ждём ответ сервера/).waitFor({timeout:9000});
  assert.equal(await field.isDisabled(),true);
  assert.equal(requests,1);
  release();
  await p.getByText(/Неверный PIN/).waitFor();
  assert.equal(await field.isEnabled(),true);
});

test('Менеджер входит по PIN, согласует заявку и публикует встречу через сервер',async t=>{
  const p=await open(t,false,{pending:true});
  const headers={'Access-Control-Allow-Origin':'https://app.test'};
  await p.clock.setFixedTime(new Date('2026-12-23T12:00:00Z'));
  const pilot={work:true,manager:true,self:'m',
    birthdays:[{name:'Анна',date:'23.12'},{name:'Тест',date:'01.01'},{name:'Позже',date:'01.02'}],
    managers:[{id:'m',name:'Тест'}],managerCells:{m:{days:{3:'У'}}},
    config:{year:2030,month:'август',periodStart:1,periodEnd:15,key:'2030_август_1-15'},
    cells:{a:{days:{3:'В'}}},employees:[{id:'a',name:'Анна'}],events:[1,2,3].map(day=>({
      id:'prior'+day,title:'Тренинг '+day,sortKey:'2030-08-0'+day,time:'10:00'
    })),
    requests:[{id:'r',day:3,type:'give',fromEmployeeName:'Анна',toEmployeeName:'Борис',fromShift:'В'}]};
  const profiles=[require('node:crypto').createHash('sha256').update('manager:m').digest('hex')];
  await p.route('**/telegram/bind',route=>route.fulfill({headers,json:{pilot,profiles,session:'test'}}));
  const actions=[];
  await p.route('**/pilot/action',route=>{
    const {command}=route.request().postDataJSON();
    actions.push(command.action);
    if(command.action==='approve'&&command.id==='r')pilot.requests=[];
    if(command.action==='assignTask')pilot.tasks=[{...command,employeeName:'Анна',id:'t',status:'active'}];
    if(command.action==='createEvent')pilot.events.push({...command.event,id:'meeting',date:command.event.sortKey});
    return route.fulfill({headers,json:{pilot}});
  });
  await p.getByLabel('PIN',{exact:true}).fill('81746293');
  await p.click('#access-actions button');
  await p.click('#aji-next');
  await p.getByText('Кто выходит на замену?',{exact:true}).waitFor();
  for(let i=2;i<=8;i++)await p.click('#aji-next');
  await p.locator('#aji-copy').filter({hasText:'сбор закрыт'}).waitFor();
  assert.equal(await p.isVisible('#mgr-wishes-btn'),false);
  for(let i=9;i<=11;i++)await p.click('#aji-next');
  await p.click('#aji-next');
  assert.deepEqual(actions.filter(action=>action!=='read'),[]);
  assert.deepEqual(await p.locator('#tab-mgr-home .bm-name').allTextContents(),['Анна','Тест']);
  assert.match(await p.locator('#tab-mgr-home .bm-tag').first().innerText(),/Сегодня/);
  await p.click('#mgr-review-list button:last-child');
  await p.getByText('График обновлён',{exact:true}).waitFor();
  await p.click('#mgr-tab-bar button:nth-child(3)');
  await p.click('#mgr-task-create summary');
  await p.selectOption('#mgr-task-emp','a');
  await p.fill('#mgr-task-title','Сервировка');
  assert.equal(await p.locator('#mgr-task-form').evaluate(f=>f.checkValidity()),false);
  await p.fill('#mgr-task-deadline','2030-08-03');
  await p.click('#mgr-task-form button');
  await p.locator('#mgr-tasks-list article').filter({hasText:'03.08.2030'}).waitFor();
  await p.click('#mgr-tab-bar button[onclick^="switchMgrTab(\'events\'"]');
  await p.click('#mgr-create summary');
  for(const width of [320,375,390]){
    await p.setViewportSize({width,height:640});
    assert.ok(await p.locator('#mgr-event-form').evaluate(form=>{
      const a=form.elements.sortKey.getBoundingClientRect(),b=form.elements.time.getBoundingClientRect();
      return form.scrollWidth<=form.clientWidth && (a.right<=b.left||a.bottom<=b.top) && b.right<=form.getBoundingClientRect().right;
    }));
  }
  await p.fill('#mgr-ev-title','Планёрка');
  await p.fill('#mgr-ev-date','2030-08-03');
  await p.fill('#mgr-event-form [name=time]','15:00');
  await p.selectOption('#mgr-event-form [name=mode]','internal');
  await p.locator('#mgr-event-form button').scrollIntoViewIfNeeded();
  await p.click('#mgr-event-form button');
  await p.locator('#mgr-events-list button').filter({hasText:'Планёрка'}).click();
  await p.waitForSelector('#manager-app-screen #ev-modal.open');
  assert.equal(await p.innerText('#ev-modal-title'),'Планёрка');
  assert.equal(await p.locator('#ev-modal .signup').count(),0);
  await p.locator('#ev-modal').click({position:{x:5,y:5}});
  await p.click('#mgr-tab-bar button:first-child');
  const fourth=p.locator('#mgr-mini-events button').nth(3);
  assert.match(await fourth.innerText(),/Планёрка/);
  await fourth.click();
  await p.waitForSelector('#ev-modal.open');
  assert.equal(await p.innerText('#ev-modal-title'),'Планёрка');
  for(const width of [390,320]){
    await p.setViewportSize({width,height:720});
    for(const selector of ['#bday-card','#mgr-mini-events','.ev-modal-scroll']){
      assert.ok(await p.locator(selector).evaluate(el=>el.scrollWidth<=el.clientWidth+1),selector);
    }
  }
  assert.equal(await p.evaluate(()=>window.readAttempts),0);
});

test('Задачи: назначение, возврат, повторная сдача и приёмка',async t=>{
  const {fixture,now}=await import('./workspace-fixture.mjs');
  const {act,store,docs,s}=fixture();
  docs['employees/a']=(await store.staff()).a;
  async function board(id){
    const manager=id==='m';
    const p=await open(t,false,{pending:true,tab:'tasks'});
    await p.clock.setFixedTime(new Date(now));
    const headers={'Access-Control-Allow-Origin':'https://app.test'};
    const role=manager?'manager:m':'employee:a';
    const profiles=[require('node:crypto').createHash('sha256').update(role).digest('hex')];
    await p.route('**/telegram/bind',async route=>route.fulfill({headers,json:{...await act(id),profiles,session:'mock'}}));
    await p.route('**/pilot/action',async route=>route.fulfill({headers,json:await act(id,route.request().postDataJSON().command)}));
    await p.getByLabel('PIN',{exact:true}).fill('81746293');
    await p.click('#access-actions button');
    await p.waitForSelector(manager?'#tab-mgr-tasks':'#tab-ach-content');
    assert.equal(await p.isVisible('#aji-tour'),false);
    return p;
  }
  const author=await board('m');
  await author.click('#mgr-task-create summary');
  await author.selectOption('#mgr-task-emp','a');
  await author.fill('#mgr-task-title','Меню');
  await author.fill('#mgr-task-deadline','2026-12-22');
  await author.click('#mgr-task-form button');
  await author.waitForSelector('#mgr-tasks-list article[data-state=active]');
  for(const [decision,state] of [['Вернуть','active'],['Принять','done']]){
    const employee=await board('a');
    await employee.getByText('Отправить на проверку').click();
    await employee.waitForSelector('#tab-ach-content article[data-state=pending]');
    const manager=await board('m');
    await manager.locator('#mgr-tasks-list').getByText(decision,{exact:true}).click();
    await manager.waitForSelector('#mgr-tasks-list article[data-state='+state+']');
  }
  const employee=await board('a');
  await employee.locator('#tab-ach-content article[data-state=done]').filter({hasText:'Меню'}).waitFor();
  assert.deepEqual(s.work.notices.map(n=>n.id),['a','m','a','m','a']);
});

test('Пожелания: открытие и закрытие вкладки у обеих ролей без перезагрузки',async t=>{
  for(const manager of [false,true]){
    const p=await open(t,false,manager?{roles:['manager:bob']}:{});
    if(manager)await p.click('#aji-close');
    else await login(p);
    const button=p.locator(manager?'#mgr-wishes-btn':'[data-aji-tab="wishes"]');
    const change=async value=>p.evaluate(v=>{
      window.testData.config.main.wishDeadline=v;
      document.dispatchEvent(new Event('hiv-calendar'));
    },value);
    await change('');
    await button.waitFor({state:'hidden'});
    await change('2030-07-30T18:00');
    await button.click();
    await p.waitForSelector('#wishes-form');
    for(const width of [390,320]){
      await p.setViewportSize({width,height:844});
      assert.ok(await p.locator('#tab-wishes').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    }
    await change('2020-01-01T10:00');
    await button.waitFor({state:'hidden'});
    await p.waitForSelector(manager?'#tab-mgr-home':'#tab-home');
  }
});

test('Админка: отдельный месяц менеджеров сохраняет дежурства обеих половин',async t=>{
  const p=await open(t,true);
  await p.waitForSelector('#screen-manager');
  await p.evaluate(()=>{
    window.testData.schedules['2030_август_1-15'].managers.bob={days:{1:'У'}};
    window.testData.schedules['2030_август_16-31']={cells:{},managers:{bob:{days:{30:'Х'}}}};
  });
  await p.click('#manager-period');
  const cells=p.locator('#sched-tbl [data-empid=bob]');
  await cells.last().waitFor();
  assert.equal(await cells.count(),31);
  assert.equal(await p.locator('#sched-tbl [data-empid=alice]').count(),0);
  await cells.last().click();
  assert.deepEqual(await p.locator('#cell-popup .pop-shift').allTextContents(),['У','В','Х','Выходной']);
  await p.locator('#cell-popup button').filter({hasText:'Х'}).first().click();
  const data=await p.evaluate(()=>window.testData.schedules);
  assert.deepEqual(data['managers_2030-08'].managers.bob.days,{1:'У',30:'Х',31:'Х'});
  assert.equal(data['2030_август_1-15'].cells.alice.days[1],'У');
  await p.locator('#manager-month').evaluate(el=>{el.value='2028-02';el.dispatchEvent(new Event('change'));});
  await cells.last().waitFor();
  assert.equal(await cells.count(),29);
  await p.click('#staff-period');
  await p.waitForSelector('#sched-tbl [data-empid=alice]');
});

test('Менеджер в Telegram: месячные пожелания и общий комментарий без выбора смен',async t=>{
  const {fixture,now,period}=await import('./workspace-fixture.mjs');
  const {act,docs}=fixture();
  docs['config/main'].nextPeriod={manager:{year:2027,month:'январь',published:true}};
  docs['schedules/managers_2027-01']={cells:{},managers:{m:{days:{31:'Х'}}}};
  docs['schedules/'+period].managers.n.days[24]='Х';
  docs['schedules/'+period].cells.d={days:{23:'Д12',24:'В'},zones:{24:'мангал'}};
  const p=await open(t,false,{pending:true,tab:'wishes'});
  await p.clock.setFixedTime(new Date(now));
  const headers={'Access-Control-Allow-Origin':'https://app.test'};
  const profiles=[require('node:crypto').createHash('sha256').update('manager:m').digest('hex')];
  await p.route('**/telegram/bind',async route=>route.fulfill({headers,json:{...await act('m'),profiles,session:'mock'}}));
  await p.route('**/pilot/action',async route=>route.fulfill({headers,json:await act('m',route.request().postDataJSON().command)}));
  await p.getByLabel('PIN',{exact:true}).fill('81746293');
  await p.click('#access-actions button');
  const days=p.locator('#wishes-off-grid button');
  await days.last().waitFor();
  assert.equal(await days.count(),31);
  for(const width of [390,320]){
    await p.setViewportSize({width,height:740});
    assert.ok(await p.locator('#tab-wishes').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  for(const cls of ['wdc-soft','wdc-hard',null,'wdc-soft','wdc-hard']){
    await days.last().click();
    const classes=await days.last().getAttribute('class');
    assert.ok(cls?classes.includes(cls):!classes.includes('wdc-'));
  }
  assert.equal(await p.isVisible('#employee-wish-options'),false);
  await p.fill('#wish-comment','Общий');
  await p.click('#wishes-submit-btn');
  await p.click('#wishes-confirm [value=send]');
  await p.waitForSelector('#wishes-edit');
  const wish=docs['wishes/managers_2027-01_m'];
  assert.deepEqual(wish.strictDays,[31]);
  assert.deepEqual(wish.dayShifts,{});
  assert.deepEqual(wish.dayComments,{});
  assert.equal(wish.comment,'Общий');
  await p.click('#mgr-tab-bar button:nth-child(2)');
  assert.deepEqual(await p.locator('#mgr-strip .mgr-work b').allTextContents(),['23']);
  assert.equal(await p.innerText('#mgr-next-strip .mgr-work strong'),'Весь день');
  await p.click('#msst-next');
  const grid = p.locator('#mgr-compose-content2 .wish-day-grid');
  assert.equal(await grid.locator('.wish-weekday').count(),7);
  assert.equal(await grid.locator('button').first().evaluate(el=>Array.from(el.parentNode.children).indexOf(el)),9);
  assert.deepEqual(await grid.locator('.my-work').allTextContents(),['23']);
  await grid.locator('.my-work').click();
  assert.ok(await p.locator('#mgr-compose-content2').getByText('В',{exact:true}).count() >= 2);
  const rows = p.locator('#mgr-compose-content2 .composition-person');
  assert.equal(await rows.getByText('посуда',{exact:true}).count(),1);
  const x = (await rows.getByText('бар',{exact:true}).boundingBox()).x;
  await grid.getByText('24',{exact:true}).click();
  assert.equal(await rows.getByText('посуда',{exact:true}).count(),0);
  assert.equal((await rows.getByText('мангал',{exact:true}).boundingBox()).x,x);
  await grid.locator('button').first().click();
  assert.equal(await grid.locator('[aria-pressed=true]').innerText(),'16');
  await p.click('#msst-all');
  assert.ok((await p.locator('#mgr-sub-all .manager-label').allTextContents()).includes('В'));
  assert.ok((await p.locator('#mgr-sub-all .manager-label').allTextContents()).includes('Весь день'));
  const nav = p.locator('#mgr-full-table-label-a button');
  const hall = p.locator('#mgr-full-table-a');
  for (const [zone,color] of [['посуда','rgb(255, 255, 255)'],['мангал','rgb(245, 64, 41)']]) {
    const badge = hall.getByText(zone,{exact:true});
    assert.equal(await badge.evaluate(el=>getComputedStyle(el).color),color);
  }
  assert.equal(await hall.locator('.ft-row-me').count(),1);
  assert.match(await hall.locator('.ft-head-day').first().innerText(),/21/);
  await nav.first().click();
  assert.ok(await nav.first().isDisabled());
  assert.equal(await hall.locator('thead .outside').count(),2);
  await nav.last().click();
  await nav.last().click();
  assert.ok(await nav.last().isDisabled());
  assert.equal(await hall.locator('thead .outside').count(),3);
  for (const width of [320,390]) {
    await p.setViewportSize({width,height:740});
    assert.ok(await hall.evaluate(el=>el.scrollWidth <= el.clientWidth+1));
  }
});

test('Пожелания: даты обеих половин января выровнены по неделям',async t=>{
  const p=await open(t);
  await login(p);
  const grid=p.locator('#wishes-off-grid');
  for(const [start,end,offset,tail] of [[1,15,4,2],[16,31,5,0]]){
    await p.evaluate(([periodStart,periodEnd])=>{
      Object.assign(window.testData.config.main,{year:2027,month:'январь',periodStart,periodEnd});
    },[start,end]);
    await p.click('[data-aji-tab=wishes]');
    await grid.locator('button').first().waitFor();
    assert.deepEqual(await grid.locator('.wish-weekday').allTextContents(),['Пн','Вт','Ср','Чт','Пт','Сб','Вс']);
    assert.equal(await grid.locator('button').count(),end-start+1);
    assert.equal(await grid.locator('.wish-day-empty[aria-hidden=true]').count(),offset+tail);
    for(const width of [390,320]){
      await p.setViewportSize({width,height:740});
      const aligned=await grid.evaluate((el,offset)=>{
        const headers=el.querySelectorAll('.wish-weekday');
        return [...el.querySelectorAll('button')].every((cell,i)=>{
          const box=cell.getBoundingClientRect();
          return cell.offsetLeft===headers[(i+offset)%7].offsetLeft && Math.abs(box.width-box.height)<1;
        });
      },offset);
      assert.ok(aligned);
    }
    await p.click('[data-aji-tab=home]');
  }
});

test('Аджи менеджера показывает кабинет, помнит просмотр и не меняет данные',async t=>{
  const p=await open(t,false,{roles:['manager:bob']});
  await p.waitForSelector('#aji-tour[open]');
  const before=await p.evaluate(()=>window.testData);
  const tabs=['home','home','home','sched','sched','sched','tasks','tasks','wishes','events','events','home'];
  for(let i=0;i<tabs.length;i++){
    assert.equal(await p.innerText('#aji-progress'),(i+1)+' / '+tabs.length);
    assert.equal(await p.locator('#mgr-tab-bar .active').getAttribute('data-mgr-tab'),tabs[i]);
    if(i===8)await p.waitForSelector('#wishes-off-grid button');
    for(const width of [390,320]){
      await p.setViewportSize({width,height:700});
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const bubble=await p.locator('#aji-bubble').boundingBox();
      const ring=await p.locator('#aji-spot').boundingBox();
      assert.ok(bubble.y>=0&&bubble.y+bubble.height<=701&&bubble.x+bubble.width<=width+1,'карточка '+i);
      assert.ok(ring.y>=0&&ring.y+ring.height<=701&&ring.width>8,'подсветка '+i);
    }
    if(i===10){
      assert.ok(await p.isVisible('#mgr-event-form'));
      await p.click('#aji-back');
      await p.click('#aji-next');
    }
    await p.click('#aji-next');
  }
  assert.equal(await p.isVisible('#aji-tour'),false);
  assert.deepEqual(await p.evaluate(()=>window.testData),before);
  await p.reload();
  await p.waitForSelector('#mgr-greeting-name');
  assert.equal(await p.isVisible('#aji-tour'),false);
  await p.click('#aji-start');
  await p.click('#aji-close');
  assert.equal(await p.isVisible('#aji-tour'),false);
});

test('Админка: день рождения менеджера можно добавить, изменить и убрать', async t=>{
  const p=await open(t,true);
  await p.waitForSelector('#screen-manager');
  await p.click('[data-tab="admin"]');
  const birthdays={};
  await p.route('**/calendar',route=>{
    const {action,id,date,name}=route.request().postDataJSON();
    if(action==='birthday'){
      if(date)birthdays[id]={name,date};
      else delete birthdays[id];
    }
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'https://app.test'},json:{birthdays,events:{}}});
  });
  const button=p.locator('#mgr-list-admin [title="День рождения"]');
  for(const date of ['29.02','01.01','']){
    p.once('dialog',d=>d.accept(date));
    await button.click();
    await p.locator('#mgr-list-admin [title="День рождения"]').filter({hasText:date||/^🎂\s*$/}).waitFor();
    assert.equal(birthdays.bob?.date||'',date);
  }
  assert.equal(await p.evaluate(()=>window.testData.managers.bob.birthday),undefined);
  await p.fill('#nm-name','Новый менеджер');
  await p.fill('#nm-email','new@example.test');
  await p.fill('#nm-pwd','mock');
  await p.fill('#nm-birthday','31.04');
  await p.click('[onclick="addManager()"]');
  assert.equal(await p.evaluate(()=>!!window.testData.managers.example),false);
  await p.fill('#nm-birthday','27.04');
  await p.click('[onclick="addManager()"]');
  await p.locator('#mgr-list-admin [title="День рождения"]').filter({hasText:'27.04'}).waitFor();
  assert.equal(birthdays.example.date,'27.04');
  assert.equal(await p.evaluate(()=>window.testData.managers.example.birthday),undefined);
});

test('Записались в админке и у менеджера: имена, таблица, ошибки и прошедшие события',async t=>{
  for(const admin of [true,false]){
    const p=await open(t,admin,admin?{}:{pending:true,tab:'events'});
    const headers={'Access-Control-Allow-Origin':'https://app.test'};
    const row={title:'Курс',sortKey:'2099-12-01',id:'course',confirmed:['Анна'],pending:[],unconfirmed:[]};
    const events=[row,{...row,id:'table',title:'Тренинг',sheet:true,confirmed:[],pending:['Борис'],unconfirmed:['Алиса']},
      {...row,id:'past',title:'Прошлое',sortKey:'2020-12-01'}];
    let failed=false;
    await p.route(admin?'**/calendar':'**/pilot/action',route=>{
      const body=route.request().postDataJSON();
      const {action,id}=admin?body:body.command;
      if(action!=='participants')return route.fulfill({headers,json:{events:{},birthdays:{}}});
      if(id&&!failed){failed=true;return route.fulfill({headers,json:{error:'sheet'}});}
      return route.fulfill({headers,json:{participants:id?['Саша']:events}});
    });
    if(admin){
      await p.waitForSelector('#screen-manager');
      await p.click('[data-tab="events"]');
    }else{
      const {fixture}=await import('./workspace-fixture.mjs');
      const {pilot}=await fixture().act('m');
      const profiles=[require('node:crypto').createHash('sha256').update('manager:m').digest('hex')];
      await p.route('**/telegram/bind',route=>route.fulfill({headers,json:{pilot,profiles,session:'mock'}}));
      await p.getByLabel('PIN',{exact:true}).fill('81746293');
      await p.click('#access-actions button');
    }
    await p.getByRole('button',{name:'Записались',exact:true}).click();
    const panel=p.locator('.event-participants');
    await panel.getByText('Анна',{exact:true}).first().waitFor();
    assert.equal(await panel.getByText('Прошлое').isVisible(),false);
    await panel.getByText('Показать записи из таблицы').click();
    await panel.getByText(/Не удалось прочитать/).waitFor();
    await panel.getByText('Повторить').click();
    await panel.getByText('Саша',{exact:true}).waitFor();
    for(const width of admin?[1440,390]:[390,320]){
      await p.setViewportSize({width,height:760});
      assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    }
    await panel.locator('summary').click();
    await panel.getByText('Прошлое').waitFor();
    await p.click(admin?'[data-tab="schedule"]':'#mgr-tab-bar button:first-child');
    assert.equal(await panel.textContent(),'');
  }
});

test('Админка: доступ Telegram, поиск, выдача и очистка PIN, блокировка на телефоне',async t=>{
  const p=await open(t,true);
  await p.waitForSelector('#screen-manager');
  const alice={id:'alice',role:'employee',issued:true,linked:true,notifications:true,revision:''};
  const bob={id:'bob',role:'manager',issued:true,linked:false,notifications:false,revision:''};
  const commands=[];
  await p.route('**/calendar',route=>{
    const cmd=route.request().postDataJSON();
    const headers={'Access-Control-Allow-Origin':'https://app.test'};
    if(cmd.action!=='teamAccess')return route.fulfill({headers,json:{events:{},birthdays:{}}});
    commands.push(cmd.operation);
    const json={accounts:[alice,bob]};
    if(cmd.operation!=='list'){
      assert.equal(cmd.id,'alice');
      assert.equal(cmd.role,'employee');
      Object.assign(alice,{linked:false,issued:cmd.operation==='issue',notifications:false,blocked:cmd.operation==='block',revision:'new'});
      if(cmd.operation==='issue')json.pin='0'.repeat(8);
    }
    return route.fulfill({headers,json});
  });
  p.on('dialog',d=>d.accept());
  await p.click('[data-tab="admin"]');
  await p.click('#team-open');
  const rows=p.locator('#team-content .team-row');
  await rows.first().waitFor();
  assert.equal(await rows.count(),2);
  for(const width of [390,320,1100]){
    await p.setViewportSize({width,height:740});
    assert.ok(await p.locator('#team-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  await p.setViewportSize({width:320,height:740});
  await p.selectOption('#team-filter','silent');
  assert.match(await rows.innerText(),/Борис/);
  await p.selectOption('#team-filter','all');
  await p.fill('#team-search','алис');
  await rows.click();
  await p.getByText('Отвязать Telegram',{exact:true}).click();
  await p.getByText('Выдать PIN',{exact:true}).click();
  await p.waitForSelector('.team-pin');
  await p.click('#team-close');
  await p.waitForSelector('.team-pin',{state:'detached'});
  await p.click('[data-access-id=alice]');
  await p.getByText('Заблокировать',{exact:true}).click();
  await p.getByText('Разблокировать и выдать PIN',{exact:true}).waitFor();
  assert.deepEqual(commands,['list','unlink','issue','list','block']);
});

test('Админка: обновлённая страница открывает доступ при старом main.js в кеше',async t=>{
  const p=await open(t,true,{cachedAdmin:true});
  await p.waitForSelector('#screen-manager');
  await p.click('[data-tab="admin"]');
  await p.click('#team-open');
  assert.equal(await p.isVisible('#team-dialog'),true);
  assert.equal(await p.locator('.access-launch').evaluate(el=>getComputedStyle(el).display),'flex');
  const assets=await p.evaluate(()=>performance.getEntriesByType('resource').map(e=>new URL(e.name)).filter(u=>u.pathname.includes('/src/admin/')).map(u=>[u.pathname.split('/').pop(),u.search]));
  for(const name of ['main.js','calendar.js','employees.js','managers.js','settings-view.js','team-access.js','settings.css']){
    assert.ok(assets.some(([file,version])=>file===name&&version),name);
  }
});

test('Админка: две публикации под графиком, разные периоды, скрытие и отмена',async t=>{
  const p=await open(t,true);
  await p.waitForSelector('#screen-manager');
  await p.clock.setFixedTime(new Date('2030-07-14T12:00:00Z'));
  const staff=p.locator('#tab-schedule #publish-staff'), managers=p.locator('#tab-schedule #publish-managers');
  const current=()=>p.evaluate(()=>window.testData.config.main.nextPeriod);
  assert.equal(await p.locator('#next-period-card').count(),0);
  let accept=false;
  p.on('dialog',d=>accept?d.accept():d.dismiss());
  await staff.click();
  assert.equal(await current(),undefined);
  accept=true;
  await staff.click();
  assert.ok((await current()).published);
  await p.click('#manager-period');
  await p.locator('#manager-month').evaluate(el=>{el.value='2030-09';el.dispatchEvent(new Event('change'));});
  await managers.click();
  assert.ok(!(await current()).manager);
  await p.evaluate(()=>{window.testData.schedules['managers_2030-09']={cells:{},managers:{bob:{days:{2:'Х'}}}};});
  await managers.click();
  const published=await current();
  assert.equal(published.manager.month,'сентябрь');
  assert.equal(published.manager.periodEnd,30);
  assert.equal(published.periodEnd,15);
  assert.ok(published.manager.published&&published.published);
  await managers.click();
  assert.equal((await current()).manager.published,false);
  assert.ok((await current()).published);
  await staff.click();
  assert.equal((await current()).published,false);
  for(const width of [320,390,1100]){
    await p.setViewportSize({width,height:740});
    for(const b of [staff,managers]){
      const box=await b.boundingBox();
      assert.ok(box.width>0&&box.x>=0&&box.x+box.width<=width+1&&box.y+box.height<=741);
    }
  }
});
