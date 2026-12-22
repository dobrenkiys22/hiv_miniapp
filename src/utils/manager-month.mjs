const months = 'январь февраль март апрель май июнь июль август сентябрь октябрь ноябрь декабрь'.split(' ');

export function managerMonth({year,month}) {
  const number = months.indexOf(month.toLowerCase()) + 1;
  if (!number || !Number.isInteger(year)) throw Error('Invalid manager month');
  const iso = year + '-' + String(number).padStart(2,'0');
  return {year,month:months[number-1],periodStart:1,periodEnd:new Date(Date.UTC(year,number,0)).getUTCDate(),
    key:'managers_'+iso,iso};
}

export function selectedMonth(iso) {
  const [year,number] = iso.split('-').map(Number);
  return managerMonth({year,month:months[number-1]});
}

// Old schedules stored manager rows alongside staff. Keep both halves on first edit.
export function legacyRows(parts) {
  const rows = {};
  for (const {managers,start,end} of parts) {
    for (const [id,row] of Object.entries(managers || {})) {
      const target = rows[id] ??= {days:{},zones:{}};
      for (const field of ['days','zones']) {
        for (const [day,value] of Object.entries(row[field] || {})) {
          if (+day >= start && +day <= end) target[field][day] = value;
        }
      }
    }
  }
  return rows;
}
