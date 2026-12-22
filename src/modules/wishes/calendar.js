const weekdays = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];

export function renderWeeks(grid, year, monthIdx, start, end, makeDay) {
  grid.replaceChildren();
  for (const name of weekdays) {
    const header = document.createElement('span');
    header.className = 'wish-weekday';
    header.textContent = name;
    grid.append(header);
  }
  const offset = (new Date(year, monthIdx, start).getDay() + 6) % 7;
  const slots = Math.ceil((offset + end - start + 1) / 7) * 7;
  for (let i = 0; i < slots; i++) {
    const day = start + i - offset;
    if (day >= start && day <= end) {
      grid.append(makeDay(day, weekdays[i % 7]));
    } else {
      const blank = document.createElement('span');
      blank.className = 'wish-day-empty';
      blank.setAttribute('aria-hidden', 'true');
      grid.append(blank);
    }
  }
}

export function paintDay(cell, day, weekday, status) {
  const [style, label, meaning] = [
    ['', '', 'без отметки'],
    ['wdc-soft', 'жел.', 'желательный выходной'],
    ['wdc-hard', 'обяз.', 'обязательный выходной'],
    ['wdc-vac', 'отп.', 'отпуск']
  ][status];
  cell.className = ('wish-day-cell ' + style).trim();
  cell.textContent = day;
  cell.setAttribute('aria-label', day + ', ' + weekday + ', ' + meaning);
  if (label) {
    const sub = document.createElement('span');
    sub.className = 'wdc-lbl';
    sub.textContent = label;
    cell.append(sub);
  }
}
