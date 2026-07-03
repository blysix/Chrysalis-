/* ══════════════════════════════════════════════════════
   KcalBot — persist.js
   Персистентность: дневник, вода, цели, голодание, свои продукты и рецепты
   сохраняются в localStorage и переживают перезагрузку.
   Новый день — чистый дневник; настройки, цели и серия остаются.
   ══════════════════════════════════════════════════════ */

const PERSIST_KEYS = {
  day: 'kcalbot:v1:day',
  foods: 'kcalbot:v1:foods',
  recipes: 'kcalbot:v1:recipes',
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
    // Метка времени — по ней облако решает, чья версия свежее
    localStorage.setItem('kcalbot:v1:ts', String(Date.now()));
  } catch (e) {}
  // Зеркалим в Telegram CloudStorage (вне Telegram тихо выключено)
  if (typeof cloudQueueSave === 'function') cloudQueueSave();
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

    const raw = JSON.parse(localStorage.getItem(PERSIST_KEYS.day) || 'null');
    if (!raw || !raw.state) return;
    const s = raw.state;
    const carry = ['goal', 'macroGoal', 'waterGoal', 'onboarded', 'streak', 'bestStreak', 'streakFreezes', 'fasting', 'weekGoals', 'reminders', 'remindTimes', 'weightLog', 'plan'];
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
      // Новый день — чистый дневник, настройки и цели переносятся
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
