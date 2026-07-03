/* ══════════════════════════════════════════════════════
   Chrysalis — core.js
   Хелперы, тема, сплеш, навигация между экранами, тосты.
   ══════════════════════════════════════════════════════ */

/* ─── Хелперы ─── */
const ru = n => String(n).replace('.', ',');                 // десятичная запятая
const fmt = n => Math.round(n).toLocaleString('ru-RU');      // разряды: 2 000
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));
function setText(id, txt) { const el = document.getElementById(id); if (el) el.textContent = txt; }
function setHTML(id, html) { const el = document.getElementById(id); if (el) el.innerHTML = html; }
/* Экранирование внешних/пользовательских строк перед вставкой в innerHTML
   (названия из Open Food Facts / DietaGram / AI / свои продукты и рецепты). */
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let splashDone = false;
let curScreen = 'dash';

/* ─── Тема ─── */

/* Бабочка в герое: простой, очень медленный и плавный полёт
   между двумя точками (туда-обратно). Без взмахов крыльев.
   Анимация через Web Animations API (WAAPI): она иммунна к
   смене data-theme — некоторые движки паузят CSS-анимации
   при пересчёте селекторов между темами. */
const BFLY_DRIFT = [
  { transform: 'translate(0px, 0px) rotate(13deg)' },
  { transform: 'translate(-20px, 14px) rotate(13deg)' },
];
const BFLY_DRIFT_OPTS = {
  duration: 16000,
  iterations: Infinity,
  direction: 'alternate',
  easing: 'ease-in-out',
};

function _bflyStart(el) {
  if (typeof el.animate !== 'function') return;
  el.__bflyAnims = [el.animate(BFLY_DRIFT, BFLY_DRIFT_OPTS)];
}

/* Запустить анимацию, если её ещё нет. Идемпотентно. */
function startButterflyAnimation() {
  document.querySelectorAll('.hero-bfly').forEach(el => {
    // Уже запущена — ничего не делаем (предотвращает накопление)
    if (el.__bflyAnims && el.__bflyAnims.some(a => a && a.playState === 'running')) return;
    _bflyStart(el);
  });
}

/* Принудительный перезапуск: отменяем ВСЕ анимации на элементе
   (включая «осиротевшие» от прошлых запусков) и стартуем заново. */
function restartButterflyAnimation() {
  document.querySelectorAll('.hero-bfly').forEach(el => {
    // Отменяем анимации на контейнере И на слоях-крыльях, чтобы не накапливались
    [el, el.querySelector('.bw-l'), el.querySelector('.bw-r')].forEach(node => {
      if (node && node.getAnimations) {
        node.getAnimations().forEach(a => { try { a.cancel(); } catch (e) {} });
      }
    });
    el.__bflyAnims = null;
    _bflyStart(el);
  });
}

function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem('kcalbot-theme', t); } catch (e) {}
  const lbl = document.getElementById('themeLabel');
  if (lbl) lbl.textContent = t === 'dark' ? 'Тёмная' : 'Светлая';
  $$('.theme-ic').forEach(el => el.style.display = 'none');
  const active = document.getElementById(t === 'dark' ? 'icMoon' : 'icSun');
  if (active) active.style.display = 'block';
  const lightBtn = document.getElementById('themeLight');
  const darkBtn = document.getElementById('themeDark');
  if (lightBtn && darkBtn) {
    lightBtn.classList.toggle('on', t !== 'dark');
    darkBtn.classList.toggle('on', t === 'dark');
  }
  // WAAPI-анимация не зависит от CSS-каскада, поэтому смена темы её
  // не «паузит». НЕ перезапускаем — иначе скорость накопится.
  // Если на каком-то движке анимация всё же упала — пользователь
  // увидит статичную бабочку, но не «ускоренную».
  // Синхронизируем цвет шапки/фона Telegram с темой (вне Telegram — no-op)
  if (typeof syncTgChrome === 'function') syncTgChrome();
}
/* Ручной выбор темы пользователем — запоминаем, чтобы тема Telegram не перекрывала выбор. */
function setTheme(t) {
  try { localStorage.setItem('kcalbot-theme-manual', '1'); } catch (e) {}
  applyTheme(t);
}
function cycleTheme() {
  try { localStorage.setItem('kcalbot-theme-manual', '1'); } catch (e) {}
  const cur = document.documentElement.getAttribute('data-theme') || 'light';
  applyTheme(cur === 'dark' ? 'light' : 'dark');
}

let accentAnimTimer = null;
/* Переключает акцент ВСЕГО приложения в режим голодания (фиолетовый) и обратно.
   Токены --clay/--clay-deep/--clay-soft переопределяются классом fasting-mode на <html>,
   поэтому все акцентные элементы (кнопки, иконки, активные состояния, выделения) меняют цвет разом.
   CSS-переменные сами по себе не анимируются, поэтому на время перехода навешиваем
   широкий transition через класс .accent-anim и снимаем его после завершения. */
function applyFastingAccent(active, animate) {
  const root = document.documentElement;
  const already = root.classList.contains('fasting-mode');
  if (animate && already !== !!active) {
    root.classList.add('accent-anim');
    clearTimeout(accentAnimTimer);
    accentAnimTimer = setTimeout(() => root.classList.remove('accent-anim'), 700);
  }
  root.classList.toggle('fasting-mode', !!active);
}

/* ─── Сплеш → онбординг/дашборд ─── */
function hideSplash() {
  if (splashDone) return;
  splashDone = true;
  const sp = document.getElementById('splash');
  if (sp) sp.classList.add('bye');
  if (!STATE.onboarded && typeof startOnboarding === 'function') {
    startOnboarding();
  } else if (typeof startDash === 'function') {
    startDash();
  }
  // Запускаем бабочку — единственный вызов, чтобы не накапливать
  // анимации. startButterflyAnimation() идемпотентна: если уже
  // запущена, ничего не делает.
  startButterflyAnimation();
}

/* ─── Навигация между экранами ─── */
const NAV_MAIN = ['dash', 'add', 'recipes', 'stats', 'profile'];
function go(s, btn) {
  const sc = document.getElementById('s-' + s);
  if (!sc) return;
  $$('.screen').forEach(e => e.classList.remove('active'));
  sc.classList.add('active');
  sc.scrollTop = 0;
  curScreen = s;

  // Системная кнопка «Назад» Telegram — показываем на подэкранах
  if (typeof tgBackButton === 'function') tgBackButton(!NAV_MAIN.includes(s));

  // Подсветка нижней навигации — только для основных разделов.
  // На подэкранах (ai/portion/exercise…) сохраняем прежнюю подсветку.
  if (NAV_MAIN.includes(s)) {
    $$('.nav button').forEach(b => b.classList.toggle('on', b.dataset.s === s));
  }

  // Уходя с дашборда, останавливаем тик таймера голодания (если был запущен).
  if (s !== 'dash' && typeof stopDashFasting === 'function') stopDashFasting();

  // Хуки отрисовки экранов (функции определены в других модулях)
  if (s === 'dash' && splashDone && typeof startDash === 'function') startDash();
  if (s === 'add' && typeof renderFoods === 'function') renderFoods();
  if (s === 'recipes' && typeof renderRecipes === 'function') renderRecipes();
  if (s === 'ai' && typeof renderAi === 'function') renderAi();
  if (s === 'exercise' && typeof renderExercise === 'function') renderExercise();
  if (s === 'fasting' && typeof renderFasting === 'function') renderFasting();
  if (s === 'achievements' && typeof renderAchievements === 'function') renderAchievements();
  if (s === 'stats' && typeof renderStats === 'function') renderStats();
  if (s === 'profile' && typeof renderProfile === 'function') renderProfile();
  if (s === 'history' && typeof renderHistory === 'function') renderHistory();
  if (s === 'day' && typeof renderDay === 'function') renderDay();
}

/* ─── Тост ─── */
let toastTimer = null;
function toast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  if (typeof haptic === 'function') haptic('light');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ─── Приветствие по времени суток ─── */
function greet() {
  const h = new Date().getHours();
  if (h < 5) return 'Доброй ночи';
  if (h < 12) return 'Доброе утро';
  if (h < 18) return 'Добрый день';
  return 'Добрый вечер';
}

/* ─── Горизонтальный скролл чипов мышью и колесом ───
   На таче ряды скроллятся нативно, но в Telegram Desktop / браузере
   скроллбар скрыт и двигать ряд было нечем. Добавляем drag и колесо. */
function initDragScroll() {
  document.querySelectorAll('.quick, .unit-row').forEach(el => {
    if (el.dataset.drag) return;
    el.dataset.drag = '1';
    el.addEventListener('wheel', e => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        el.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });
    let down = false, moved = false, sx = 0, sl = 0;
    el.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse') return; // на таче работает нативный скролл
      down = true; moved = false; sx = e.clientX; sl = el.scrollLeft;
    });
    el.addEventListener('pointermove', e => {
      if (!down) return;
      const dx = e.clientX - sx;
      if (Math.abs(dx) > 6) moved = true;
      if (moved) el.scrollLeft = sl - dx;
    });
    const up = () => {
      if (moved) {
        // гасим случайный клик по чипу после перетаскивания
        const kill = ev => { ev.stopPropagation(); ev.preventDefault(); };
        el.addEventListener('click', kill, true);
        setTimeout(() => el.removeEventListener('click', kill, true), 50);
      }
      down = false; moved = false;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointerleave', up);
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initDragScroll);
else initDragScroll();
