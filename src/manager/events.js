import { fmtEvDate } from '../modules/events/data.js';
import { escHtml } from '../utils/html.js';
import { db } from '../services/firebase.js';
import { state } from '../core/state.js';
export { addManagerEvent, renderMgrEventsTab, renderMgrMiniEvents };

// ── MANAGER EVENTS ──
async function addManagerEvent() {
  const title      = document.getElementById('mgr-ev-title')?.value?.trim();
  const desc       = document.getElementById('mgr-ev-desc')?.value?.trim();
  const date       = document.getElementById('mgr-ev-date')?.value; // YYYY-MM-DD
  const link       = document.getElementById('mgr-ev-link')?.value?.trim();
  const allowRsvp  = document.getElementById('mgr-ev-allowrsvp')?.checked || false;
  const statusEl   = document.getElementById('mgr-ev-status');
  if (!title || !date) { if(statusEl) statusEl.textContent = '⚠️ Укажи название и дату'; return; }
  if (!db) return;
  // Формируем day/mon из даты для рендера карточки
  const d = new Date(date + 'T12:00:00');
  const MONTHS_SHORT = ['ЯНВ','ФЕВ','МАР','АПР','МАЙ','ИЮН','ИЮЛ','АВГ','СЕН','ОКТ','НОЯ','ДЕК'];
  const docData = {
    title, desc: desc || '', date, sortKey: date, link: link || '',
    day: String(d.getDate()), mon: MONTHS_SHORT[d.getMonth()],
    type: 'corporate', label: '🏢 корп',
    allowRsvp,
    addedBy: state.currentManager?.name || '', addedAt: new Date().toISOString()
  };
  try {
    await db.collection('events').add(docData);
    if (statusEl) statusEl.textContent = '✅ Событие добавлено';
    document.getElementById('mgr-ev-title').value = '';
    document.getElementById('mgr-ev-desc').value = '';
    document.getElementById('mgr-ev-date').value = '';
    document.getElementById('mgr-ev-link').value = '';
    if (document.getElementById('mgr-ev-allowrsvp')) document.getElementById('mgr-ev-allowrsvp').checked = false;
    setTimeout(() => { if(statusEl) statusEl.textContent = ''; }, 3000);
    renderMgrEventsTab();
  } catch(e) { if(statusEl) statusEl.textContent = '❌ ' + e.message; }
}

async function renderMgrEventsTab() {
  if (!db) return;
  const listEl = document.getElementById('mgr-events-list');
  if (!listEl) return;
  try {
    const snap = await db.collection('events').orderBy('date').limit(30).get();
    if (snap.empty) { listEl.innerHTML = '<div style="padding:1rem;color:rgba(255,255,255,0.4);text-align:center;font-size:0.82rem;">Нет событий</div>'; return; }
    let html = '';
    for (const doc of snap.docs) {
      const e = doc.data();
      let rsvpHtml = '';
      if (e.allowRsvp) {
        // Грузим RSVP
        try {
          const rsvpSnap = await db.collection('events').doc(doc.id).collection('rsvps').get();
          const coming = rsvpSnap.docs.filter(r => r.data().status === 'coming').length;
          const notComing = rsvpSnap.docs.filter(r => r.data().status === 'not_coming').length;
          const notComingList = rsvpSnap.docs.filter(r => r.data().status === 'not_coming').map(r => {
            const d = r.data();
            return `<div style="font-size:0.75rem;color:rgba(255,255,255,0.5);padding:0.3rem 0;border-top:1px solid rgba(255,255,255,0.05);">
              <span style="color:#F54029;font-weight:600;">${escHtml(d.name)}</span>: ${escHtml(d.reason)}
              ${d.photoBase64 ? `<br><img src="${d.photoBase64}" style="max-width:120px;border-radius:6px;margin-top:4px;">` : ''}
            </div>`;
          }).join('');
          rsvpHtml = `<div style="margin-top:0.5rem;display:flex;gap:0.75rem;align-items:center;">
            <span style="font-size:0.72rem;background:rgba(39,174,96,0.15);color:#27ae60;border:1px solid rgba(39,174,96,0.3);padding:0.15rem 0.45rem;border-radius:8px;font-weight:700;">✅ ${coming}</span>
            <span style="font-size:0.72rem;background:rgba(245,64,41,0.1);color:#F54029;border:1px solid rgba(245,64,41,0.3);padding:0.15rem 0.45rem;border-radius:8px;font-weight:700;">❌ ${notComing}</span>
          </div>
          ${notComingList ? `<details style="margin-top:0.4rem;"><summary style="font-size:0.72rem;color:rgba(255,255,255,0.4);cursor:pointer;">Не придут (${notComing})</summary>${notComingList}</details>` : ''}`;
        } catch(_) {}
      }
      html += `<div style="padding:0.75rem 1rem;border-bottom:1px solid rgba(255,255,255,0.06);">
        <div style="font-size:0.85rem;font-weight:600;color:#fff;">${escHtml(e.title)}${e.allowRsvp ? ' <span style="font-size:0.65rem;background:rgba(39,174,96,0.12);color:#27ae60;border-radius:6px;padding:0.1rem 0.35rem;border:1px solid rgba(39,174,96,0.25);">запись</span>' : ''}</div>
        <div style="font-size:0.75rem;color:rgba(255,255,255,0.4);margin-top:2px;">${e.date}${e.addedBy ? ' · ' + e.addedBy : ''}</div>
        ${e.desc ? `<div style="font-size:0.78rem;color:rgba(255,255,255,0.6);margin-top:3px;">${escHtml(e.desc)}</div>` : ''}
        ${rsvpHtml}
      </div>`;
    }
    listEl.innerHTML = html;
  } catch(e) { listEl.innerHTML = `<div style="padding:1rem;font-size:0.8rem;color:#F54029;">${e.message}</div>`; }
}

function renderMgrMiniEvents() {
  const el = document.getElementById('mgr-mini-events');
  if (!el) return;
  if (!state.EVENTS_CACHE.length) {
    el.innerHTML = '<div style="padding:0.7rem 1rem;color:rgba(255,255,255,0.3);font-size:0.8rem;">Загрузка…</div>';
    return;
  }
  const todayStr = new Date().toISOString().slice(0,10);
  const dotColors = { sport:'#F54029', training:'#8ab4f8', fun:'#fbbf24', corp:'#f5c842', birthday:'#6fcfa0' };
  const upcoming = state.EVENTS_CACHE
    .filter(ev => {
      const key = ev.sortKey || ev.date || '';
      return key ? key >= todayStr : (!ev._isPast && !ev.past);
    })
    .sort((a, b) => {
      const ka = a.sortKey || a.date || '';
      const kb = b.sortKey || b.date || '';
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    })
    .slice(0, 3);
  if (!upcoming.length) {
    el.innerHTML = '<div style="padding:0.7rem 1rem;color:rgba(255,255,255,0.3);font-size:0.8rem;">Нет ближайших событий</div>';
    return;
  }
  el.innerHTML = upcoming.map(ev => {
    const evIdx = state.EVENTS_CACHE.indexOf(ev);
    const regBadge = ev.sheetUrl
      ? `<span style="font-size:0.58rem;background:rgba(245,64,41,0.15);color:#F54029;border:1px solid rgba(245,64,41,0.35);padding:0.08rem 0.35rem;border-radius:6px;font-weight:700;margin-left:4px;vertical-align:middle;">🔴 регистрация открыта</span>`
      : '';
    return `<div class="mini-event-row" onclick="switchMgrTab('events',document.querySelector('#mgr-tab-bar .tb-item:last-child'))" style="cursor:pointer;">
      <div class="me-dot" style="background:${dotColors[ev.type]||'#8ab4f8'};"></div>
      <div class="me-text">
        <div class="me-title">${ev.title}${regBadge}</div>
        <div class="me-when">${fmtEvDate(ev)}${ev.label ? ' · ' + ev.label : ''}</div>
      </div>
      <div class="me-arrow">›</div>
    </div>`;
  }).join('');
}
