import { resizeAndEncodePhoto } from '../../utils/photo.js';
import { escHtml } from '../../utils/html.js';
import { db } from '../../services/firebase.js';
import { state } from '../../core/state.js';
export { loadMyRsvpAndRender, showRsvpNoForm, submitRsvpComing, submitRsvpNotComing, clearRsvp };

async function loadMyRsvpAndRender(eventId) {
  const block = document.getElementById('rsvp-block-' + eventId);
  if (!block || !state.currentEmployee || !db) return;
  try {
    const doc = await db.collection('events').doc(eventId).collection('rsvps').doc(state.currentEmployee.id).get();
    const rsvp = doc.exists ? doc.data() : null;
    renderRsvpBlock(block, eventId, rsvp);
  } catch(e) { renderRsvpBlock(block, eventId, null); }
}

function renderRsvpBlock(block, eventId, rsvp) {
  if (!block) return;
  let html = '<div class="rsvp-label">Отметь своё участие</div>';

  if (rsvp) {
    if (rsvp.status === 'coming') {
      html += `<div class="rsvp-status-badge rsvp-status-coming">✅ Ты придёшь</div>`;
      html += `<button onclick="clearRsvp('${eventId}')" style="font-size:0.72rem;background:none;border:1px solid rgba(255,255,255,0.12);color:rgba(255,255,255,0.4);border-radius:8px;padding:0.3rem 0.7rem;cursor:pointer;margin-top:0.25rem;">Изменить ответ</button>`;
    } else {
      html += `<div class="rsvp-status-badge rsvp-status-no">❌ Ты не придёшь</div>`;
      if (rsvp.reason) html += `<div style="font-size:0.78rem;color:rgba(255,255,255,0.5);margin-top:0.25rem;">Причина: ${escHtml(rsvp.reason)}</div>`;
      html += `<button onclick="clearRsvp('${eventId}')" style="font-size:0.72rem;background:none;border:1px solid rgba(255,255,255,0.12);color:rgba(255,255,255,0.4);border-radius:8px;padding:0.3rem 0.7rem;cursor:pointer;margin-top:0.5rem;">Изменить ответ</button>`;
    }
  } else {
    html += `<div class="rsvp-btns">
      <button class="rsvp-btn rsvp-btn-coming" onclick="submitRsvpComing('${eventId}')">✅ Приду</button>
      <button class="rsvp-btn rsvp-btn-no" onclick="showRsvpNoForm('${eventId}')">❌ Не приду</button>
    </div>
    <div id="rsvp-no-form-${eventId}" class="rsvp-reason-form" style="display:none;">
      <textarea id="rsvp-reason-${eventId}" placeholder="Причина (обязательно)" maxlength="300"
        style="width:100%;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.15);border-radius:10px;color:#fff;font-size:0.82rem;padding:0.65rem 0.8rem;resize:none;height:80px;box-sizing:border-box;font-family:inherit;outline:none;"></textarea>
      <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.8rem;color:rgba(255,255,255,0.6);cursor:pointer;">
        <span style="flex-shrink:0;">📎 Прикрепить фото (необязательно):</span>
      </label>
      <input type="file" id="rsvp-photo-${eventId}" accept="image/*" style="font-size:0.78rem;color:rgba(255,255,255,0.5);">
      <button onclick="submitRsvpNotComing('${eventId}')"
        style="width:100%;background:#F54029;border:none;border-radius:10px;color:#fff;font-size:0.85rem;font-weight:700;padding:0.7rem;cursor:pointer;">
        Отправить
      </button>
    </div>`;
  }
  block.innerHTML = html;
}

function showRsvpNoForm(eventId) {
  const form = document.getElementById('rsvp-no-form-' + eventId);
  if (form) form.style.display = 'flex';
}

async function submitRsvpComing(eventId) {
  if (!state.currentEmployee || !db) return;
  try {
    await db.collection('events').doc(eventId).collection('rsvps').doc(state.currentEmployee.id).set({
      status: 'coming',
      name: state.currentEmployee.fullName || state.currentEmployee.name,
      timestamp: new Date().toISOString()
    });
    const block = document.getElementById('rsvp-block-' + eventId);
    renderRsvpBlock(block, eventId, { status: 'coming' });
  } catch(e) { alert('Ошибка: ' + e.message); }
}

async function submitRsvpNotComing(eventId) {
  if (!state.currentEmployee || !db) return;
  const reason = (document.getElementById('rsvp-reason-' + eventId)?.value || '').trim();
  if (!reason) { alert('Укажи причину'); return; }
  const fileInput = document.getElementById('rsvp-photo-' + eventId);
  const file = fileInput?.files?.[0];

  let photoBase64 = null;
  if (file) {
    try {
      photoBase64 = await resizeAndEncodePhoto(file, 800);
    } catch(e) { /* ignore photo errors */ }
  }

  try {
    const data = {
      status: 'not_coming',
      name: state.currentEmployee.fullName || state.currentEmployee.name,
      reason,
      timestamp: new Date().toISOString()
    };
    if (photoBase64) data.photoBase64 = photoBase64;
    await db.collection('events').doc(eventId).collection('rsvps').doc(state.currentEmployee.id).set(data);
    const block = document.getElementById('rsvp-block-' + eventId);
    renderRsvpBlock(block, eventId, { status: 'not_coming', reason });
  } catch(e) { alert('Ошибка: ' + e.message); }
}

async function clearRsvp(eventId) {
  if (!state.currentEmployee || !db) return;
  try {
    await db.collection('events').doc(eventId).collection('rsvps').doc(state.currentEmployee.id).delete();
    const block = document.getElementById('rsvp-block-' + eventId);
    renderRsvpBlock(block, eventId, null);
  } catch(e) {}
}
