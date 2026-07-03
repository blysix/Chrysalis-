/* ══════════════════════════════════════════════════════
   Chrysalis — food.js
   Поиск продуктов, выбор порции, добавление в дневник + AI-распознавание.
   ══════════════════════════════════════════════════════ */

let curTab = 'all';
let curQuery = '';
let curFood = null;
let curMeal = 'Обед';

/* ─── Порции (бытовые единицы) ───
   Для продуктов без собственного списка (AI/сканер/«Моё») — базовый fallback. */
const DEFAULT_PORTIONS = [{ n: 'г', g: 1 }, { n: 'порция', g: 100 }];
let curPortions = DEFAULT_PORTIONS;
let curUnitIdx = 0;
let curQty = 100;

function foodPortions(food) { return (food && food.portions && food.portions.length) ? food.portions : DEFAULT_PORTIONS; }
function isBaseUnit(u) { return u && u.g === 1; }
function unitGramLabel(u) { return (u && u.ml) ? 'мл' : 'г'; }
function unitCaption(u) {
  if (!u) return 'граммов';
  if (isBaseUnit(u)) return u.ml ? 'миллилитров' : 'граммов';
  return u.n;
}

const SRC_LABEL = { local: 'База', off: 'OpenFood', dg: 'DietaGram', mine: 'Моё' };

/* Фильтр по вкладке + поисковому запросу */
function applyFilter() {
  let list = FOODS.slice();
  if (curTab === 'fav') list = list.filter(f => f.fav);
  else if (curTab === 'recent') list = list.filter(f => f.recent);
  else if (curTab === 'mine') list = list.filter(f => f.src === 'mine');
  if (curQuery.trim()) {
    const q = curQuery.toLowerCase();
    list = list.filter(f => f._justFound || f.n.toLowerCase().includes(q) || (f.b && f.b.toLowerCase().includes(q)));
  }
  return list;
}

function renderFoods() {
  const wrap = document.getElementById('foodList');
  if (!wrap) return;
  const list = applyFilter();
  // Кнопка поиска в Open Food Facts + подсказка про помощника — при осмысленном запросе
  const offBtn = (curQuery.trim().length >= 3 && curTab === 'all')
    ? '<button class="off-search-btn" id="offSearchBtn" onclick="searchExternal()">' +
      '<svg class="icon sm"><use href="#i-search"/></svg> Искать в интернете</button>' +
      '<div class="ask-ai">Не нашли то, что нужно? <b onclick="askAssistant()">Спросите помощника</b></div>'
    : '';
  if (!list.length) {
    // Пустое состояние — своё для каждой вкладки, а не общее «ничего не найдено»
    let ic = 'i-search';
    let msg = 'Ничего не найдено в локальной базе.<br>Поищите в интернете или опишите еду помощнику — он оценит калории сам.';
    if (!curQuery.trim()) {
      if (curTab === 'fav') { ic = 'i-star'; msg = 'В избранном пока пусто.<br>Отмечайте продукты звёздочкой — они соберутся здесь.'; }
      else if (curTab === 'recent') { ic = 'i-clock'; msg = 'Здесь появятся продукты,<br>которые вы недавно добавляли в дневник.'; }
      else if (curTab === 'mine') { ic = 'i-plus'; msg = 'Здесь появятся ваши продукты —<br>найденные в интернете, по штрих-коду или через помощника.'; }
    }
    wrap.innerHTML = '<div class="empty-state"><svg class="icon"><use href="#' + ic + '"/></svg><p>' + msg + '</p></div>' + offBtn;
    initAnimatedFoods();
    return;
  }
  wrap.innerHTML = list.map(f => {
    const idx = FOODS.indexOf(f);
    return '<div class="food-row al-item" onclick="openPortion(' + idx + ')">' +
      '<div class="f-info"><div class="f-name">' + esc(f.n) + '</div>' +
      '<div class="f-sub"><span>' + esc(f.b) + '</span>' +
      '<span class="src-badge src-' + f.src + '">' + SRC_LABEL[f.src] + '</span></div></div>' +
      '<button class="fav-star ' + (f.fav ? 'on' : '') + '" onclick="event.stopPropagation();toggleFav(' + idx + ',this)">' +
        '<svg class="icon sm"><use href="#i-star"/></svg></button>' +
      '<div class="f-kcal">' + f.k + '<small>ккал/100г</small></div></div>';
  }).join('') + offBtn;
  initAnimatedFoods();
}

/* ─── AnimatedList для поиска продуктов — та же механика, что в «Рецептах»:
   карточки плавно появляются/исчезают при скролле + градиенты по краям. ─── */
let foodIO = null;
function initAnimatedFoods() {
  const scroller = document.getElementById('foodList');
  if (!scroller) return;
  if (foodIO) { foodIO.disconnect(); foodIO = null; }
  const rows = scroller.querySelectorAll('.food-row');
  if ('IntersectionObserver' in window) {
    foodIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { e.target.classList.toggle('al-in', e.isIntersecting); });
    }, { root: scroller, threshold: 0.5 });
    rows.forEach(function (c) { foodIO.observe(c); });
  } else {
    rows.forEach(function (c) { c.classList.add('al-in'); });
  }
  requestAnimationFrame(updateFoodGradients);
  updateFoodGradients();
}
function updateFoodGradients() {
  const sc = document.getElementById('foodList');
  if (!sc) return;
  const top = document.getElementById('foodTopGrad');
  const bot = document.getElementById('foodBotGrad');
  const scrollTop = sc.scrollTop, scrollHeight = sc.scrollHeight, clientHeight = sc.clientHeight;
  if (top) top.style.opacity = Math.min(scrollTop / 50, 1);
  if (bot) {
    const bottomDistance = scrollHeight - (scrollTop + clientHeight);
    bot.style.opacity = scrollHeight <= clientHeight + 1 ? 0 : Math.min(bottomDistance / 50, 1);
  }
}
function toggleFav(i, btn) {
  FOODS[i].fav = !FOODS[i].fav;
  btn.classList.toggle('on', FOODS[i].fav);
  toast(FOODS[i].fav ? 'Добавлено в избранное' : 'Убрано из избранного');
  // Звёздочка не меняет STATE, поэтому сохраняем явно — иначе пропадёт при перезагрузке
  if (typeof saveAppState === 'function') saveAppState();
}
function setTab(t, btn) {
  curTab = t;
  $$('#s-add .tab').forEach(b => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
  renderFoods();
}
function filterFoods(v) {
  if (v !== curQuery) FOODS.forEach(f => { if (f._justFound) delete f._justFound; });
  curQuery = v;
  renderFoods();
}

/* ─── Клавиатура на мобильных ───
   На iPhone/Android клавиатуру после поиска трудно скрыть:
   Enter/«Найти» и тап/скролл вне поля снимают фокус (blur → клавиатура прячется).
   На устройствах без тач-экрана (десктопный Telegram, браузер с мышью)
   тач-обработчики не вешаются вовсе — поведение там не меняется.
   Автофокуса у поиска нет: go('add') только рисует список, поле не фокусируется. */
function foodSearchKey(e) {
  if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
}

function initFoodSearchDismiss() {
  if (!(('ontouchstart' in window) || navigator.maxTouchPoints > 0)) return; // только сенсорные
  const focusedSearch = () => {
    const inp = document.getElementById('foodSearch');
    return inp && document.activeElement === inp ? inp : null;
  };
  // Скролл списка результатов прячет клавиатуру
  const list = document.getElementById('foodList');
  if (list) list.addEventListener('scroll', () => {
    const inp = focusedSearch();
    if (inp) inp.blur();
  }, { passive: true });
  // Тап вне поля ввода прячет клавиатуру
  const screen = document.getElementById('s-add');
  if (screen) screen.addEventListener('touchstart', (e) => {
    const inp = focusedSearch();
    if (inp && !(e.target.closest && e.target.closest('.search-input'))) inp.blur();
  }, { passive: true });
}

/* ─── Порция ─── */
function openPortion(i) {
  curFood = FOODS[i];
  curPortions = foodPortions(curFood);
  // Запоминаем выбранную ранее единицу для этого продукта (как YAZIO).
  curUnitIdx = (typeof curFood._lastUnit === 'number' && curFood._lastUnit < curPortions.length) ? curFood._lastUnit : 0;
  curQty = isBaseUnit(curPortions[curUnitIdx]) ? 100 : 1;
  setText('pName', curFood.n);
  setText('pBrand', curFood.b + ' · ' + curFood.k + ' ккал на 100 ' + unitGramLabel(curPortions[0]));
  $$('#s-portion .meal-pick button').forEach(b => b.classList.toggle('on', b.textContent.trim() === curMeal));
  renderUnitRow();
  applyUnit();
  go('portion');
}

/* Чипы единиц измерения конкретного продукта */
function renderUnitRow() {
  const row = document.getElementById('unitRow');
  if (!row) return;
  row.innerHTML = curPortions.map((u, i) => {
    const lbl = isBaseUnit(u) ? unitGramLabel(u) : esc(u.n) + ' · ' + ru(u.g) + ' г';
    return '<button class="unit-chip' + (i === curUnitIdx ? ' on' : '') + '" onclick="pickUnit(' + i + ',this)">' + lbl + '</button>';
  }).join('');
}
function pickUnit(i, btn) {
  curUnitIdx = i;
  if (curFood) curFood._lastUnit = i;
  curQty = isBaseUnit(curPortions[i]) ? 100 : 1;
  $$('#unitRow .unit-chip').forEach((b, k) => b.classList.toggle('on', k === i));
  applyUnit();
}

/* Настройка ползунка/пресетов под выбранную единицу */
function applyUnit() {
  const u = curPortions[curUnitIdx];
  const base = isBaseUnit(u);
  const r = document.getElementById('gramsRange');
  if (r) {
    if (base) { r.min = 1; r.max = 500; r.step = 1; }
    else { r.min = 0.5; r.max = 10; r.step = 0.5; }
    r.value = curQty;
  }
  setText('gUnit', unitCaption(u));
  renderQtyPresets(base);
  updatePortion();
}
function renderQtyPresets(base) {
  const wrap = document.getElementById('qtyPresets');
  if (!wrap) return;
  const vals = base ? [50, 100, 150, 200, 300] : [0.5, 1, 2, 3];
  wrap.innerHTML = vals.map(v =>
    '<button class="preset' + (v === curQty ? ' on' : '') + '" onclick="setQty(' + v + ',this)">' + ru(v) + '</button>'
  ).join('');
}
function setQty(v, btn) {
  curQty = +v;
  const r = document.getElementById('gramsRange');
  if (r) r.value = curQty;
  $$('#qtyPresets .preset').forEach(b => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
  updatePortion();
}
function onRange(v) {
  curQty = +v;
  $$('#qtyPresets .preset').forEach(b => b.classList.remove('on'));
  updatePortion();
}
function updatePortion() {
  if (!curFood) return;
  const u = curPortions[curUnitIdx];
  const grams = curQty * u.g;
  const k = grams / 100;
  setText('gNum', ru(curQty));
  setText('nKcal', fmt(curFood.k * k));
  setText('nProt', ru((curFood.p * k).toFixed(1)));
  setText('nFat', ru((curFood.f * k).toFixed(1)));
  setText('nCarb', ru((curFood.c * k).toFixed(1)));
  // Эквивалент в граммах для бытовых единиц.
  const eq = document.getElementById('gEquiv');
  if (eq) {
    const show = !isBaseUnit(u);
    eq.style.display = show ? 'block' : 'none';
    eq.textContent = show ? '≈ ' + fmt(grams) + ' ' + unitGramLabel(u) : '';
  }
  const r = document.getElementById('gramsRange');
  if (r) {
    const max = +r.max || 500;
    r.style.setProperty('--p', clamp(curQty / max, 0, 1) * 100 + '%');
  }
}
function pickMeal(m, btn) {
  curMeal = m;
  $$('#s-portion .meal-pick button').forEach(b => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
}
function addToDiary() {
  if (!curFood) return;
  if (typeof fastingGuard === 'function' && fastingGuard(addToDiary)) return;
  const u = curPortions[curUnitIdx];
  const grams = curQty * u.g;
  const kcal = Math.round(curFood.k * grams / 100);
  const label = isBaseUnit(u)
    ? ru(grams) + ' ' + unitGramLabel(u)
    : ru(curQty) + ' ' + u.n + ' · ' + Math.round(grams) + ' г';
  const km = grams / 100;
  mealByName(curMeal).items.push({
    n: curFood.n, q: label, k: kcal,
    p: Math.round((curFood.p || 0) * km * 10) / 10,
    f: Math.round((curFood.f || 0) * km * 10) / 10,
    c: Math.round((curFood.c || 0) * km * 10) / 10,
  });
  // Продукт попадает в «Недавние»; «Ранняя пташка» — завтрак до 9 утра
  curFood.recent = true;
  if (curMeal === 'Завтрак' && new Date().getHours() < 9) STATE.earlyBird = true;
  toast(curFood.n + ' · ' + label + ' → ' + curMeal + ' (+' + kcal + ' ккал)');
  go('dash');
}

/* ═══ AI-РАСПОЗНАВАНИЕ (новое) ═══
   Главная функция конкурентов 2025–2026 (MyFitnessPal, YAZIO, Cal AI):
   фото/голос/тек��т → распознанные блюда с уверенностью. */
let aiMode = 'text';   // текст открывается первым — сюда ведёт и пустой поиск
let aiItems = [];
let aiPrefill = '';    // текст запроса из поиска — подставляется в поле помощника

/* Примеры для быстрого старта в текстовом режиме */
const AI_SUGGEST = ['Гречка с курицей и салат', 'Капучино и сырники', 'Шаурма средняя'];

function goAi(mode) { aiMode = mode || 'text'; go('ai'); }
function askAssistant() {
  aiPrefill = curQuery.trim();
  goAi('text');
}
function aiUseSuggest(btn) {
  const ta = document.getElementById('aiText');
  if (ta && btn) { ta.value = btn.textContent; ta.focus(); }
}
function setAiMode(btn, mode) {
  aiMode = mode;
  aiItems = [];
  $$('#s-ai .ai-tabs .tab').forEach(b => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
  renderAiBody();
}
function renderAi() {
  aiItems = [];
  $$('#s-ai .ai-tabs .tab').forEach(b => b.classList.toggle('on', b.dataset.m === aiMode));
  renderAiBody();
}
/* Подсказки: недавние блюда из дневника и истории, иначе примеры */
function aiSuggestList() {
  const out = [];
  const push = n => {
    if (n && out.length < 4 && !out.some(x => x.toLowerCase() === String(n).toLowerCase())) out.push(String(n));
  };
  STATE.meals.forEach(m => m.items.forEach(it => push(it.n)));
  if (typeof HISTORY !== 'undefined') HISTORY.slice(0, 2).forEach(d => d.meals.forEach(m => m.items.forEach(it => push(it.n))));
  return out.length >= 2 ? out : AI_SUGGEST;
}

/* Помощник v3 — бумажный дневник:
   текст — карточка-заметка, фото — полароид, голос — строка диктофона. */
function renderAiBody() {
  const body = document.getElementById('aiBody');
  if (!body) return;
  if (aiMode === 'text') {
    body.innerHTML =
      '<div class="ai-card">' +
        '<textarea class="ai-textarea v3" id="aiText" placeholder="Что вы ели?"></textarea>' +
        '<div class="ai-suggest v3">' + aiSuggestList().map(x => '<button onclick="aiUseSuggest(this)">' + aiEsc(x) + '</button>').join('') + '</div>' +
      '</div>' +
      '<button class="cta ai-cta" onclick="runRecognizeText()"><svg class="icon sm"><use href="#i-wand"/></svg>Разобрать на блюда</button>' +
      '<div id="aiResult"></div>';
    const ta = document.getElementById('aiText');
    if (ta && aiPrefill) { ta.value = aiPrefill; aiPrefill = ''; }
  } else if (aiMode === 'photo') {
    body.innerHTML =
      '<div class="polaroid" id="aiCam" onclick="aiPick(\'aiFileCam\')">' +
        '<div class="pol-photo">' +
          '<img class="ai-photo" id="aiPhotoPrev" alt="" hidden>' +
          '<div class="pol-empty" id="aiCamInner"><svg class="icon"><use href="#i-plate"/></svg></div>' +
          '<div class="scanline"></div>' +
        '</div>' +
        '<div class="pol-caption">снимок тарелки</div>' +
      '</div>' +
      '<input type="file" id="aiFileCam" accept="image/*" capture="environment" hidden onchange="onAiPhoto(event)">' +
      '<input type="file" id="aiFileGal" accept="image/*" hidden onchange="onAiPhoto(event)">' +
      '<div class="ai-photo-actions">' +
        '<button class="cta ai-cta" onclick="aiPick(\'aiFileCam\')"><svg class="icon sm"><use href="#i-camera"/></svg>Сфотографировать</button>' +
        '<button class="ai-gal v3" onclick="aiPick(\'aiFileGal\')"><svg class="icon sm"><use href="#i-image"/></svg>Из галереи</button>' +
      '</div>' +
      '<div id="aiResult"></div>';
  } else {
    let bars = '';
    for (let i = 0; i < 22; i++) {
      bars += '<i style="--i:' + i + ';--h:' + (8 + Math.round(14 * Math.abs(Math.sin(i * 1.7)))) + 'px"></i>';
    }
    body.innerHTML =
      '<div class="ai-voice-card" id="aiMic">' +
        '<button class="mic-btn v3" onclick="runVoice()" aria-label="Записать голосом"><svg class="icon"><use href="#i-mic"/></svg></button>' +
        '<div class="ai-wave" aria-hidden="true">' + bars + '</div>' +
      '</div>' +
      '<div class="mic-hint v3" id="aiMicHint">Нажмите и скажите, что вы ели</div>' +
      '<div id="aiResult"></div>';
  }
}
function aiPick(id) {
  const el = document.getElementById(id);
  if (el) el.click();
}
function aiConnectKey() {
  if (document.getElementById('aiKeyModal')) return;
  const ov = document.createElement('div');
  ov.className = 'wm-overlay';
  ov.id = 'aiKeyModal';
  ov.onclick = (e) => { if (e.target === ov) closeAiKeyModal(); };
  ov.innerHTML =
    '<div class="wm-card" role="dialog" aria-label="Ключ OpenRouter">' +
      '<div class="wm-head"><span class="wm-title">Ключ OpenRouter</span>' +
      '<button class="wm-x" onclick="closeAiKeyModal()" aria-label="Закрыть"><svg class="icon sm"><use href="#i-x"/></svg></button></div>' +
      '<div class="wm-note">Бесплатный ключ: openrouter.ai → Settings → Keys</div>' +
      '<input class="ak-input" id="aiKeyInput" placeholder="sk-or-v1-…" value="' + aiEsc(aiGetKey() || '') + '">' +
      '<button class="wm-add" onclick="saveAiKey()">Сохранить</button>' +
    '</div>';
  const host = document.querySelector('.phone') || document.body;
  host.appendChild(ov);
  requestAnimationFrame(() => ov.classList.add('show'));
}
function closeAiKeyModal() {
  const ov = document.getElementById('aiKeyModal');
  if (!ov) return;
  ov.classList.remove('show');
  setTimeout(() => ov.remove(), 180);
}
function saveAiKey() {
  const inp = document.getElementById('aiKeyInput');
  const k = inp ? inp.value : '';
  aiSetKey(k);
  toast(k.trim() ? 'Ключ сохранён' : 'Ключ удалён');
  closeAiKeyModal();
  const ks = document.getElementById('aiKeyState');
  if (ks) ks.textContent = aiHasKey() ? 'подключён' : 'не задан';
}
function aiMacro(it) {
  if (!it || (!it.p && !it.f && !it.c)) return '';
  return ' · Б' + (it.p || 0) + ' Ж' + (it.f || 0) + ' У' + (it.c || 0);
}
function aiBusy(on, msg) {
  const cam = document.getElementById('aiCam');
  const mic = document.getElementById('aiMic');
  if (cam) cam.classList.toggle('scanning', !!on);
  if (mic) mic.classList.toggle('recording', !!on);
  const res = document.getElementById('aiResult');
  if (res && on) res.innerHTML = '<p class="hint" style="text-align:center">' + (msg || 'Анализ…') + '</p>';
}
/* Ошибка без демо-примеров: показываем причину и кнопку повтора. */
let aiLastOpts = null;
function aiEsc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function aiShowError(msg) {
  aiItems = [];
  const box = document.getElementById('aiResult');
  const text = msg === 'NO_KEY'
    ? 'Не задан ключ OpenRouter.'
    : (msg || 'Не получилось связаться с помощником.');
  if (box) {
    box.innerHTML =
      '<div class="ai-error"><b>Помощник не ответил</b>' +
      '<p>' + aiEsc(text) + '</p>' +
      (msg === 'NO_KEY'
        ? '<button class="cta sm" onclick="aiConnectKey()">Подключить ключ</button>'
        : (aiLastOpts ? '<button class="cta sm" onclick="aiRetry()">Попробовать ещё раз</button>' : '')) +
      '</div>';
  }
}
function aiRetry() { if (aiLastOpts) doRecognize(aiLastOpts); }
async function doRecognize(opts) {
  aiLastOpts = opts;
  aiBusy(true);
  try {
    const items = await aiRecognize(opts);
    aiBusy(false);
    if (!items.length) { aiItems = []; renderAiResult(); toast('Еда не распознана — попробуйте ещё раз'); return; }
    aiItems = items.map(x => Object.assign({ on: true }, x));
    renderAiResult();
  } catch (e) {
    aiBusy(false);
    aiShowError((e && e.message) || '');
  }
}
function onAiPhoto(ev) {
  const f = ev.target && ev.target.files && ev.target.files[0];
  if (ev.target) ev.target.value = '';
  if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    const url = String(rd.result || '');
    // Показываем снимок прямо в карточке — скан-линия пойдёт поверх фото
    const img = document.getElementById('aiPhotoPrev');
    const inner = document.getElementById('aiCamInner');
    if (img) { img.src = url; img.hidden = false; }
    if (inner) inner.classList.add('hid');
    const ci = url.indexOf(',');
    const b64 = ci >= 0 ? url.slice(ci + 1) : url;
    const mime = (url.match(/^data:([^;]+);/) || [])[1] || f.type || 'image/jpeg';
    doRecognize({ imageBase64: b64, mimeType: mime });
  };
  rd.readAsDataURL(f);
}
function runRecognizeText() {
  const ta = document.getElementById('aiText');
  const text = ta ? ta.value.trim() : '';
  if (!text) { toast('Опишите, что вы ели'); return; }
  doRecognize({ text: text });
}
async function runVoice() {
  const hint = document.getElementById('aiMicHint');
  const mic = document.getElementById('aiMic');
  if (mic) mic.classList.add('recording');
  if (hint) hint.textContent = 'Слушаю… говорите';
  try {
    const text = await aiListen(p => { if (hint && p) hint.textContent = p; });
    if (mic) mic.classList.remove('recording');
    if (hint) hint.textContent = 'Нажмите и скажите, что вы ели';
    if (!text) { toast('Не расслышал — попробуйте ещё раз'); return; }
    doRecognize({ text: text });
  } catch (e) {
    if (mic) mic.classList.remove('recording');
    if (hint) hint.textContent = 'Нажмите и скажите, что вы ели';
    toast((e && e.message) === 'NO_SPEECH' ? 'Голос не поддерживается — опишите текстом' : 'Микрофон недоступен — опишите текстом');
    aiMode = 'text';
    renderAi();
  }
}
function renderAiResult() {
  const res = document.getElementById('aiResult');
  if (!res) return;
  if (!aiItems.length) { res.innerHTML = ''; return; }
  const rows = aiItems.map((it, i) => {
    const cls = it.conf >= 90 ? '' : 'mid';
    return '<div class="ai-item ' + (it.on ? 'on' : '') + '" onclick="toggleAiItem(' + i + ',this)">' +
      '<div class="ai-check"><svg class="icon xs"><use href="#i-check"/></svg></div>' +
      '<div class="ai-info"><div class="ai-n">' + esc(it.n) + '</div>' +
      '<div class="ai-s">' + it.g + ' г · <span class="conf ' + cls + '">' + it.conf + '%</span>' + aiMacro(it) + '</div></div>' +
      '<div class="ai-k">' + it.k + '</div></div>';
  }).join('');
  const total = aiItems.filter(x => x.on).reduce((s, x) => s + x.k, 0);
  const cnt = aiItems.filter(x => x.on).length;
  res.innerHTML =
    '<div class="ai-result-head"><svg class="icon"><use href="#i-wand"/></svg><b>Распознано блюд: ' + aiItems.length + '</b></div>' +
    rows +
    '<button class="cta" style="margin-top:6px" onclick="addAiItems()">Добавить ' + cnt + ' · ' + fmt(total) + ' ккал</button>';
}
function toggleAiItem(i, el) {
  aiItems[i].on = !aiItems[i].on;
  renderAiResult();
}
function addAiItems() {
  const chosen = aiItems.filter(x => x.on);
  if (!chosen.length) { toast('Выберите хотя бы одно блюдо'); return; }
  if (typeof fastingGuard === 'function' && fastingGuard(addAiItems)) return;
  const total = chosen.reduce((s, x) => s + x.k, 0);
  const meal = mealByName(curMeal);
  chosen.forEach(x => meal.items.push({ n: x.n, q: (x.g || 0) + ' г', k: x.k, p: x.p || 0, f: x.f || 0, c: x.c || 0 }));
  toast('Добавлено ' + chosen.length + ' блюд (+' + fmt(total) + ' ккал)');
  go('dash');
}
