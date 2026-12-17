const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const fs = require('node:fs');

let browser;
before(async () => { browser = await chromium.launch({ channel: 'chrome' }); });
after(async () => { await browser?.close(); });

// Runs inside each fresh browser context. Never load the real Firebase SDK.
function fakeFirebase() {
  const data = window.testData = {
    config: { main: { periodStart: 1, periodEnd: 15, month: 'август', year: 2030, managerPin: '3210' } },
    employees: { alice: { name: 'Алиса Тест', pin: '1234', dept: 'Зал', sub: 'Офики', order: 1, vacationDays: [3] } },
    managers: { bob: { name: 'Борис', password: '5678' } },
    schedules: { '2030_август_1-15': { cells: { alice: { days: { 1: 'У' } } }, managers: {} } },
    wishes: {}, events: {}, swapRequests: {}, anonymousFeedback: {}
  };
  function ref(name, id) {
    const rows = data[name];
    if (!rows) throw Error(name);
    function snapshot() {
      if (id) return { id, exists: !!rows[id], data: () => structuredClone(rows[id]) };
      const docs = Object.keys(rows).map(key => ref(name, key).snapshot());
      return { docs, size: docs.length, empty: !docs.length, forEach: fn => docs.forEach(fn) };
    }
    return {
      snapshot, doc: key => ref(name, key), async get() { return snapshot(); },
      where() { return this; }, orderBy() { return this; }, limit() { return this; },
      onSnapshot(fn) { queueMicrotask(() => fn(snapshot())); return () => {}; },
      async set(value) {
        if (name !== 'wishes') throw Error('Unexpected write: ' + name);
        rows[id] = structuredClone(value);
      }
    };
  }
  window.twemoji = { parse() {} };
  window.firebase = { apps: [], initializeApp() {}, firestore: () => ({ collection: ref }) };
}

async function open(t, admin = false) {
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
  const url = base + file;
  await page.addInitScript(fakeFirebase);
  await page.route('**/*', route => {
    const req = route.request();
    const parsed = new URL(req.url());
    if (parsed.href.startsWith(base + 'src/')) {
      const path = parsed.href.slice(base.length).split('?')[0];
      if (!fs.existsSync(path)) {
        errors.push('Missing: ' + path);
        return route.abort();
      }
      return route.fulfill({ path, contentType: path.endsWith('.css') ? 'text/css' : 'application/javascript' });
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

async function login(page, pin = '1234') {
  await page.fill('#login-pwd', pin);
  await page.click('.login-btn');
}

test('Неверный PIN не открывает кабинет', async t => {
  const p = await open(t);
  await login(p, 'wrong');
  await p.getByText(/Неверный пин/).waitFor();
  assert.equal(await p.isVisible('#app-screen'), false);
  assert.equal(await p.isVisible('#manager-app-screen'), false);
});

test('Сотрудник: вход, восстановление сессии и выход', async t => {
  const p = await open(t);
  await login(p);
  await p.locator('#greeting-name').filter({ hasText: 'Алиса' }).waitFor();
  await p.reload();
  await p.click('[onclick="doLogout()"]');
  await p.reload();
  await p.waitForSelector('#login-pwd');
});

test('Сотрудник: график, события и магазин', async t => {
  const p = await open(t);
  await login(p);
  for (const tab of ['sched', 'events', 'game']) {
    await p.click(`button.tb-item[onclick^="switchTab('${tab}'"]`);
    await p.waitForSelector('#tab-' + tab);
  }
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
  await p.click('#wishes-submit-btn');
  await p.locator('#wishes-status-badge').filter({ hasText: 'Подано' }).waitFor();
  const saved = await p.evaluate(() => window.testData.wishes['2030_август_1-15_alice']);
  assert.deepEqual(saved.offDays, [1]);
  assert.equal(saved.comment, 'Тест');
});

test('Менеджер: кабинет и рабочие вкладки', async t => {
  const p = await open(t);
  await login(p, '5678');
  await p.locator('#mgr-greeting-name').filter({ hasText: 'Борис' }).waitFor();
  for (const tab of ['sched', 'tasks', 'compose', 'events']) {
    await p.click(`#mgr-tab-bar button[onclick^="switchMgrTab('${tab}'"]`);
    await p.waitForSelector('#tab-mgr-' + tab);
  }
});

test('Администратор: экранная клавиатура и управление графиком', async t => {
  const p = await open(t, true);
  for (const key of '3210✓') await p.getByRole('button', { name: key, exact: true }).click();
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
  await p.click(`button[onclick^="switchTab('game'"]`);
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

test('Администратор: дополнительные вкладки и открытие редактора смены', async t => {
  const p = await open(t, true);
  await p.waitForSelector('#screen-login');
  await p.keyboard.type('3210');
  await p.click('.np-btn.ok');
  for (const tab of ['exceptions', 'history', 'events', 'feedback', 'admin', 'schedule']) {
    await p.click('[data-tab="' + tab + '"]');
    await p.waitForSelector('#tab-' + tab);
  }
  await p.click('#tab-schedule [data-empid="alice"][data-day="1"]');
  await p.waitForSelector('#cell-popup');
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
