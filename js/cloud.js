/* ══════════════════════════════════════════════════════
   Chrysalis — cloud.js
   Синхронизация с Telegram CloudStorage: дневник, свои продукты
   и рецепты привязываются к Telegram-аккаунту и переезжают между
   устройствами. Вне Telegram модуль тихо выключается — остаётся
   обычный localStorage.

   Схема хранения (лимиты Telegram: ключ ≤128 симв. [A-Za-z0-9_-],
   значение ≤4096 симв., до 1024 ключей):
     kb_meta            → { ts, parts: { day: n, foods: n, recipes: n } }
     kb_day_0..n-1      → JSON дневника, порезанный на чанки
     kb_foods_0..n-1    → свои продукты
     kb_recipes_0..n-1  → свои рецепты
   Побеждает более свежий ts (метка последнего сохранения).
   ══════════════════════════════════════════════════════ */

const CLOUD_META = 'kb_meta';
const CLOUD_CHUNK = 3500; // запас до лимита 4096
const CLOUD_NAMES = {
  day: 'kcalbot:v1:day',
  foods: 'kcalbot:v1:foods',
  recipes: 'kcalbot:v1:recipes',
  history: 'kcalbot:v1:history',
  flags: 'kcalbot:v1:flags',
};
const CLOUD_TS_KEY = 'kcalbot:v1:ts';

let _cloudReady = false;  // первичная синхронизация завершена
let _cloudBusy = false;   // идёт запись в облако
let _cloudDirty = false;  // были изменения во время записи/инициализации
let _cloudLastUp = '';    // снимок последней успешной загрузки (дедупликация)
let _cloudParts = {};     // сколько чанков каждого типа лежит в облаке
let _cloudTimer = null;

function tgCloud() {
  try {
    const tg = (window.Telegram && window.Telegram.WebApp) || null;
    if (!tg || !tg.CloudStorage || !tg.initData) return null; // только внутри Telegram
    if (tg.isVersionAtLeast && !tg.isVersionAtLeast('6.9')) return null;
    return tg.CloudStorage;
  } catch (e) { return null; }
}

function cloudLocalTs() {
  try { return +(localStorage.getItem(CLOUD_TS_KEY) || 0) || 0; } catch (e) { return 0; }
}

function _cloudFinishInit() {
  _cloudReady = true;
  if (_cloudDirty) { _cloudDirty = false; cloudQueueSave(); }
}

/* ── Инициализация: тянем данные из облака; если они новее локальных —
      применяем и перерисовываем. Вызывается из initPersistence(). ── */
function cloudInit() {
  const cs = tgCloud();
  if (!cs) return;
  try {
    cs.getItem(CLOUD_META, (err, raw) => {
      if (err) { _cloudFinishInit(); return; }
      let meta = null;
      try { meta = JSON.parse(raw || 'null'); } catch (e) {}
      if (!meta || !meta.parts || !meta.ts) {
        // В облаке пусто: если локально уже что-то есть — зальём это в облако
        _cloudFinishInit();
        if (cloudLocalTs()) cloudQueueSave();
        return;
      }
      _cloudParts = meta.parts || {};
      if (meta.ts <= cloudLocalTs()) { _cloudFinishInit(); return; } // локальное свежее
      const keys = [];
      for (const name in meta.parts) {
        for (let i = 0; i < meta.parts[name]; i++) keys.push('kb_' + name + '_' + i);
      }
      if (!keys.length) { _cloudFinishInit(); return; }
      cs.getItems(keys, (err2, values) => {
        if (!err2 && values) {
          try {
            for (const name in meta.parts) {
              let s = '';
              for (let i = 0; i < meta.parts[name]; i++) s += values['kb_' + name + '_' + i] || '';
              if (s && CLOUD_NAMES[name]) localStorage.setItem(CLOUD_NAMES[name], s);
            }
            localStorage.setItem(CLOUD_TS_KEY, String(meta.ts));
            cloudApply();
          } catch (e) {}
        }
        _cloudFinishInit();
      });
    });
  } catch (e) { _cloudFinishInit(); }
}

/* Применяем скачанное состояние и обновляем интерфейс. */
function cloudApply() {
  try {
    if (typeof loadAppState === 'function') loadAppState();
    if (typeof renderFoods === 'function') renderFoods();
    if (typeof renderRecipes === 'function') renderRecipes();
    if (typeof renderProfile === 'function') renderProfile();
    // Дашборд: startDash() сам пересчитает съеденное, кольцо, воду и серию.
    if (typeof startDash === 'function' && (typeof curScreen === 'undefined' || curScreen === 'dash')) {
      startDash();
    }
    if (typeof toast === 'function') toast('Дневник синхронизирован с облаком');
  } catch (e) {}
}

/* ── Отложенная запись: зовётся из saveAppState() после каждого сохранения. ── */
function cloudQueueSave() {
  const cs = tgCloud();
  if (!cs) return;
  if (!_cloudReady) { _cloudDirty = true; return; }
  clearTimeout(_cloudTimer);
  _cloudTimer = setTimeout(cloudSaveNow, 2000);
}

function cloudSaveNow() {
  const cs = tgCloud();
  if (!cs) return;
  if (_cloudBusy) { _cloudDirty = true; return; }
  let payload;
  try {
    payload = {
      day: localStorage.getItem(CLOUD_NAMES.day) || '',
      foods: localStorage.getItem(CLOUD_NAMES.foods) || '',
      recipes: localStorage.getItem(CLOUD_NAMES.recipes) || '',
      history: localStorage.getItem(CLOUD_NAMES.history) || '',
      flags: localStorage.getItem(CLOUD_NAMES.flags) || '',
    };
  } catch (e) { return; }
  const stamp = JSON.stringify(payload);
  if (stamp === _cloudLastUp) return; // ничего не поменялось
  const ts = cloudLocalTs() || Date.now();

  // Режем на чанки + чистим лишние старые
  const jobs = [];
  const parts = {};
  for (const name in payload) {
    const s = payload[name];
    const n = s ? Math.ceil(s.length / CLOUD_CHUNK) : 0;
    parts[name] = n;
    for (let i = 0; i < n; i++) {
      jobs.push([
        'kb_' + name + '_' + i,
        s.slice(i * CLOUD_CHUNK, (i + 1) * CLOUD_CHUNK),
      ]);
    }
    const old = _cloudParts[name] || 0;
    for (let i = n; i < old; i++) jobs.push(['kb_' + name + '_' + i, null]); // удалить
  }

  _cloudBusy = true;
  let left = jobs.length;
  let failed = false;
  const done = () => {
    if (--left > 0) return;
    if (failed) {
      _cloudBusy = false;
      _cloudDirty = true; // попробуем в следующий раз
      return;
    }
    // Мета пишем последней — она «коммитит» новое состояние
    cs.setItem(CLOUD_META, JSON.stringify({ ts: ts, parts: parts }), (e2) => {
      _cloudBusy = false;
      if (!e2) { _cloudLastUp = stamp; _cloudParts = parts; }
      if (_cloudDirty) { _cloudDirty = false; cloudQueueSave(); }
    });
  };
  if (!left) { left = 1; done(); return; }
  jobs.forEach((job) => {
    const k = job[0], v = job[1];
    try {
      if (v === null) cs.removeItem(k, (e) => { if (e) failed = true; done(); });
      else cs.setItem(k, v, (e) => { if (e) failed = true; done(); });
    } catch (e) { failed = true; done(); }
  });
}
