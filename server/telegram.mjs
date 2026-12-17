import { createHmac, timingSafeEqual } from 'node:crypto';

export async function checkBot(token, request = fetch) {
  if (!token || !/^\d+:[\w-]{30,}$/.test(token)) return false;
  try {
    const res = await request('https://api.telegram.org/bot' + token + '/getMe', {
      redirect: 'error', signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return false;
    const { ok, result } = await res.json();
    return ok && result?.is_bot === true && result.username?.toLowerCase() === 'hiv_miniapp_bot';
  } catch {
    // Network errors may include the credential-bearing URL.
    return false;
  }
}

// A Telegram identity alone never grants employee or manager privileges.
export function telegramIdentity(raw, token, now = Math.floor(Date.now()/1000)) {
  if (!token || typeof raw !== 'string' || raw.length > 16384) return null;
  const fields = new URLSearchParams(raw);
  const keys = [...fields.keys()];
  if (new Set(keys).size !== keys.length ||
      [...fields].some(([key, value]) => !/^\w+$/.test(key) || /[\r\n]/.test(value))) return null;
  const hash = fields.get('hash');
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) return null;
  fields.delete('hash');
  fields.sort();
  const data = [...fields].map(([key, value]) => key + '=' + value).join('\n');
  const secret = createHmac('sha256','WebAppData').update(token).digest();
  const expected = createHmac('sha256',secret).update(data).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash,'hex'))) return null;
  const issued = Number(fields.get('auth_date'));
  if (!Number.isSafeInteger(issued) || issued < now-300 || issued > now+30) return null;
  try {
    const id = JSON.parse(fields.get('user'))?.id;
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch { return null; }
}
