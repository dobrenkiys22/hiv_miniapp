import { state } from './shared.js';
import { toast } from './ui.js';
export { subscribeEmployeePush, sendShiftReminders };

/* ──────────────────────────────────────
   ONESIGNAL — PUSH NOTIFICATIONS
   ────────────────────────────────────── */
// ⚠️  Замените эти значения после регистрации в OneSignal:
const ONESIGNAL_APP_ID    = 'c831af81-4c2f-44b7-9063-4a8b22401828';

const ONESIGNAL_REST_KEY  = '';

window.OneSignalDeferred = window.OneSignalDeferred || [];

function initOneSignal() {
  if (!ONESIGNAL_APP_ID || ONESIGNAL_APP_ID === 'YOUR_ONESIGNAL_APP_ID') return;
  OneSignalDeferred.push(async function(OneSignal) {
    await OneSignal.init({
      appId: ONESIGNAL_APP_ID,
      serviceWorkerPath: '/OneSignalSDKWorker.js',
      notifyButton: { enable: false },
    });
  });
}

initOneSignal();

async function subscribeEmployeePush(emp) {
  if (!ONESIGNAL_APP_ID || ONESIGNAL_APP_ID === 'YOUR_ONESIGNAL_APP_ID') return;
  try {
    OneSignalDeferred.push(async function(OneSignal) {
      // Link this browser to the employee account
      await OneSignal.login(String(emp.id));
      OneSignal.User.addTag('employee_id', String(emp.id));
      OneSignal.User.addTag('employee_name', emp.name.split(' ')[0]);
      // Ask for push permission (browser native prompt)
      const granted = await OneSignal.Notifications.requestPermission();
      if (granted) toast('🔔 Уведомления о сменах включены');
    });
  } catch(e) { console.warn('push subscribe:', e); }
}

async function sendShiftReminders() {
  if (!ONESIGNAL_APP_ID || ONESIGNAL_APP_ID === 'YOUR_ONESIGNAL_APP_ID') {
    toast('⚠️ OneSignal не настроен — добавьте App ID в код');
    return;
  }
  if (!ONESIGNAL_REST_KEY || ONESIGNAL_REST_KEY === 'YOUR_ONESIGNAL_REST_API_KEY') {
    toast('⚠️ Добавьте REST API Key в код (OneSignal → Keys & IDs)');
    return;
  }
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tDay = tomorrow.getDate();
  const tWd  = ['вс','пн','вт','ср','чт','пт','сб'][tomorrow.getDay()];
  const { periodStart: ps, periodEnd: pe } = state.appCfg;
  if (tDay < ps || tDay > pe) { toast('Завтра не входит в рабочий период'); return; }

  const working = state.employees.filter(emp => {
    const es = state.schedData[emp.id];
    return es && es.days && es.days[tDay];
  });
  if (!working.length) { toast('Завтра нет назначенных смен'); return; }

  let sent = 0, failed = 0;
  for (const emp of working) {
    const shift = state.schedData[emp.id].days[tDay];
    const zone  = state.schedData[emp.id].zones?.[tDay] || '';
    const shiftTxt = shift + (zone ? ` (${zone})` : '');
    try {
      const res = await fetch('https://onesignal.com/api/v1/notifications', {
        method: 'POST',
        headers: { 'Authorization': `Basic ${ONESIGNAL_REST_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          app_id: ONESIGNAL_APP_ID,
          filters: [{ field: 'tag', key: 'employee_id', relation: '=', value: String(emp.id) }],
          headings: { ru: `Завтра (${tWd}) на смену 👋` },
          contents: { ru: `${emp.name.split(' ')[0]}, завтра твоя смена: ${shiftTxt}` },
          ttl: 86400,
        })
      });
      res.ok ? sent++ : failed++;
    } catch(e) { failed++; }
  }
  toast(`📨 Отправлено: ${sent}${failed ? `, ошибок: ${failed}` : ''}`);
}
