/* ══════════════════════════════════════════════════════
   Chrysalis — persist.js
   Персистентность: дневник, вода, цели, голодание, свои продукты и рецепты
   сохраняются в localStorage и переживают перезагрузку.
   Новый день — чистый дневник; настройки, цели и серия остаются.
   ══════════════════════════════════════════════════════ */

const PERSIST_KEYS = {
  day: 'kcalbot:v1:day',
  foods: 'kcalbot:v1:foods',
  recipes: 'kcalbot:v1:recipes',
  history: 'kcalbot:v1:history',
  flags: 'kcalbot:v1:flags',
};

function persistTodayKey() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function saveAppState() {
  try {
    localStorage.setItem(PERSIST_KEYS.day, JSON.stringify({ date: persistTodayKey(), state: STATE }));
    // Свои продукты: добавленные вручную и найденные по штрих-коду
    localStorage.setItem(PERSIST_KEYS.foods, JSON.stringify(
      FOODS.filter(f => f.src === 'mine' || f.src === 'dg' || (f.src === 'off' && f.code))));
    // Свои рецепты из конструктора
    localStorage.setItem(PERSIST_KEYS.recipes, JSON.stringify(RECIPES.filter(r => r.tag === 'Моё')));
    // Избранное и «недавние» по каталогу — иначе звёздочки пропадают после перезагрузки
    localStorage.setItem(PERSIST_KEYS.flags, JSON.stringify({
      fav: FOODS.filter(f => f.fav).map(f => f.n),
      recent: FOODS.filter(f => f.recent).map(f => f.n),
    }));
    // Метка времени — по ней облако решает, чья версия свежее
    localStorage.setItem('kcalbot:v1:ts', String(Date.now()));
  } catch (e) {}
  // Зеркалим в Telegram CloudStorage (вне Telegram тихо выключено)
  if (typeof cloudQueueSave === 'function') cloudQueueSave();
}

/* ── История прошлых дней ──
   Дни хранятся по календарной дате, а offset («сколько дней назад»)
   пересчитывается при каждой загрузке — иначе история «уезжала» бы со временем. */
function persistDaysAgo(dateStr) {
  const a = new Date(persistTodayKey() + 'T12:00:00');
  const b = new Date(String(dateStr) + 'T12:00:00');
  const diff = Math.round((a - b) / 86400000);
  return isFinite(diff) ? diff : -1;
}

/* При наступлении нового дня убираем вчерашний дневник в архив (если в нём была еда). */
function archiveDay(dateStr, meals) {
  try {
    if (!dateStr || !Array.isArray(meals)) return;
    if (!meals.some(m => m && Array.isArray(m.items) && m.items.length)) return;
    const log = (JSON.parse(localStorage.getItem(PERSIST_KEYS.history) || '[]') || [])
      .filter(x => x && x.d && x.d !== dateStr);
    log.push({
      d: dateStr,
      meals: meals.map(m => ({ name: m.name, icon: m.icon, items: Array.isArray(m.items) ? m.items : [] })),
    });
    log.sort((a, b) => (a.d < b.d ? -1 : 1));
    localStorage.setItem(PERSIST_KEYS.history, JSON.stringify(log.slice(-90)));
  } catch (e) {}
}

/* Пересобирает HISTORY (экран «История», листание дашборда, статистика) из архива. */
function rebuildHistory() {
  try {
    if (typeof HISTORY === 'undefined') return;
    const log = JSON.parse(localStorage.getItem(PERSIST_KEYS.history) || '[]');
    if (!Array.isArray(log)) return;
    HISTORY.length = 0;
    log.forEach(x => {
      if (!x || !Array.isArray(x.meals)) return;
      const off = persistDaysAgo(x.d);
      if (off >= 1 && off <= 90) HISTORY.push({ offset: off, meals: x.meals });
    });
    HISTORY.sort((a, b) => a.offset - b.offset);
  } catch (e) {}
}

/* Восстановление: сегодняшний день — целиком; новый день — только настройки. */
function loadAppState() {
  try {
    const foods = JSON.parse(localStorage.getItem(PERSIST_KEYS.foods) || '[]');
    if (Array.isArray(foods)) foods.reverse().forEach(f => {
      if (f && f.n && !FOODS.some(x => x.n.toLowerCase() === String(f.n).toLowerCase())) FOODS.unshift(f);
    });
    const recs = JSON.parse(localStorage.getItem(PERSIST_KEYS.recipes) || '[]');
    if (Array.isArray(recs)) recs.reverse().forEach(r => {
      if (r && r.n && !RECIPES.some(x => x.n === r.n && x.tag === 'Моё')) RECIPES.unshift(r);
    });
    // Избранное и «недавние»
    const flags = JSON.parse(localStorage.getItem(PERSIST_KEYS.flags) || 'null');
    if (flags && Array.isArray(flags.fav) && Array.isArray(flags.recent)) {
      FOODS.forEach(f => {
        f.fav = flags.fav.indexOf(f.n) !== -1;
        f.recent = flags.recent.indexOf(f.n) !== -1;
      });
    }

    const raw = JSON.parse(localStorage.getItem(PERSIST_KEYS.day) || 'null');
    if (!raw || !raw.state) return;
    const s = raw.state;
    const carry = ['goal', 'macroGoal', 'waterGoal', 'heightCm', 'onboarded', 'streak', 'bestStreak', 'streakFreezes', 'fasting', 'weekGoals', 'reminders', 'remindTimes', 'weightLog', 'plan', 'badges', 'earlyBird', 'workoutsTotal'];
    if (raw.date === persistTodayKey()) {
      // Тот же день — восстанавливаем всё (бережно к структуре meals)
      carry.concat(['water', 'burned', 'exerciseLog']).forEach(k => {
        if (s[k] !== undefined) STATE[k] = s[k];
      });
      if (Array.isArray(s.meals) && s.meals.length === STATE.meals.length) {
        STATE.meals.forEach((m, i) => {
          const sm = s.meals[i];
          if (sm && Array.isArray(sm.items)) {
            m.items = sm.items;
            m.open = !!sm.open;
            if (sm.sub) m.sub = sm.sub;
          }
        });
      }
    } else {
      // Новый день: вчерашний дневник — в архив истории, дальше чистый лист
      archiveDay(raw.date, s.meals);
      carry.forEach(k => { if (s[k] !== undefined) STATE[k] = s[k]; });
      STATE.meals.forEach((m, i) => { m.items = []; m.sub = 'Пока пусто'; m.open = i === 0; });
      STATE.water = 0;
      STATE.burned = 0;
      STATE.exerciseLog = [];
    }
    // Страховка структуры голодания
    if (!STATE.fasting || typeof STATE.fasting !== 'object') {
      STATE.fasting = { active: false, startTs: null, windowH: 16, scheme: '16/8', customSchemes: [] };
    }
  } catch (e) {}
  rebuildHistory();
}

/* Автосохранение: дешёвый dirty-check раз в секунду + сохранение при уходе. */
let _persistSnapshot = '';
function initPersistence() {
  loadAppState();
  // Синхронизация с Telegram CloudStorage: тянем данные аккаунта,
  // если они свежее локальных (переезд между устройствами)
  if (typeof cloudInit === 'function') cloudInit();
  setInterval(() => {
    try {
      const cur = JSON.stringify(STATE);
      if (cur !== _persistSnapshot) { _persistSnapshot = cur; saveAppState(); }
    } catch (e) {}
  }, 1000);
  addEventListener('beforeunload', saveAppState);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveAppState();
  });
}
