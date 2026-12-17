import {calendar, changeCalendar, validBirthday} from './calendar.js';
import {loadAdminEvents} from './events.js';
import { state } from './shared.js';
import { toast } from './ui.js';
import { renderSchedGrid } from './schedule.js';
import { renderStatus, renderExceptions } from './wishes.js';
import { renderAdmin } from './settings-view.js';
export { addEmp, removeEmp, startRenameEmp, changePin, editVac, changeSub, editNote, moveEmp };

export async function unlockCalendar(){
  try{
    await changeCalendar();
    renderAdmin();
    await loadAdminEvents();
    toast('Календарь открыт');
  }catch(e){toast(e.message);}
}
export async function editBirthday(id){
  const employee=state.employees.find(e=>e.id===id);
  if(!employee)return;
  try{
    await changeCalendar();
    const date=prompt('День рождения · ДД.ММ. Очисти поле для удаления.',calendar.birthdays[id]?.date||'')?.trim();
    if(date===undefined)return;
    if(date&&!validBirthday(date))return toast('Проверь дату в формате ДД.ММ');
    await changeCalendar({action:'birthday',id,name:employee.name,date});
    renderAdmin();
    toast('Календарь обновлён');
  }catch(e){toast(e.message);}
}

async function addEmp() {
  const field=document.getElementById('ne-birthday');
  const date=field.value.trim();
  if(date&&!validBirthday(date))return toast('Проверь дату в формате ДД.ММ');
  const name   = document.getElementById('ne-name').value.trim();
  const pin    = document.getElementById('ne-pin').value.trim();
  const dept   = document.getElementById('ne-dept').value;
  const sub    = document.getElementById('ne-sub').value;
  const maxOff = parseInt(document.getElementById('ne-maxoff').value) || 5;
  if (!name) { toast('Введите имя'); return; }
  if (!/^\d{2,}$/.test(pin)) { toast('PIN — минимум 2 цифры'); return; }
  if (state.employees.some(e => e.pin === pin)) { toast('Этот PIN уже занят'); return; }
  const maxOrder = state.employees.length ? Math.max(...state.employees.map(e => e.order ?? 0)) : 0;
  const data = { name, pin, dept, sub, maxOff, vacationDays: [], order: maxOrder + 10 };
  try {
    if(date){
      try{await changeCalendar();}catch(e){return toast(e.message);}
    }
    const ref = await state.db.collection('employees').add(data);
    let failed=false;
    if(date){
      try{await changeCalendar({action:'birthday',id:ref.id,name,date});}
      catch{failed=true;}
    }
    field.value='';
    state.employees.push({ id: ref.id, ...data });
    document.getElementById('ne-name').value = '';
    document.getElementById('ne-pin').value  = '';
    renderAdmin();
    renderSchedGrid();
    renderStatus();
    renderExceptions();
    toast(failed?'Сотрудник добавлен. Повтори ввод даты через 🎂.':name+' добавлен');
  } catch(e) { toast('Ошибка добавления'); }
}

async function removeEmp(id, name) {
  if (!confirm(`Удалить ${name}?`)) return;
  try {
    await changeCalendar();
    if(calendar.birthdays[id])await changeCalendar({action:'birthday',id,name,date:''});
    await state.db.collection('employees').doc(id).delete();
    state.employees = state.employees.filter(e => e.id !== id);
    renderAdmin();
    renderSchedGrid();
    renderStatus();
    renderExceptions();
    toast(`${name} удалён`);
  } catch(e) { toast('Ошибка удаления'); }
}

function startRenameEmp(id) {
  const emp = state.employees.find(e => e.id === id);
  if (!emp) return;
  const cell = document.getElementById('elr-name-' + id);
  if (!cell || cell.querySelector('input')) return; // already editing
  const oldName = emp.name;
  cell.innerHTML = '';
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.value = oldName;
  inp.style.cssText = 'width:100%;font-size:0.78rem;padding:2px 4px;border:1px solid var(--wine);border-radius:4px;background:#fff;color:#333;outline:none;';
  inp.onclick = e => e.stopPropagation();
  cell.appendChild(inp);
  inp.focus();
  inp.select();

  let _saved = false;
  async function saveRename() {
    if (_saved) return;
    _saved = true;
    const newName = inp.value.trim();
    cell.textContent = newName || oldName;
    if (!newName || newName === oldName) {
      cell.textContent = oldName;
      return;
    }
    try {
      await state.db.collection('employees').doc(id).update({ name: newName });
      emp.name = newName;
      if(calendar.birthdays[id]){
        try {await changeCalendar({action:'birthday',id,name:newName,date:calendar.birthdays[id].date});}
        catch {toast('Обнови имя в календаре через 🎂');cell.textContent=newName;return;}
      }
      cell.textContent = newName;
      toast('✓ Имя обновлено');
    } catch(e) {
      cell.textContent = oldName;
      toast('Ошибка: ' + (e.message || e));
    }
  }

  inp.addEventListener('blur', saveRename);
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); saveRename(); }
    if (e.key === 'Escape') { _saved = true; cell.textContent = oldName; }
  });
}

async function changePin(id) {
  const p = prompt('Новый PIN (минимум 2 цифры):');
  if (!p) return;
  if (!/^\d{2,}$/.test(p)) { toast('PIN — только цифры, минимум 2'); return; }
  if (state.employees.some(e => e.id!==id && e.pin===p)) { toast('PIN уже занят'); return; }
  try {
    await state.db.collection('employees').doc(id).update({ pin: p });
    state.employees.find(e=>e.id===id).pin = p;
    renderAdmin();
    toast('PIN изменён');
  } catch(e) { toast('Ошибка'); }
}

async function editVac(id) {
  const emp = state.employees.find(e=>e.id===id);
  if (!emp) return;
  const cur = (emp.vacationDays||[]).join(', ');
  const inp = prompt(`Дни отпуска для ${emp.name}\nДиапазон: "17-30", числа: "3, 5, 7" или пусто — без отпуска:`, cur);
  if (inp === null) return;
  let days = [];
  if (inp.trim()) {
    const parts = inp.split(',').map(s => s.trim()).filter(Boolean);
    for (const part of parts) {
      const m = part.match(/^(\d+)\s*[-–]\s*(\d+)$/);
      if (m) {
        const from = parseInt(m[1]), to = parseInt(m[2]);
        if (!isNaN(from) && !isNaN(to) && from <= to && from >= 1 && to <= 31) {
          for (let d = from; d <= to; d++) days.push(d);
        }
      } else {
        const n = parseInt(part);
        if (!isNaN(n) && n >= 1 && n <= 31) days.push(n);
      }
    }
    days = [...new Set(days)].sort((a,b)=>a-b);
  }
  try {
    await state.db.collection('employees').doc(id).update({ vacationDays: days });
    emp.vacationDays = days;
    renderAdmin();
    renderSchedGrid();
    toast(days.length ? `Отпуск: ${days.join(', ')}` : 'Отпуск снят');
  } catch(e) { toast('Ошибка'); }
}

async function changeSub(id, newSub) {
  const emp = state.employees.find(e=>e.id===id);
  if (!emp || emp.sub === newSub) return;
  const newDept = newSub === 'Ранеры' ? 'Ранеры' : 'Официанты';
  try {
    await state.db.collection('employees').doc(id).update({ sub: newSub, dept: newDept });
    emp.sub  = newSub;
    emp.dept = newDept;
    renderSchedGrid();
    toast(`${emp.name.split(' ')[0]} → ${newSub}`);
  } catch(e) { toast('Ошибка смены подразделения'); }
}

async function editNote(id) {
  const emp = state.employees.find(e=>e.id===id);
  if (!emp) return;
  const curNote   = emp.managerNote || '';
  const curConsec = emp.maxConsecutive ?? 3;
  const note = prompt(
    `Заметка / исключение для ${emp.name}:\n(оставьте пустым — без заметки)`,
    curNote
  );
  if (note === null) return;
  const consecStr = prompt(
    `Макс. выходных ПОДРЯД для ${emp.name}:\n(по умолчанию 3; увеличьте для особых случаев)`,
    String(curConsec)
  );
  if (consecStr === null) return;
  const maxConsecutive = Math.max(1, parseInt(consecStr) || 3);
  try {
    await state.db.collection('employees').doc(id).update({
      managerNote: note.trim(),
      maxConsecutive
    });
    emp.managerNote    = note.trim();
    emp.maxConsecutive = maxConsecutive;
    renderAdmin();
    renderExceptions();
    toast('Исключения сохранены');
  } catch(e) { toast('Ошибка'); }
}

/* ──────────────────────────────────────
   EMPLOYEE ORDER
   ────────────────────────────────────── */
function empGroup(emp) {
  const s = emp.sub || emp.dept;
  if (s === 'ПРО') return 'ПРО';
  if (s === 'Офики') return 'Офики';
  return 'Ранеры';
}

async function moveEmp(id, dir) {
  const emp = state.employees.find(e => e.id === id);
  if (!emp) return;
  // Work within same group only
  const grp = state.employees.filter(e => empGroup(e) === empGroup(emp));
  const grpIdx = grp.findIndex(e => e.id === id);
  const swapGrpIdx = grpIdx + dir;
  if (swapGrpIdx < 0 || swapGrpIdx >= grp.length) return;
  const a = grp[grpIdx];
  const b = grp[swapGrpIdx];
  // Swap order values
  const tmpOrder = a.order ?? 0;
  a.order = b.order ?? 0;
  b.order = tmpOrder;
  // Re-sort global array
  state.employees.sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  // Save to Firestore
  try {
    const batch = state.db.batch();
    batch.update(state.db.collection('employees').doc(a.id), { order: a.order });
    batch.update(state.db.collection('employees').doc(b.id), { order: b.order });
    await batch.commit();
  } catch(e) { console.error('moveEmp:', e); toast('Ошибка сохранения порядка'); }
  renderAdmin();
  renderSchedGrid();
  renderStatus();
}
