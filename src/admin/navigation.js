import { resetParticipants } from '../modules/events/participants.js';
import { loadAdminEvents } from './events.js';
import { renderHistory } from './history.js';
import { loadFeedbackTab } from './feedback.js';
export { switchTab };

/* ──────────────────────────────────────
   TABS
   ────────────────────────────────────── */
function switchTab(tab) {
  resetParticipants(document.getElementById('tab-events'));
  document.querySelectorAll('[id^="responses-"]').forEach(el=>el.replaceChildren());
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  document.getElementById('tab-' + tab).classList.add('active');
  if (tab === 'history') renderHistory();
  if (tab === 'feedback') loadFeedbackTab();
  if (tab === 'events')  loadAdminEvents();
}
