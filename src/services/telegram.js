// Telegram delivery is disabled until each action is authorized by the server.
export const MANAGER_CHAT_ID = null;

export async function checkLaunch(raw) {
  const response = await fetch('https://hiv-miniapp-api.onrender.com/telegram/access', {
    method: 'POST', body: raw, redirect: 'error', credentials: 'omit',
    referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(90000)
  });
  if (response.status === 401) return { expired: true };
  if (!response.ok) throw Error('Verification unavailable');
  const data = await response.json();
  if (/^[A-F0-9]{24}$/.test(data?.code)) return { code: data.code };
  if (!Array.isArray(data?.profiles) || !data.profiles.length ||
      data.profiles.some(key => !/^[a-f0-9]{64}$/.test(key))) throw Error('Invalid response');
  return { profiles: new Set(data.profiles) };
}
