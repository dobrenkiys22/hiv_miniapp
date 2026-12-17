import { granatiki } from './catalog.js';
import { state } from '../../core/state.js';
import { renderGame } from '../game/index.js';
export { showShop, showGame, buyItem };

function showShop() {
  state.shopVisible = true;
  const gm = document.getElementById('game-main');
  const sm = document.getElementById('shop-main');
  if (gm) gm.style.display = 'none';
  if (sm) sm.style.display = 'block';
}

function showGame() {
  state.shopVisible = false;
  const gm = document.getElementById('game-main');
  const sm = document.getElementById('shop-main');
  if (sm) sm.style.display = 'none';
  if (gm) gm.style.display = 'block';
}

function buyItem(name, price) {
  if (state.hinkaliBalance < price) { alert('Недостаточно гранатиков 🍷\nНа счету: ' + granatiki(state.hinkaliBalance)); return; }
  state.hinkaliBalance -= price;
  alert('\u2705 Заявка отправлена!\n«' + name + '» — ' + price + ' 🍷 списано.\nПокажи менеджеру.');
  renderGame(); showShop();
}
