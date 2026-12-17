import { db } from './firebase.js';
import { state } from '../core/state.js';
export { EMPLOYEES, loadEmployeesFromFirebase, loadManagers };

// ── EMPLOYEES ──
let EMPLOYEES = [];

async function loadEmployeesFromFirebase() {
  try {
    const snapshot = await db.collection('employees').get();
    if (!snapshot.empty) {
      EMPLOYEES = snapshot.docs.map(doc => {
        const d = doc.data();
        const parts = (d.name || '').trim().split(/\s+/);
        // Формат: "Фамилия Имя Кличка" (3 слова) → берём [1]
        // Формат: "Фамилия Имя" (2 слова) → берём [1] (русский порядок: сначала фамилия)
        // Формат: одно слово → берём как есть
        const firstName = parts[0] || d.name;
        return {
          id: doc.id, name: firstName, fullName: d.name || firstName,
          dept: d.dept || '', sub: d.sub || '',
          maxConsecutive: d.maxConsecutive ?? 3,
          vacationDays: d.vacationDays || [],
          achievements: d.achievements || [],
          tasks: d.tasks || []
        };
      });
      console.log('[HiV] Loaded', EMPLOYEES.length, 'employees from Firebase');
    }
    return EMPLOYEES.length > 0;
  } catch {
    EMPLOYEES = [];
    return false;
  }
}

// ── MANAGER LOGIN ──

async function loadManagers() {
  if (!db) return;
  try {
    const snap = await db.collection('managers').get();
    state.MANAGERS = snap.docs.map(doc => {
      const d = doc.data();
      return { id: doc.id, name: d.name || doc.id, shift: d.shift || null };
    });
  } catch(e) { console.warn('[HiV] loadManagers error:', e.message); }
}
