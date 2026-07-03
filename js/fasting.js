/* ══════════════════════════════════════════════════════
   Chrysalis — fasting.js
   Живой таймер интервального голодания (в v7 был только переключатель 16/8).
   Отсчёт пояса голодания с кольцевым прогрессом — как в Zero/YAZIO.
   Поддерживает пресеты + собственные (кастомные) схемы пользователя.
   ══════════════════════════════════════════════════════ */

const FAST_C = 471.24; // 2 * PI * 75
const PRESETS = ['14/10', '16/8', '18/6', '20/4'];
const SCHEME_INFO = {
  '14/10': 'Мягкий старт: 14 часов без еды и 10-часовое окно питания. Хороший вход для новичков.',
  '16/8': 'Классика 16/8: 16 часов голодания и 8 часов на приёмы пищи. Самый популярный баланс.',
  '18/6': 'Продвинутый режим: 18 часов голодания и 6-часовое окно. Эффект заметнее.',
  '20/4': 'Режим воина: 20 часов голодания и всего 4 часа на еду. Для опытных.',
};
let fastTimer = null;

/* Схема всегда вида «<часы голодания>/<часы окна еды>». */
function fastHours(key) { return parseInt(String(key).split('/')[0], 10) || 0; }
function eatHours(key) { return parseInt(String(key).split('/')[1], 10) || 0; }
function customSchemes() { return (STATE.fasting.customSchemes = STATE.fasting.customSchemes || []); }
function schemeInfo(key) {
  return SCHEME_INFO[key] ||
    ('Ваша схема: ' + fastHours(key) + ' ч голодания и ' + eatHours(key) + ' ч окно питания. Подобрана под ваш ритм.');
}

function renderFasting() {
  renderSchemeRow();
  const btn = document.getElementById('fastBtn');
  if (btn) {
    btn.textContent = STATE.fasting.active ? 'Завершить голодание' : 'Начать голодание';
    btn.classList.toggle('done', STATE.fasting.active);
  }
  tickFasting();
  updateSchemeDesc();
  if (fastTimer) clearInterval(fastTimer);
  fastTimer = setInterval(tickFasting, 1000);
}

/* Перерисовывает ленту схем: пресеты + кастомные + кнопка «+». */
function renderSchemeRow() {
  const row = document.getElementById('schemeRow');
  if (!row) return;
  const cur = STATE.fasting.scheme;
  const keys = PRESETS.concat(customSchemes());
  let html = keys.map(k => {
    const isCustom = customSchemes().includes(k);
    const cls = 'scheme' + (k === cur ? ' on' : '') + (isCustom ? ' custom' : '');
    return '<button class="' + cls + '" data-s="' + k + '" onclick="pickScheme(\'' + k + '\')">' +
      '<span class="sc-ratio">' + k + '</span>' +
      (isCustom ? '<span class="sc-del" role="button" aria-label="Удалить схему" onclick="removeCustomScheme(event,\'' + k + '\')">&times;</span>' : '') +
      '</button>';
  }).join('');
  html += '<button class="scheme add" onclick="openCustomScheme()" aria-label="Добавить свою схему">' +
    '<svg class="icon sm"><use href="#i-plus"/></svg></button>';
  row.innerHTML = html;
}

function pickScheme(s) {
  STATE.fasting.scheme = s;
  STATE.fasting.windowH = fastHours(s);
  renderSchemeRow();
  tickFasting();
  setText('qFast', s);
  updateSchemeDesc();
}

function toggleFast() {
  if (STATE.fasting.active) {
    STATE.fasting.active = false;
    STATE.fasting.startTs = null;
    toast('Голодание завершено');
  } else {
    STATE.fasting.active = true;
    STATE.fasting.startTs = Date.now();
    toast('Старт · окно голодания ' + STATE.fasting.windowH + ' ч');
  }
  if (typeof applyFastingAccent === 'function') applyFastingAccent(STATE.fasting.active, true);
  renderFasting();
}

/* Ставит время в центр кольца и подгоняет размер, чтобы оно не вылезало за круг. */
function setFastTime(txt) {
  const el = document.getElementById('fastTime');
  if (!el) return;
  el.textContent = txt;
  el.classList.toggle('long', txt.length >= 7);
}

function tickFasting() {
  const f = STATE.fasting;
  const total = f.windowH * 3600;
  const fill = document.querySelector('#s-fasting .fast-ring .fill');
  if (fill) { fill.style.strokeDasharray = FAST_C; }
  if (!f.active) {
    setText('fastState', 'Не запущено');
    setFastTime(f.windowH + ':00');
    setText('fastOf', 'окно ' + f.scheme);
    if (fill) fill.style.strokeDashoffset = FAST_C;
    return;
  }
  const elapsed = Math.floor((Date.now() - f.startTs) / 1000);
  const done = elapsed >= total;
  const shown = done ? 0 : (total - elapsed);
  const h = Math.floor(shown / 3600);
  const m = Math.floor((shown % 3600) / 60);
  const s = shown % 60;
  const pad = n => String(n).padStart(2, '0');
  setText('fastState', done ? 'Цель достигнута' : 'Голодание идёт');
  setFastTime(done ? 'Готово' : pad(h) + ':' + pad(m) + ':' + pad(s));
  setText('fastOf', done ? 'можно есть' : 'до окна еды · ' + f.scheme);
  if (fill) fill.style.strokeDashoffset = FAST_C * (1 - clamp(elapsed / total, 0, 1));
}

/* Описание выбранной схемы + окна голодания/питания. */
function updateSchemeDesc() {
  const s = STATE.fasting.scheme;
  setText('fsFast', fastHours(s) + ' ч');
  setText('fsEat', eatHours(s) + ' ч');
  setText('schemeDesc', schemeInfo(s));
}

/* ─── Кастомные схемы ─── */
function openCustomScheme() {
  if (document.getElementById('schemeModal')) return;
  const ov = document.createElement('div');
  ov.className = 'wm-overlay';
  ov.id = 'schemeModal';
  ov.onclick = (e) => { if (e.target === ov) closeCustomScheme(); };
  ov.innerHTML =
    '<div class="wm-card" role="dialog" aria-label="Своя схема голодания">' +
      '<div class="wm-head"><span class="wm-title">Своя схема</span>' +
      '<button class="wm-x" onclick="closeCustomScheme()" aria-label="Закрыть"><svg class="icon sm"><use href="#i-x"/></svg></button></div>' +
      '<div class="wm-note">Задайте длительность голодания — окно питания посчитается само до 24 часов.</div>' +
      '<div class="cs-field">' +
        '<input id="csFast" type="number" inputmode="numeric" min="1" max="23" placeholder="Часы голодания" oninput="csPreview()" onkeydown="if(event.key===&quot;Enter&quot;)addCustomScheme()">' +
        '<span class="cs-unit">ч</span>' +
      '</div>' +
      '<div class="cs-preview"><span>Окно голодания <b id="csF">—</b></span><span>Окно питания <b id="csE">—</b></span></div>' +
      '<button class="wm-add cs-save" onclick="addCustomScheme()">Добавить схему</button>' +
    '</div>';
  const host = document.querySelector('.phone') || document.body;
  host.appendChild(ov);
  requestAnimationFrame(() => ov.classList.add('show'));
  setTimeout(() => { const i = document.getElementById('csFast'); if (i) i.focus(); }, 60);
}
function closeCustomScheme() {
  const ov = document.getElementById('schemeModal');
  if (!ov) return;
  ov.classList.remove('show');
  setTimeout(() => ov.remove(), 180);
}
function csPreview() {
  const inp = document.getElementById('csFast');
  const h = inp ? parseInt(inp.value, 10) : NaN;
  const ok = h >= 1 && h <= 23;
  setText('csF', ok ? h + ' ч' : '—');
  setText('csE', ok ? (24 - h) + ' ч' : '—');
}
function addCustomScheme() {
  const inp = document.getElementById('csFast');
  const h = inp ? parseInt(inp.value, 10) : NaN;
  if (!h || h < 1 || h > 23) { toast('Введите от 1 до 23 часов'); return; }
  const key = h + '/' + (24 - h);
  if (!PRESETS.includes(key) && !customSchemes().includes(key)) customSchemes().push(key);
  closeCustomScheme();
  pickScheme(key);
  toast('Схема ' + key + ' добавлена');
}
function removeCustomScheme(e, key) {
  if (e) e.stopPropagation();
  STATE.fasting.customSchemes = customSchemes().filter(k => k !== key);
  if (STATE.fasting.scheme === key) pickScheme('16/8');
  else renderSchemeRow();
  toast('Схема ' + key + ' удалена');
}

/* Переключает панель «i» с описанием интервального голодания (поверх контента). */
function toggleFastInfo() {
  const el = document.getElementById('fastInfo');
  if (!el) return;
  el.classList.toggle('open');
  const btn = document.getElementById('fastInfoBtn');
  if (btn) btn.classList.toggle('on', el.classList.contains('open'));
}

/* ═══ Гард добавления еды во время голодания ═══
   Дневник на дашборде закрыт замком, но еду можно было добавить через
   «Добавить» / AI / штрих-код / рецепты. Теперь любой путь проходит
   через fastingGuard(): возвращает true, если добавление заблокировано
   (показана модалка подтверждения). */
let fastGuardRetry = null;

function fastingGuard(retryFn) {
  const f = STATE.fasting;
  if (!f.active) return false;
  const total = f.windowH * 3600;
  const elapsed = (Date.now() - (f.startTs || 0)) / 1000;
  if (elapsed >= total) {
    // Окно голодания уже выдержано — тихо завершаем и пропускаем еду
    f.active = false;
    f.startTs = null;
    if (typeof applyFastingAccent === 'function') applyFastingAccent(false, true);
    if (typeof saveAppState === 'function') saveAppState();
    toast('Голодание завершено — окно еды открыто');
    return false;
  }
  openFastGuard(retryFn);
  return true;
}

function openFastGuard(retryFn) {
  if (document.getElementById('fastGuard')) return true;
  fastGuardRetry = retryFn || null;
  const f = STATE.fasting;
  const left = Math.max(0, f.windowH * 3600 - Math.floor((Date.now() - f.startTs) / 1000));
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const leftTxt = h > 0 ? h + ' ч ' + m + ' мин' : m + ' мин';
  const ov = document.createElement('div');
  ov.className = 'wm-overlay';
  ov.id = 'fastGuard';
  ov.onclick = (e) => { if (e.target === ov) closeFastGuard(); };
  ov.innerHTML =
    '<div class="wm-card" role="dialog" aria-label="Идёт голодание">' +
      '<div class="wm-head"><span class="wm-title">Идёт голодание</span>' +
      '<button class="wm-x" onclick="closeFastGuard()" aria-label="Закрыть"><svg class="icon sm"><use href="#i-x"/></svg></button></div>' +
      '<div class="fg-badge"><svg class="icon"><use href="#i-lock"/></svg></div>' +
      '<div class="wm-note">До окна еды осталось <b>' + leftTxt + '</b> (схема ' + f.scheme + '). Добавить еду сейчас — значит завершить голодание досрочно.</div>' +
      '<button class="wm-add" onclick="fastGuardConfirm()">Завершить и добавить еду</button>' +
      '<button class="fg-cancel" onclick="closeFastGuard()">Продолжить голодание</button>' +
    '</div>';
  const host = document.querySelector('.phone') || document.body;
  host.appendChild(ov);
  requestAnimationFrame(() => ov.classList.add('show'));
  return true;
}
function closeFastGuard() {
  fastGuardRetry = null;
  const ov = document.getElementById('fastGuard');
  if (!ov) return;
  ov.classList.remove('show');
  setTimeout(() => ov.remove(), 180);
}
function fastGuardConfirm() {
  const retry = fastGuardRetry;
  fastGuardRetry = null;
  STATE.fasting.active = false;
  STATE.fasting.startTs = null;
  if (typeof applyFastingAccent === 'function') applyFastingAccent(false, true);
  if (typeof saveAppState === 'function') saveAppState();
  const ov = document.getElementById('fastGuard');
  if (ov) { ov.classList.remove('show'); setTimeout(() => ov.remove(), 180); }
  toast('Голодание завершено');
  if (typeof retry === 'function') retry();
}
