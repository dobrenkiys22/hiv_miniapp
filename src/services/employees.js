import { db } from './firebase.js';
import { state } from '../core/state.js';
export { EMPLOYEES, loadEmployeesFromFirebase, loadManagers };

// ── EMPLOYEES ──
let EMPLOYEES = [
  { id: 'kira_nikolaeva',       name: 'Кира',       password: '16188' },
  { id: 'liza_rybnikova',       name: 'Лиза',       password: '7427'  },
  { id: 'alina_kondrateva',     name: 'Алина',      password: '43953' },
  { id: 'lera_uglova',          name: 'Лера',       password: '05555' },
  { id: 'alex_kats',            name: 'Александр',  password: '34590' },
  { id: 'masha_setkova',        name: 'Маша',       password: '9125'  },
  { id: 'svetlana_korolkova',   name: 'Светлана',   password: '27146' },
  { id: 'dima_berezhkov',       name: 'Дима',       password: '6435'  },
  { id: 'dinara_mikailova',     name: 'Динара',     password: '26262' },
  { id: 'emilia_durasova',      name: 'Эмилия',     password: '50980' },
  { id: 'sonya_simonova',       name: 'Соня',       password: '50003' },
  { id: 'ksyusha_fedotova',     name: 'Ксюша',      password: '46166' },
  { id: 'lida_andreeva',        name: 'Лида',       password: '33851' },
  { id: 'vladimir_poklonskiy',  name: 'Владимир',   password: '97323' },
  { id: 'sasha_zvezdina',       name: 'Саша',       password: '73816' },
  { id: 'dinara_shodjamolova',  name: 'Динара',     password: '78502' },
  { id: 'artem_popov',          name: 'Артем',      password: '59701' },
  { id: 'yulia_cherdakova',     name: 'Юлия',       password: '62353' },
  { id: 'anya_soboleva',        name: 'Аня',        password: '77183' },
  { id: 'oleg_blagov',          name: 'Олег',       password: '86175' },
  { id: 'nastya_poshka',        name: 'Настя',      password: '2684'  },
  { id: 'amina_gasanova',       name: 'Амина',      password: '2111'  },
  { id: 'danya_dobrenkiy',      name: 'Даня',       password: '2922'  },
  { id: 'kirill_igoshin',       name: 'Кирилл',     password: '7777'  },
  { id: 'ilya_proshkin',        name: 'Илья',       password: '8907'  },
  { id: 'aytan_shavartaev',     name: 'Айтан',      password: '2309'  },
  { id: 'nastya_kuznetsova',    name: 'Настя',      password: '0302'  },
  { id: 'alex_ivanov',          name: 'Александр',  password: '0308'  },
  { id: 'varvara_rytikova',     name: 'Варвара',    password: '6767'  },
  { id: 'ilya_morozov',         name: 'Илья',       password: '8888'  },
  { id: 'mikula_beltsov',       name: 'Микула',     password: '5252'  },
  { id: 'marina_sadretdinova',  name: 'Марина',     password: '0408'  },
  { id: 'artem_pavlov',         name: 'Артем',      password: '0975'  },
  { id: 'ivan_ignatev',         name: 'Иван',       password: '2521'  },
  { id: 'vlad_kromov',          name: 'Влад',       password: '4815'  },
];

// Загружаем сотрудников из коллекции employees, потом восстанавливаем сессию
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
          password: d.pin || '',
          dept: d.dept || '', sub: d.sub || '',
          maxConsecutive: d.maxConsecutive ?? 3,
          vacationDays: d.vacationDays || [],
          achievements: d.achievements || [],
          tasks: d.tasks || []
        };
      });
      console.log('[HiV] Loaded', EMPLOYEES.length, 'employees from Firebase');
    } else {
      console.log('[HiV] No Firebase employees, using local fallback');
    }
  } catch(e) {
    console.log('[HiV] Firebase employees error, using local fallback:', e.message);
  }
  // После загрузки сотрудников — восстанавливаем сессию

}

// ── MANAGER LOGIN ──
// Managers log in via the same PIN field as employees (doLogin checks MANAGERS too)

async function loadManagers() {
  if (!db) return;
  try {
    const snap = await db.collection('managers').get();
    state.MANAGERS = snap.docs.map(doc => {
      const d = doc.data();
      return { id: doc.id, name: d.name || doc.id, password: d.password || '', email: d.email || '', telegramId: d.telegramId || null, shift: d.shift || null };
    });
  } catch(e) { console.warn('[HiV] loadManagers error:', e.message); }
}
