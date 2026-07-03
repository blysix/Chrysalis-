/* ══════════════════════════════════════════════════════
   Chrysalis — tg.js
   Интеграция Telegram Mini App: тема, хаптика, системная кнопка «Назад»,
   цвет шапки/фона. Вне Telegram все функции тихо выключаются —
   прототип работает в браузере как раньше.
   ══════════════════════════════════════════════════════ */

function tgApp() { return (window.Telegram && window.Telegram.WebApp) || null; }

/* Режим мини-аппы: внутри Telegram (или с ?app=1 для теста) прячем
   демо-обвязку и растягиваем «телефон» на весь экран. Скрипты подключены
   в конце body, поэтому класс успевает примениться до отрисовки. */
(function () {
  const tg = tgApp();
  const forced = /[?&]app=1/.test(location.search);
  if ((tg && tg.initData) || forced) document.body.classList.add('tg-app');
})();

/* Пользователь выбирал тему вручную? Тогда тема Telegram не перекрывает выбор. */
function tgManualTheme() {
  try { return !!localStorage.getItem('kcalbot-theme-manual'); } catch (e) { return false; }
}

function tgInit() {
  const tg = tgApp();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
    // Тема из Telegram, если пользователь не выбирал свою
    if (!tgManualTheme() && tg.colorScheme) {
      applyTheme(tg.colorScheme === 'dark' ? 'dark' : 'light');
    }
    if (tg.onEvent) tg.onEvent('themeChanged', () => {
      if (!tgManualTheme() && tg.colorScheme) {
        applyTheme(tg.colorScheme === 'dark' ? 'dark' : 'light');
      }
      syncTgChrome();
    });
    syncTgChrome();
  } catch (e) {}
}

/* Цвет шапки и фона Telegram — под текущую тему приложения. */
function syncTgChrome() {
  const tg = tgApp();
  if (!tg) return;
  try {
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#F0EEE6';
    if (tg.setHeaderColor) tg.setHeaderColor(bg);
    if (tg.setBackgroundColor) tg.setBackgroundColor(bg);
  } catch (e) {}
}

/* Хаптика: лёгкий отклик на действия. */
function haptic(kind) {
  const tg = tgApp();
  if (!tg || !tg.HapticFeedback) return;
  try {
    if (kind === 'success' || kind === 'warning' || kind === 'error') {
      tg.HapticFeedback.notificationOccurred(kind);
    } else {
      tg.HapticFeedback.impactOccurred(kind || 'light');
    }
  } catch (e) {}
}

/* Системная кнопка «Назад» Telegram на подэкранах. */
const TG_BACK_TARGET = { day: 'history', portion: 'add' };
let _tgBackWired = false;
function tgBackButton(show) {
  const tg = tgApp();
  if (!tg || !tg.BackButton) return;
  try {
    if (show) {
      if (!_tgBackWired) {
        tg.BackButton.onClick(() => go(TG_BACK_TARGET[curScreen] || 'dash'));
        _tgBackWired = true;
      }
      tg.BackButton.show();
    } else {
      tg.BackButton.hide();
    }
  } catch (e) {}
}
