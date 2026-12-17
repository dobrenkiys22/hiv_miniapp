import { renderFullTable } from '../modules/schedule/table.js';
import { renderNextShiftComposition } from '../modules/schedule/team.js';
import { renderEventsList } from '../modules/events/index.js';
import { renderGame } from '../modules/game/index.js';
import { state } from './state.js';
import { loadAndRenderSchedule } from '../modules/schedule/load.js';
import { loadWishesTab } from '../modules/wishes/index.js';
export { switchSub, switchTab };

// ── SUBTABS ──
function switchSub(id) {
  ['mine','next','all'].forEach(tab => {
    document.getElementById('sub-' + tab).style.display = tab === id ? 'block' : 'none';
    document.getElementById('sst-' + tab).classList.toggle('active', tab === id);
  });
  if (id === 'all')  renderFullTable();
  if (id === 'next') renderNextShiftComposition();
}

// ── MAIN TAB SWITCH ──
function switchTab(id, btn) {
  document.querySelectorAll('.tab-content').forEach(t => t.style.display = 'none');
  document.querySelectorAll('.tb-item').forEach(t => t.classList.remove('active'));
  document.getElementById('tab-' + id).style.display = 'block';
  btn.classList.add('active');
  if (id === 'sched' && state.currentEmployee) {
    loadAndRenderSchedule(state.currentEmployee.id);
  }
  if (id === 'events') renderEventsList();
  if (id === 'game') renderGame();
  if (id === 'wishes') loadWishesTab();
}
