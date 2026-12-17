import { checkLaunch } from '../services/telegram.js';
import { EMPLOYEES, loadEmployeesFromFirebase, loadManagers } from '../services/employees.js';
import { state } from './state.js';
import { loginManager } from '../manager/session.js';
import { loginEmployee } from './auth.js';
import { forgetLegacyLogin, selectedProfile } from './session.js';

async function profileKey(role, id) {
  const bytes = new TextEncoder().encode(role + ':' + id);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export async function restoreSession(onAuthorized) {
  forgetLegacyLogin();
  const status = document.getElementById('access-status');
  const actions = document.getElementById('access-actions');
  const raw = window.Telegram?.WebApp?.initData;
  if (!raw) {
    status.textContent = 'Для входа открой приложение в Telegram.';
    actions.innerHTML = '<a class="login-btn" href="https://t.me/HiV_MiniApp_bot">Открыть бота</a>';
    return;
  }
  const retry = () => {
    const button = document.createElement('button');
    button.className = 'login-btn';
    button.textContent = 'Проверить ещё раз';
    button.onclick = () => location.reload();
    actions.replaceChildren(button);
  };
  const delay = setTimeout(() => {
    status.textContent = 'Сервер просыпается. Первый вход может занять около минуты.';
  }, 4500);
  try {
    const result = await checkLaunch(raw);
    clearTimeout(delay);
    if (result.expired) {
      status.textContent = 'Telegram не подтвердил вход. Закрой приложение и открой его заново через бота.';
      return;
    }
    if (result.code) {
      status.textContent = 'Telegram подтверждён. Для привязки передай этот код владельцу приложения.';
      document.getElementById('pair-code').textContent = result.code.match(/.{4}/g).join(' ');
      retry();
      return;
    }
    status.textContent = 'Загружаем доступные профили…';
    const [available] = await Promise.all([loadEmployeesFromFirebase(), loadManagers()]);
    if (!available) throw Error('Database unavailable');
    const choices = [];
    for (const [role, rows, label, enter] of [
      ['employee', EMPLOYEES, 'Сотрудник', loginEmployee],
      ['manager', state.MANAGERS, 'Менеджер', loginManager]
    ]) {
      for (const row of rows) {
        const key = await profileKey(role, row.id);
        if (!result.profiles.has(key)) continue;
        const button = document.createElement('button');
        button.className = 'login-btn';
        button.dataset.key = key;
        button.textContent = label + ' · ' + (row.fullName || row.name);
        button.onclick = () => {
          selectedProfile(key);
          actions.replaceChildren();
          onAuthorized();
          enter(row);
        };
        choices.push(button);
      }
    }
    if (!choices.length) {
      status.textContent = 'Нет доступных карточек. Обратись к руководителю.';
      return;
    }
    status.textContent = 'Выбери профиль';
    actions.replaceChildren(...choices);
    if (choices.length === 1) return choices[0].click();
    document.body.dataset.multipleProfiles = 'true';
    for (const button of document.querySelectorAll('[onclick="doLogout()"],[onclick="doManagerLogout()"]')) {
      button.textContent = 'Сменить профиль';
    }
    const last = selectedProfile();
    choices.find(button => button.dataset.key === last)?.click();
  } catch {
    status.textContent = 'Не удалось подтвердить вход или загрузить данные. Проверь соединение и повтори попытку.';
    retry();
  } finally { clearTimeout(delay); }
}
