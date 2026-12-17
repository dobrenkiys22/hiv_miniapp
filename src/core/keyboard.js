// ── МОБИЛЬНАЯ КЛАВИАТУРА: скрываем таб-бар только при фокусе на поле ввода ──
// Не используем viewportChanged/visualViewport — они срабатывают при горизонтальном
// скролле на iOS и ложно скрывают таб-бар на вкладке с графиком.
(function() {
  const tabBar = document.querySelector('.tab-bar');
  if (!tabBar) return;

  let kbTimer = null;

  function showTabBar() {
    if (kbTimer) clearTimeout(kbTimer);
    kbTimer = setTimeout(() => tabBar.classList.remove('tb-hidden'), 200);
  }
  function hideTabBar() {
    if (kbTimer) clearTimeout(kbTimer);
    tabBar.classList.add('tb-hidden');
  }

  // Только focus/blur на полях ввода — надёжный способ без ложных срабатываний
  document.addEventListener('focusin', e => {
    if (e.target.matches('input, textarea, [contenteditable]')) hideTabBar();
  }, true);
  document.addEventListener('focusout', e => {
    if (e.target.matches('input, textarea, [contenteditable]')) showTabBar();
  }, true);

  // Тап вне поля ввода → снимаем фокус
  document.addEventListener('touchend', e => {
    const tag = document.activeElement && document.activeElement.tagName;
    if ((tag === 'INPUT' || tag === 'TEXTAREA') && !e.target.closest('input, textarea')) {
      document.activeElement.blur();
    }
  }, { passive: true });
})();
