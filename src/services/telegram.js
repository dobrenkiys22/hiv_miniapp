// Telegram delivery is disabled until each action is authorized by the server.
export const MANAGER_CHAT_ID = null;

export async function checkLaunch(raw, pin) {
  const response = await fetch('https://hiv-miniapp-api.onrender.com/telegram/' + (pin ? 'bind' : 'access'), {
    method: 'POST', body: pin ? JSON.stringify({initData:raw,pin}) : raw, redirect: 'error', credentials: 'omit',
    referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(90000)
  });
  if (response.status === 401) return { expired: true };
  if (!response.ok) throw Error('Verification unavailable');
  const data = await response.json();
  if (data?.pending || data?.error) return data;
  if (!Array.isArray(data?.profiles) || !data.profiles.length ||
      data.profiles.some(key => !/^[a-f0-9]{64}$/.test(key))) throw Error('Invalid response');
  return { pilot:data.pilot, session:data.session, profiles: new Set(data.profiles) };
}
