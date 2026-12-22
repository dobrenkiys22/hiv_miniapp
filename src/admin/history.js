import { ZONE_CLR, WNDS } from './state.js';
import { state } from './shared.js';
import { monthNum } from './wishes-form.js';
export { renderHistory, viewHistPeriod };

/* ──────────────────────────────────────
   HISTORY TAB
   ────────────────────────────────────── */
async function renderHistory() {
  const body = document.getElementById('hist-body');
  body.innerHTML = '<div class="hist-empty">Загрузка...</div>';
  try {
    const snap = await state.db.collection('schedules').get();
    if (snap.empty) {
      body.innerHTML = '<div class="hist-empty">Нет сохранённых периодов</div>';
      return;
    }
    const periods = snap.docs.filter(doc=>!doc.id.startsWith('managers_')).map(doc => ({ key: doc.id, ...parsePeriodKey(doc.id), empCount: Object.keys(doc.data().cells || {}).length }));
    periods.sort((a,b) => {
      if (a.year !== b.year) return b.year - a.year;
      if (a.monthN !== b.monthN) return b.monthN - a.monthN;
      return b.start - a.start;
    });
    let html = '<div class="hist-period-list">';
    periods.forEach(p => {
      const isCur = p.key === state.periodKey;
      html += `<div class="hist-period-card${isCur?' hist-cur':''}" onclick="viewHistPeriod('${p.key}')">` +
        `<div class="hist-pk">` +
        `<div class="hist-pk-name">${p.start}–${p.end} ${p.month} ${p.year}</div>` +
        `<div class="hist-pk-key">${p.key}</div>` +
        `</div>` +
        `<div class="hist-badge">${p.empCount} сотрудников</div>` +
        (isCur ? '<div class="hist-cur-tag">текущий</div>' : '') +
        `</div>`;
    });
    html += '</div>';
    body.innerHTML = html;
  } catch(e) {
    console.error('renderHistory:', e);
    body.innerHTML = '<div class="hist-empty">Ошибка загрузки</div>';
  }
}

function parsePeriodKey(key) {
  // Format: "2026_август_1-15"
  const parts = key.split('_');
  const year  = parseInt(parts[0]) || 0;
  const month = parts[1] || '';
  const range = (parts[2] || '').split('-');
  const start = parseInt(range[0]) || 1;
  const end   = parseInt(range[1]) || 15;
  const monthN = monthNum(month);
  return { year, month, monthN, start, end };
}

async function viewHistPeriod(key) {
  const body = document.getElementById('hist-body');
  const p = parsePeriodKey(key);
  body.innerHTML = '<div class="hist-wrap">' +
    `<button class="hist-back" onclick="renderHistory()">← Все периоды</button>` +
    `<div class="hist-view-period">${p.start}–${p.end} ${p.month} ${p.year}</div>` +
    `<div class="hist-view-key">${key}</div>` +
    `<div id="hist-grid-container"><div class="hist-empty">Загрузка...</div></div>` +
    '</div>';
  try {
    const doc = await state.db.collection('schedules').doc(key).get();
    const data = doc.exists ? (doc.data().cells || {}) : {};
    renderHistGrid('hist-grid-container', p, data);
  } catch(e) {
    document.getElementById('hist-grid-container').innerHTML = '<div class="hist-empty">Ошибка загрузки</div>';
  }
}

function renderHistGrid(containerId, p, data) {
  const container = document.getElementById(containerId);
  const mn = p.monthN;
  const days = [];
  for (let d = p.start; d <= p.end; d++) {
    const dt = new Date(p.year, mn-1, d);
    days.push({ d, name: WNDS[dt.getDay()], wknd: ['пт','сб','вс'].includes(WNDS[dt.getDay()]) });
  }
  let h = '<div class="hist-grid-outer"><table class="sched-tbl"><thead><tr>';
  h += '<th class="th-name">Сотрудник</th>';
  days.forEach(({d,name,wknd}) => {
    h += `<th style="${wknd?'color:rgba(160,80,0,0.8)':''}">${d}<br><span style="font-size:0.58em;font-weight:400;">${name}</span></th>`;
  });
  h += '</tr></thead><tbody>';
  const groups = [
    { label:'— ПРО',       filter: e => e.sub==='ПРО' },
    { label:'— Официанты', filter: e => e.sub==='Офики' },
    { label:'— Ранеры',    filter: e => e.sub==='Ранеры' || (e.dept==='Ранеры' && !e.sub) },
  ];
  groups.forEach(({label, filter}) => {
    const grpEmps = state.employees.filter(filter);
    if (!grpEmps.length) return;
    h += `<tr class="grp-row"><td colspan="${days.length+1}">${label}</td></tr>`;
    grpEmps.forEach(emp => {
      const es = data[emp.id] || { days:{}, zones:{} };
      h += '<tr>';
      h += `<td class="td-name">${emp.name}</td>`;
      days.forEach(({d,wknd}) => {
        const shift = es.days?.[d] || '';
        const zone  = es.zones?.[d] || '';
        const shCls = shift==='У'?'sh-U':shift==='Д12'?'sh-D12':shift==='В'?'sh-V':shift==='Х'?'sh-X':'';
        const zClr  = zone ? ZONE_CLR[zone] : '';
        h += `<td class="cell ${shCls}${wknd?' col-wknd':''}" style="cursor:default">`;
        if (shift) {
          h += `<span class="cell-s">${shift}</span>`;
          if (zone) h += `<span class="cell-z" style="color:${zClr}">${zone}</span>`;
        }
        h += '</td>';
      });
      h += '</tr>';
    });
  });
  h += '</tbody></table></div>';
  container.innerHTML = h;
}
