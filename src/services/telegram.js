import { db } from './firebase.js';
import { state } from '../core/state.js';
export { MANAGER_CHAT_ID, saveMgrTelegramId, saveTelegramId };

const MANAGER_CHAT_ID = 846527821;

async function saveMgrTelegramId(managerId) {
  try {
    const tgUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
    if (tgUser?.id && db) {
      await db.collection('managers').doc(managerId).update({ telegramId: tgUser.id });
      // Обновляем локальный кеш
      const m = state.MANAGERS.find(m => m.id === managerId);
      if (m) m.telegramId = tgUser.id;
      if (state.currentManager?.id === managerId) state.currentManager.telegramId = tgUser.id;
    }
  } catch(e) { /* silent */ }
}

// Сохраняем Telegram ID сотрудника при логине
async function saveTelegramId(employeeId) {
  try {
    const tgUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
    if (tgUser?.id) {
      await db.collection('employees').doc(employeeId).update({ telegramId: tgUser.id });
    }
  } catch(e) { /* silent */ }
}
