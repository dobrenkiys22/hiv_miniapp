import { db } from '../../services/firebase.js';
import { MANAGER_CHAT_ID } from '../../services/telegram.js';
import { tgSendMessage } from '../../services/messages.js';
export { toggleAnonCard, submitAnonFeedback };

function toggleAnonCard() {
  const card = document.getElementById('anon-card');
  card.classList.toggle('open');
}

async function submitAnonFeedback() {
  const text = (document.getElementById('anon-text').value || '').trim();
  if (!text) return;

  const btn = document.getElementById('anon-send-btn');
  btn.disabled = true;
  btn.textContent = 'Отправка…';

  try {
    const tgUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
    const telegramId = tgUser?.id || null;

    // Сохраняем в Firestore (telegramId хранится, но менеджер не видит кто)
    await db.collection('anonymousFeedback').add({
      text,
      telegramId,
      submittedAt: new Date().toISOString(),
      replied: false,
      replyText: null
    });

    // Уведомляем менеджера через бота
    await tgSendMessage(MANAGER_CHAT_ID,
      `📩 <b>Новое анонимное сообщение</b>\n\n${text}\n\n<i>Ответить можно в admin.html → вкладка «Анонимки»</i>`
    );

    // UI — успех
    document.getElementById('anon-success').style.display = 'block';
    document.getElementById('anon-text').value = '';
    btn.style.display = 'none';
    setTimeout(() => {
      document.getElementById('anon-success').style.display = 'none';
      btn.style.display = '';
      btn.disabled = false;
      btn.textContent = 'Отправить анонимно';
      document.getElementById('anon-card').classList.remove('open');
    }, 3000);

  } catch(e) {
    btn.disabled = false;
    btn.textContent = '⚠️ Ошибка — попробуй снова';
    setTimeout(() => { btn.textContent = 'Отправить анонимно'; }, 2500);
  }
}
