const TG_BOT_TOKEN = '8970707575:AAGGAaLyMJVrUbGA7wOcbSwn4wPL_WVmgG8';


export async function tgSendMessage(chatId, text, extra) {
  try {
    await fetch(`https://api.telegram.org/bot${TG_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', ...extra })
    });
  } catch(e) { /* silent */ }
}

// Сохраняем Telegram ID менеджера при входе
