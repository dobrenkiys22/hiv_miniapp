import { db } from '../services/firebase.js';
import { EMPLOYEES } from '../services/employees.js';
import { getSession, getMgrSession } from './session.js';
import { loginManager } from '../manager/session.js';
import { loginEmployee } from './auth.js';
export { restoreSession };

async function restoreSession() {
  const session = getSession();
  if (session) {
    let employee = EMPLOYEES.find(e => e.id === session.id);
    if (!employee && session.pin) {
      employee = EMPLOYEES.find(e => e.password === session.pin);
    }
    if (employee) { loginEmployee(employee); return; }
  }
  // Check manager session
  const mgrSession = getMgrSession();
  if (mgrSession && db) {
    try {
      const doc = await db.collection('managers').doc(mgrSession.id).get();
      if (doc.exists) {
        const d = doc.data();
        loginManager({ id: doc.id, name: d.name || doc.id, password: d.password || '', telegramId: d.telegramId || null });
        return;
      }
    } catch(e) {}
  }
}
