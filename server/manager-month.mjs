// Render deploys only server/. Keep the month key in sync with the browser.
export const months = 'январь февраль март апрель май июнь июль август сентябрь октябрь ноябрь декабрь'.split(' ');

export function managerMonth({year,month}) {
  const number = months.indexOf(month.toLowerCase()) + 1;
  if (!number || !Number.isInteger(year)) throw Error('Invalid manager month');
  const iso = year + '-' + String(number).padStart(2,'0');
  return {year,month:months[number-1],periodStart:1,periodEnd:new Date(Date.UTC(year,number,0)).getUTCDate(),
    key:'managers_'+iso,iso};
}
