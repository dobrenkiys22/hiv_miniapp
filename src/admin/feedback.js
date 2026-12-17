import { tgSendMessage } from '../services/messages.js';
import { escHtml } from '../utils/html.js';
import { state } from './shared.js';
export { sendAnonReply, loadFeedbackTab };

// ═══════════════════════════════════════════
// 📩 АНОНИМНАЯ ОБРАТНАЯ СВЯЗЬ
// ═══════════════════════════════════════════

let anonfbUnsub = null;

function loadFeedbackTab() {
  const list = document.getElementById('anonfb-list');
  if (!list) return;

  if (anonfbUnsub) anonfbUnsub(); // отписываемся от прошлого listener

  anonfbUnsub = state.db.collection('anonymousFeedback')
    .orderBy('submittedAt', 'desc')
    .onSnapshot(snap => {
      if (snap.empty) {
        list.innerHTML = '<div class="anonfb-empty">Сообщений пока нет</div>';
        return;
      }
      list.innerHTML = snap.docs.map(doc => {
        const d = doc.data();
        const date = d.submittedAt ? new Date(d.submittedAt).toLocaleString('ru-RU', {day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}) : '';
        const prevReply = d.replied && d.replyText
          ? `<div class="anonfb-prev-reply">💬 Ваш ответ: ${escHtml(d.replyText)}</div>`
          : '';
        const replyBlock = d.replied
          ? `<div class="anonfb-replied-badge">✓ Ответ отправлен</div>${prevReply}`
          : `${prevReply}
             ${!d.telegramId ? `<div style="font-size:0.72rem;color:#b05a00;background:rgba(180,100,0,0.08);border-radius:6px;padding:0.35rem 0.6rem;margin-bottom:0.5rem;">⚠️ Сотрудник открыл приложение не через Telegram — ответ не доставить</div>` : ''}
             <textarea class="anonfb-reply-area" id="anonfb-ta-${doc.id}" placeholder="Написать ответ…" rows="3" ${!d.telegramId?'disabled style="opacity:0.4"':''}></textarea>
             <button class="anonfb-reply-btn" onclick="sendAnonReply('${doc.id}', ${d.telegramId || 'null'}, this)" ${!d.telegramId?'disabled':''}>Отправить ответ</button>`;

        return `<div class="anonfb-item${d.replied?' replied':''}" id="anonfb-item-${doc.id}">
          <div class="anonfb-meta">${date}</div>
          <div class="anonfb-text">${escHtml(d.text)}</div>
          ${replyBlock}
        </div>`;
      }).join('');
    }, err => {
      list.innerHTML = '<div class="anonfb-empty">Ошибка загрузки</div>';
      console.error(err);
    });
}

async function sendAnonReply(docId, telegramId, btn) {
  const ta = document.getElementById(`anonfb-ta-${docId}`);
  const text = (ta?.value || '').trim();
  if (!text) { ta?.focus(); return; }

  btn.disabled = true;
  btn.textContent = 'Отправка…';

  try {
    // Отправляем сотруднику через бота
    if (telegramId) {
      const delivered = await tgSendMessage(telegramId,
        `📩 <b>Менеджер ответил на твоё анонимное сообщение:</b>\n\n${text}`
      );
      if (!delivered) {
        btn.textContent = 'Доставка временно отключена';
        return;
      }
    } else {
      btn.textContent = 'Нет получателя';
      return;
    }

    // Помечаем как отвеченное в Firestore
    await state.db.collection('anonymousFeedback').doc(docId).update({
      replied: true,
      replyText: text,
      repliedAt: new Date().toISOString()
    });

    // UI обновится через onSnapshot автоматически
  } catch(e) {
    btn.disabled = false;
    btn.textContent = '⚠️ Ошибка — попробуй снова';
    setTimeout(() => { btn.textContent = 'Отправить ответ'; }, 2500);
  }
}
