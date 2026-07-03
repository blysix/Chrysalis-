/* ══════════════════════════════════════════════════════
   Chrysalis — app.js
   Точка входа: инициализация темы, даты, стартовых рендеров.
   Подключается последним — все остальные модули уже загружены.
   ══════════════════════════════════════════════════════ */

function initDate() {
  const months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const days = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  const d = new Date();
  setText('todayLabel', 'Сегодня');
  setText('todaySub', d.getDate() + ' ' + months[d.getMonth()] + ', ' + days[d.getDay()]);
}

function initApp() {
  // Восстановление состояния: дневник, вода, цели, голодание, свои продукты/рецепты
  if (typeof initPersistence === 'function') initPersistence();
  // Тема из памяти или системная
  let saved = 'light';
  try { saved = localStorage.getItem('kcalbot-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch (e) {}
  applyTheme(saved);
  // Telegram Mini App: тема, хаптика, кнопка «Назад», цвет шапки
  if (typeof tgInit === 'function') tgInit();
  initDate();
  renderFoods();
  // Скрытие клавиатуры при поиске еды на сенсорных устройствах
  if (typeof initFoodSearchDismiss === 'function') initFoodSearchDismiss();
  renderRecipes();
  if (typeof renderProfile === 'function') renderProfile();
  renderStreak();
  // Сплеш закрывается только по кнопке «Начать» (см. splash-cta в index.html)
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
