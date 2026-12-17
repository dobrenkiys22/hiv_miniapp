export { granatiki, SHOP_ITEMS };

// ═══════════════════════════════════════════
// 🍷 ГРАНАТИКИ — Quiz System v2
// ═══════════════════════════════════════════

// ── Склонение гранатиков ──
function granatiki(n) {
  const abs = Math.abs(n);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod100 >= 11 && mod100 <= 14) return n + ' гранатиков';
  if (mod10 === 1) return n + ' гранатик';
  if (mod10 >= 2 && mod10 <= 4) return n + ' гранатика';
  return n + ' гранатиков';
}

const SHOP_ITEMS = [
  { emoji:'🥟', name:'Хинкали (5 шт.)',        desc:'Говядина или вешенки',               price:20 },
  { emoji:'🍷', name:'Бокал вина',              desc:'На выбор из карты',                  price:25 },
  { emoji:'🍰', name:'Десерт',                  desc:'Любой из меню',                      price:15 },
  { emoji:'☕', name:'Кофе или лимонад',        desc:'Из барного меню',                    price:8  },
  { emoji:'🍽️', name:'Ланч по меню',            desc:'Любая позиция ланча',                price:40 },
  { emoji:'📌', name:'Выбор зоны на смену',     desc:'Приоритет при составлении графика',  price:50 },
];
