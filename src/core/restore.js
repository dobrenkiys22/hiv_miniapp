import { startPilot } from '../services/pilot.js';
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
    let result = await checkLaunch(raw);
    clearTimeout(delay);
    if (result.pending) {
      status.textContent = 'Введи PIN из 8 цифр. Карточка привяжется к этому Telegram.';
      actions.innerHTML = '<form novalidate autocomplete="off"><input class="login-input" type="password" inputmode="numeric" pattern="[0-9]{8}" required aria-label="PIN" placeholder="8 цифр"><button class="login-btn">Войти</button></form>';
      const form = actions.firstElementChild;
      result = await new Promise((resolve,reject) => {
        form.onsubmit = async event => {
          event.preventDefault();
          const field = form.querySelector('input');
          const button = form.querySelector('button');
          if (button.disabled) return;
          const pin = field.value.replace(/\s/g,'');
          if (!/^[0-9]{8}$/.test(pin)) {
            status.textContent = 'Нужны ровно 8 цифр из нового PIN. Старый код больше не действует.';
            field.focus();
            return;
          }
          field.blur();
          field.disabled = button.disabled = true;
          button.textContent = 'Проверяем…';
          const slow = setTimeout(() => {
            status.textContent = 'Первый вход может занять около минуты. Повторно вводить PIN не нужно.';
            button.textContent = 'Ждём ответ сервера…';
          }, 5000);
          status.textContent = 'Проверяем PIN…';
          try {
            const request = checkLaunch(raw,pin);
            field.value = '';
            let answer;
            try { answer = await request; }
            catch (error) {
              clearTimeout(slow);
              status.textContent = 'Связь прервалась. Проверяем, сохранилась ли привязка…';
              answer = await checkLaunch(raw);
              if (answer.pending) throw error;
            }
            if (answer.error === 'denied') {
              status.textContent = 'Неверный PIN или карточка уже привязана.';
              field.disabled = button.disabled = false;
              button.textContent = 'Войти';
              field.focus();
            } else resolve(answer);
          } catch (e) { reject(e); }
          finally { clearTimeout(slow); }
        };
      });
      actions.replaceChildren();
    }
    if (result.expired || result.error) {
      status.textContent = result.expired ? 'Telegram не подтвердил вход. Закрой приложение и открой его заново через бота.'
        : result.error === 'limited' ? 'Слишком много попыток. Повтори вход через 15 минут.' : 'Доступ закрыт. Обратись к руководителю.';
      return;
    }
    if (result.pilot) startPilot(result);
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
