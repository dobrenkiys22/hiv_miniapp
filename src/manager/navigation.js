import { resetParticipants } from '../modules/events/participants.js';
import { loadWishesTab } from '../modules/wishes/index.js';
import { renderMgrFullTable } from './table.js';
import { renderMgrComposeSub, renderMgrCompose } from './team.js';
export { switchMgrTab, switchMgrSub };

// ── MANAGER TAB SWITCHING ──
function switchMgrTab(name, btn) {
  resetParticipants(document.getElementById('tab-mgr-events'));
  document.querySelectorAll('#manager-app-screen .tab-content').forEach(t => t.style.display = 'none');
  const target = document.getElementById(name === 'wishes' ? 'tab-wishes' : 'tab-mgr-' + name);
  if (target) target.style.display = 'block';
  document.querySelectorAll('#mgr-tab-bar .tb-item').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  if (name === 'wishes') loadWishesTab();
  if (name === 'compose') renderMgrCompose();
  if (name === 'sched') {
    // Re-render current subtab
    const activeSub = document.querySelector('.sst[id^="msst-"].active');
    const subName = activeSub ? activeSub.id.replace('msst-', '') : 'mine';
    switchMgrSub(subName);
  }
}

function switchMgrSub(id) {
  ['mine','next','all'].forEach(tab => {
    const el = document.getElementById('mgr-sub-' + tab);
    if (el) el.style.display = tab === id ? 'block' : 'none';
    const btn = document.getElementById('msst-' + tab);
    if (btn) btn.classList.toggle('active', tab === id);
  });
  if (id === 'all')  renderMgrFullTable();
  if (id === 'next') renderMgrComposeSub();
}
