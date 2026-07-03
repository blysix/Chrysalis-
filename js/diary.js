/* ══════════════════════════════════════════════════════
   Chrysalis — diary.js
   Дашборд: кольцо калорий (учитывает спорт), БЖУ, вода, раскрытие приёмов.
   ══════════════════════════════════════════════════════ */

const RING_C = 345.6; // 2 * PI * 55

/* Отрисовка дашборда из STATE (бюджет = цель + сожжённое спортом) */
function startDash() {
  dashDayIdx = 0;
  if (typeof initDate === 'function') initDate();
  recalcEaten();
  renderMeals();
  if (typeof renderStreak === 'function') renderStreak();
  // Восстанавливаем «сегодняшний» вид (на случай возврата с прошлого дня)
  const _water = document.querySelector('#s-dash .water-card');
  if (_water) _water.style.display = '';
  const _fhi = document.getElementById('fastHeroInfo');
  if (_fhi) _fhi.style.display = '';
  setDashMacros(STATE.macros.p, STATE.macros.f, STATE.macros.c);
  if (typeof updateDashNav === 'function') updateDashNav();
  const goal = STATE.goal;
  const burned = STATE.burned;
  const eaten = STATE.eaten;
  const budget = goal + burned;
  const remain = budget - eaten;

  // Бабочка в герое — запускаем анимацию при каждой отрисовке
  // дашборда. startButterflyAnimation() идемпотентна: если уже
  // запущена, ничего не делает. Это покрывает все пути попадания
  // на дашборд: прямой (startDash из hideSplash), через онбординг
  // (finishOnboarding), через skip онбординга, через навигацию.
  if (typeof startButterflyAnimation === 'function') {
    startButterflyAnimation();
  }

  // Кольцо + число в центре.
  // В режиме голодания то же кольцо превращается в таймер голодания
  // (фиолетовый акцент). В обычном режиме — кольцо калорий.
  // Акцент всего приложения синхронизируем с режимом голодания (без анимации при входе на экран)
  if (typeof applyFastingAccent === 'function') applyFastingAccent(STATE.fasting.active, false);
  const hero = document.querySelector('#s-dash .hero');
  const ringEl = document.querySelector('#s-dash .ring');
  const fill = document.querySelector('#s-dash .ring .fill');
  if (STATE.fasting.active) {
    if (hero) hero.classList.add('fasting');
    if (ringEl) ringEl.classList.add('fasting');
    if (fill) fill.style.stroke = FAST_ACCENT;
    startDashFasting();
  } else {
    if (hero) hero.classList.remove('fasting');
    if (ringEl) ringEl.classList.remove('fasting');
    stopDashFasting();
    if (fill) fill.style.stroke = remain < 0 ? 'var(--clay-deep)' : 'var(--clay)';
    // Кольцо и счётчик анимируются из одного цикла — поэтому всегда
    // показывают одно значение и заново проигрываются при каждом
    // возврате на дашборд (фикс рассинхрона кольца и счётчика).
    animateDashRing(eaten, clamp(eaten / budget, 0, 1), 1000, budget);
    setText('ringLbl', 'из ' + fmt(budget));
  }

  // Мета-строки. Текст «Осталось» и «Съедено» анимируется вместе с кольцом
  // внутри animateDashRing — здесь задаём только цвет и статичные значения.
  const rEl = document.getElementById('mRemain');
  if (rEl) {
    rEl.style.color = remain < 0 ? 'var(--clay)' : 'var(--ochre)';
    if (STATE.fasting.active) rEl.textContent = (remain >= 0 ? fmt(remain) : '−' + fmt(-remain)) + ' ккал';
  }
  setText('mGoal', fmt(goal));
  if (STATE.fasting.active) setText('mEaten', fmt(eaten));

  // Строка «Спорт» — появляется при активности
  const sportLine = document.getElementById('sportLine');
  if (sportLine) {
    sportLine.style.display = burned > 0 ? 'flex' : 'none';
    setText('mSport', '+' + fmt(burned) + ' ккал');
  }

  // Подсказка дня
  const hint = document.getElementById('dayHint');
  if (hint) {
    if (remain >= 0) hint.innerHTML = 'Осталось <b>' + fmt(remain) + ' ккал</b> — хватит на полноценный ужин';
    else hint.innerHTML = 'Превышение на <b>' + fmt(-remain) + ' ккал</b> — можно добавить прогулку';
  }

  // Чип голодания
  setText('qFast', STATE.fasting.scheme);
  renderWater();
  setText('greetLine', greet());
}

/* ─── Листание дашборда по дням ──────────────────────────
   Стрелки «‹/›» в шапке листают дни: 0 = сегодня, 1..N — дни из HISTORY.
   Весь дашборд уезжает вбок, новый въезжает с другой стороны с пересчётом чисел. */
let dashDayIdx = 0;

function updateDashNav() {
  const prev = document.getElementById('dashPrevBtn');
  const next = document.getElementById('dashNextBtn');
  const streak = document.getElementById('streakBadge');
  if (prev) prev.classList.toggle('nav-off', dashDayIdx >= HISTORY.length);
  if (next) next.style.display = dashDayIdx > 0 ? 'flex' : 'none';
  if (streak) streak.style.display = dashDayIdx > 0 ? 'none' : 'flex';
}

function dashGoDay(step) {
  const ni = dashDayIdx + step;
  if (ni < 0 || ni > HISTORY.length) return; // дальше истории нет
  dashDayIdx = ni;
  slideDash(step, () => { if (ni === 0) startDash(); else renderPastDash(ni); });
}

/* Слайд всего дашборда: старый уезжает в сторону, новый въезжает с другой. */
function slideDash(step, renderFn) {
  const slide = document.getElementById('dashSlide');
  const host = document.getElementById('s-dash');
  if (!slide || typeof slide.animate !== 'function') { renderFn(); updateDashNav(); return; }
  const dist = (host && host.offsetWidth) || 360;
  const outX = step > 0 ? dist : -dist;   // «предыдущий день» → уезжает вправо
  const inX = step > 0 ? -dist : dist;     // новый въезжает слева
  if (host) host.classList.add('paging');
  slide.animate(
    [{ transform: 'translateX(0)', opacity: 1 }, { transform: 'translateX(' + outX + 'px)', opacity: 0 }],
    { duration: 170, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }
  ).onfinish = () => {
    renderFn();
    if (host) host.scrollTop = 0;
    slide.animate(
      [{ transform: 'translateX(' + inX + 'px)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }],
      { duration: 260, easing: 'cubic-bezier(.16,.84,.44,1)', fill: 'forwards' }
    ).onfinish = () => {
      slide.style.transform = '';
      slide.style.opacity = '';
      if (host) host.classList.remove('paging');
    };
  };
}

/* БЖУ-полоски дашборда: значения за выбранный день. */
function setDashMacros(p, f, c) {
  const g = STATE.macroGoal;
  const rows = document.querySelectorAll('#s-dash .hero .macros .macro');
  const data = [['Белки', p, g.p, 'var(--clay)'], ['Жиры', f, g.f, 'var(--ochre)'], ['Углев.', c, g.c, 'var(--sage)']];
  rows.forEach((row, i) => {
    if (!data[i]) return;
    const val = data[i][1], goal = data[i][2], col = data[i][3];
    const mv = row.querySelector('.m-val');
    if (mv) mv.textContent = Math.round(val) + ' / ' + goal + ' г';
    const bar = row.querySelector('.bar i');
    if (bar) { bar.style.setProperty('--w', (clamp(val / goal, 0, 1) * 100).toFixed(0) + '%'); bar.style.background = col; }
  });
}

/* Список приёмов пищи прошлого дня (только просмотр). */
function renderPastMeals(meals) {
  const wrap = document.getElementById('mealsList');
  if (!wrap) return;
  const icMap = { 'i-sunrise': 'mi-b', 'i-sun': 'mi-l', 'i-moon': 'mi-d', 'i-apple': 'mi-s' };
  wrap.innerHTML = meals.map(m => {
    const total = m.items.reduce((s, it) => s + (it.k || 0), 0);
    const ic = icMap[m.icon] || 'mi-l';
    const inner = m.items.length
      ? m.items.map(it =>
          '<div class="mi"><span class="n">' + esc(it.n) + '</span>' +
          '<span class="g">' + esc(it.q || '') + '</span>' +
          '<span class="kc">' + fmt(it.k) + '</span></div>'
        ).join('')
      : '<div class="mi empty">Нет записей</div>';
    return '<div class="meal open" data-key="ro">' +
      '<div class="meal-head" onclick="toggleMeal(this)">' +
        '<div class="meal-ic ' + ic + '"><svg class="icon"><use href="#' + (m.icon || 'i-sun') + '"/></svg></div>' +
        '<div class="info"><div class="name">' + m.name + '</div>' +
        '<div class="sub">' + m.items.length + ' ' + skPlural(m.items.length, 'продукт', 'продукта', 'продуктов') + '</div></div>' +
        '<div class="kcal">' + fmt(total) + '</div>' +
      '</div>' +
      '<div class="meal-items"><div class="mi-wrap"><div class="mi-wrap-inner">' + inner + '</div></div></div>' +
    '</div>';
  }).join('');
}

/* Полная перерисовка дашборда под прошлый день (idx ≥ 1 → HISTORY[idx-1]). */
function renderPastDash(idx) {
  const day = HISTORY[idx - 1];
  if (!day) { dashDayIdx = 0; startDash(); return; }
  const t = dayTotals(day);
  const goal = STATE.goal;
  const budget = goal;
  const eaten = t.k;
  const remain = budget - eaten;
  const lbl = historyDateLabel(day.offset);

  if (typeof stopDashFasting === 'function') stopDashFasting();
  if (typeof applyFastingAccent === 'function') applyFastingAccent(false, false);
  const hero = document.querySelector('#s-dash .hero');
  const ringEl = document.querySelector('#s-dash .ring');
  const fill = document.querySelector('#s-dash .ring .fill');
  if (hero) hero.classList.remove('fasting');
  if (ringEl) ringEl.classList.remove('fasting');
  if (fill) fill.style.stroke = remain < 0 ? 'var(--clay-deep)' : 'var(--clay)';

  setText('todayLabel', lbl.rel);
  setText('todaySub', lbl.full);
  setText('greetLine', '');
  const fhi = document.getElementById('fastHeroInfo');
  if (fhi) fhi.style.display = 'none';

  animateDashRing(eaten, clamp(eaten / budget, 0, 1), 800, budget);
  setText('ringLbl', 'из ' + fmt(budget));

  const rEl = document.getElementById('mRemain');
  if (rEl) {
    // Текст анимируется в animateDashRing, здесь — только цвет.
    rEl.style.color = remain < 0 ? 'var(--clay)' : 'var(--ochre)';
  }
  const sportLine = document.getElementById('sportLine');
  if (sportLine) sportLine.style.display = 'none';

  setDashMacros(t.p, t.f, t.c);

  const hint = document.getElementById('dayHint');
  if (hint) hint.innerHTML = 'Итог дня: <b>' + fmt(eaten) + ' ккал</b> · ' + t.meals + ' ' + skPlural(t.meals, 'приём', 'приёма', 'приёмов');

  const water = document.querySelector('#s-dash .water-card');
  if (water) water.style.display = 'none';

  renderPastMeals(day.meals);

  updateDashNav();
}

/* Фиолетовый акцент режима голодания (читается на тёмном герое в обеих темах) */
const FAST_ACCENT = '#A78BFA';
let dashAnim = null;
let dashFastTimer = null;

/* Последние показанные значения кольца — анимация всегда стартует от них,
   а не с нуля. Поэтому при удалении еды кольцо плавно «откатывается» назад,
   а при добавлении — доезжает вперёд. */
let dashShownEaten = 0;
let dashShownPct = 0;

/* Кольцо калорий, число в центре и счётчики «Осталось»/«Съедено» анимируются
   из одного rAF-цикла с общей длительностью и easing — поэтому всегда
   синхронны. Анимация идёт от текущего показанного значения к новому.
   budget передаётся, чтобы вместе с кольцом плавно пересчитывались
   «Осталось» и «Съедено». */
function animateDashRing(toEaten, toPct, dur, budget) {
  const numEl = document.getElementById('kcalNum');
  const fill = document.querySelector('#s-dash .ring .fill');
  const rEl = document.getElementById('mRemain');
  const eEl = document.getElementById('mEaten');
  if (fill) fill.style.strokeDasharray = RING_C;
  if (dashAnim) cancelAnimationFrame(dashAnim);
  const fromEaten = dashShownEaten;
  const fromPct = dashShownPct;
  // Значение не изменилось — просто фиксируем конечное состояние без анимации.
  const t0 = performance.now();
  function tick(now) {
    const p = clamp((now - t0) / dur, 0, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    const curEaten = fromEaten + (toEaten - fromEaten) * eased;
    const curPct = fromPct + (toPct - fromPct) * eased;
    dashShownEaten = curEaten;
    dashShownPct = curPct;
    if (numEl) numEl.textContent = fmt(curEaten);
    if (fill) fill.style.strokeDashoffset = RING_C * (1 - curPct);
    if (budget != null) {
      const r = Math.round(budget - curEaten);
      if (rEl) rEl.textContent = (r >= 0 ? fmt(r) : '−' + fmt(-r)) + ' ккал';
      if (eEl) eEl.textContent = fmt(curEaten);
    }
    if (p < 1) dashAnim = requestAnimationFrame(tick);
    else dashAnim = null;
  }
  dashAnim = requestAnimationFrame(tick);
}

/* ─── Дашборд в режиме голодания: то же кольцо работает таймером ─── */
/* Рисует СС:ММ:СС как набор отдельных «разрядов» (.fd).
   Анимируется ТОЛЬКО та цифра, которая реально изменилась (часы/минуты/секунды
   независимо), поэтому неподвижные разряды не «дёргаются» каждую секунду. */
function renderFastDigits(numEl, str) {
  let spans = numEl.querySelectorAll('.fd');
  if (spans.length !== str.length) {
    numEl.innerHTML = '';
    for (const ch of str) {
      const s = document.createElement('span');
      s.className = ch === ':' ? 'fd sep' : 'fd';
      s.textContent = ch;
      numEl.appendChild(s);
    }
    return;
  }
  for (let i = 0; i < str.length; i++) {
    if (spans[i].textContent !== str[i]) {
      spans[i].textContent = str[i];
      if (str[i] !== ':' && typeof spans[i].animate === 'function') {
        spans[i].animate(
          [{ opacity: .25, transform: 'translateY(-45%)' }, { opacity: 1, transform: 'translateY(0)' }],
          { duration: 320, easing: 'cubic-bezier(.34,1.4,.5,1)' }
        );
      }
    }
  }
}

function tickDashFasting() {
  const f = STATE.fasting;
  if (!f.active) return;
  const fill = document.querySelector('#s-dash .ring .fill');
  const numEl = document.getElementById('kcalNum');
  const lblEl = document.getElementById('ringLbl');
  const total = f.windowH * 3600;
  const elapsed = Math.floor((Date.now() - f.startTs) / 1000);
  const done = elapsed >= total;
  const shown = done ? 0 : (total - elapsed);
  const pad = n => String(n).padStart(2, '0');
  const h = Math.floor(shown / 3600);
  const m = Math.floor((shown % 3600) / 60);
  const sec = shown % 60;
  const timeStr = done ? '00:00:00' : pad(h) + ':' + pad(m) + ':' + pad(sec);
  if (numEl) renderFastDigits(numEl, timeStr);
  if (lblEl) lblEl.textContent = done ? 'окно еды открыто' : 'до окна еды';
  if (fill) {
    fill.style.strokeDasharray = RING_C;
    fill.style.strokeDashoffset = RING_C * (1 - clamp(elapsed / total, 0, 1));
  }
  // Прогресс-полоска и «съедено сегодня» в карточке таймера
  const bar = document.getElementById('fhiBar');
  if (bar) bar.style.width = (clamp(elapsed / total, 0, 1) * 100).toFixed(1) + '%';
  const fe = document.getElementById('fhiEaten');
  if (fe) fe.textContent = fmt(STATE.eaten) + ' ккал';
  // Карточка-таймер под кольцом: схема и подсказка
  const chip = document.getElementById('fhiScheme');
  if (chip) chip.textContent = f.scheme;
  const sub = document.getElementById('fhiSub');
  if (sub) {
    if (done) {
      sub.textContent = 'Период голодания завершён — можно есть';
    } else {
      const left = h > 0 ? (h + ' ч ' + m + ' мин') : (m + ' мин');
      sub.textContent = 'До окна еды осталось ' + left;
    }
  }
}
function startDashFasting() {
  if (dashAnim) { cancelAnimationFrame(dashAnim); dashAnim = null; }
  tickDashFasting();
  if (dashFastTimer) clearInterval(dashFastTimer);
  dashFastTimer = setInterval(tickDashFasting, 1000);
}
function stopDashFasting() {
  if (dashFastTimer) { clearInterval(dashFastTimer); dashFastTimer = null; }
}

/* ─── Вода ─── */
function renderWater() {
  const wrap = document.getElementById('glasses');
  if (!wrap) return;
  const goal = STATE.waterGoal;
  const count = Math.min(Math.max(STATE.water, goal), WATER_MAX);
  wrap.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const b = document.createElement('button');
    b.className = 'glass';
    const filled = i < STATE.water;
    if (filled) b.classList.add('full');
    if (i >= goal) b.classList.add('over');
    b.innerHTML = '<svg class="icon"><use href="#i-drop"/></svg>';
    b.onclick = () => setWater(i + 1, b);
    wrap.appendChild(b);
  }
  // Добавляющая кнопка
  if (count < WATER_MAX) {
    const add = document.createElement('button');
    add.className = 'glass';
    add.style.color = 'var(--muted)';
    add.innerHTML = '<svg class="icon"><use href="#i-plus"/></svg>';
    add.onclick = () => openWaterModal();
    wrap.appendChild(add);
  }
  const val = document.getElementById('waterVal');
  if (val) {
    val.innerHTML = STATE.water + ' <small>/ ' + goal + ' стак.</small>';
    val.classList.toggle('done', STATE.water >= goal);
  }
  const fill = document.getElementById('waterFill');
  if (fill) fill.style.height = clamp(STATE.water / goal, 0, 1) * 100 + '%';
  const hint = document.getElementById('waterHint');
  if (hint) {
    if (STATE.water >= goal) hint.textContent = 'Цель выполнена — выпито ' + (STATE.water * GLASS_ML) + ' мл';
    else hint.textContent = 'Осталось ' + (goal - STATE.water) + ' стак. · стакан ' + GLASS_ML + ' мл';
  }
}
function setWater(n, btn) {
  // повторный клик по последнему — убрать
  if (n === STATE.water) n--;
  STATE.water = clamp(n, 0, WATER_MAX);
  renderWater();
  if (btn) {
    const g = document.querySelectorAll('#glasses .glass')[Math.max(STATE.water - 1, 0)];
    if (g) { g.classList.add('pop'); setTimeout(() => g.classList.remove('pop'), 360); }
  }
}

/* ─── Вода: окно добавления ─── */
function addWater(ml) {
  const glasses = Math.max(1, Math.round(ml / GLASS_ML));
  STATE.water = clamp(STATE.water + glasses, 0, WATER_MAX);
  renderWater();
  closeWaterModal();
  toast('+' + ml + ' мл · ' + glasses + ' ' + skPlural(glasses, 'стакан', 'стакана', 'стаканов'));
}
function openWaterModal() {
  if (document.getElementById('waterModal')) return;
  const ov = document.createElement('div');
  ov.className = 'wm-overlay';
  ov.id = 'waterModal';
  ov.onclick = (e) => { if (e.target === ov) closeWaterModal(); };
  ov.innerHTML =
    '<div class="wm-card" role="dialog" aria-label="Добавить воду">' +
      '<div class="wm-head"><span class="wm-title">Сколько воды?</span>' +
      '<button class="wm-x" onclick="closeWaterModal()" aria-label="Закрыть"><svg class="icon sm"><use href="#i-x"/></svg></button></div>' +
      '<div class="wm-note">Стакан по умолчанию — ' + GLASS_ML + ' мл</div>' +
      '<div class="wm-opts">' +
        '<button class="wm-opt" onclick="addWater(250)"><span class="wm-ic"><svg class="icon"><use href="#i-drop"/></svg></span><span class="wm-ot">Стакан<small>250 мл</small></span></button>' +
        '<button class="wm-opt" onclick="addWater(500)"><span class="wm-ic"><svg class="icon"><use href="#i-bottle"/></svg></span><span class="wm-ot">Бутылка<small>500 мл</small></span></button>' +
        '<button class="wm-opt" onclick="addWater(750)"><span class="wm-ic"><svg class="icon big"><use href="#i-bottle-lg"/></svg></span><span class="wm-ot">Большая<small>750 мл</small></span></button>' +
      '</div>' +
      '<div class="wm-custom"><input id="wmMl" type="number" inputmode="numeric" placeholder="Своё число, мл" onkeydown="if(event.key===&quot;Enter&quot;)addCustomWater()"><button class="wm-add" onclick="addCustomWater()">Добавить</button></div>' +
    '</div>';
  const host = document.querySelector('.phone') || document.body;
  host.appendChild(ov);
  requestAnimationFrame(() => ov.classList.add('show'));
  setTimeout(() => { const i = document.getElementById('wmMl'); if (i) i.focus(); }, 60);
}
function closeWaterModal() {
  const ov = document.getElementById('waterModal');
  if (!ov) return;
  ov.classList.remove('show');
  setTimeout(() => ov.remove(), 180);
}
function addCustomWater() {
  const inp = document.getElementById('wmMl');
  const ml = inp ? parseInt(inp.value, 10) : NaN;
  if (!ml || ml < 1) { toast('Введите объём в мл'); return; }
  addWater(clamp(ml, 1, 3000));
}

/* ─── Стрик: серия дней ─── */
function skPlural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}
/* ─── Серия (стрик) ─────────────────────────────────────────
   Раньше streak был статичной цифрой (7) — поэтому «не работал» и всегда
   показывал 7. Теперь считается из реальных данных: сегодня (STATE.eaten) +
   история (HISTORY). День засчитывается, если еда внесена и итог в пределах цели. */
function streakDayKcal(day) {
  return day.meals.reduce((s, m) => s + m.items.reduce((a, it) => a + (it.k || 0), 0), 0);
}
function streakDayMet(kcal) {
  return kcal >= STATE.goal * 0.35 && kcal <= STATE.goal * 1.05;
}
function computeStreak() {
  if (!streakDayMet(STATE.eaten)) return 0;
  let n = 1;
  for (let i = 0; i < HISTORY.length; i++) {
    if (streakDayMet(streakDayKcal(HISTORY[i]))) n++; else break;
  }
  return n;
}
function computeWeekDone() {
  const wd = [false, false, false, false, false, false, false];
  const wdToday = (new Date().getDay() + 6) % 7; // Пн=0 … Вс=6
  for (let i = 0; i <= wdToday; i++) {
    const off = wdToday - i;
    const kcal = off === 0 ? STATE.eaten : (HISTORY[off - 1] ? streakDayKcal(HISTORY[off - 1]) : 0);
    wd[i] = streakDayMet(kcal);
  }
  return wd;
}
function refreshStreak() {
  STATE.streak = computeStreak();
  STATE.weekDone = computeWeekDone();
  if (STATE.streak > STATE.bestStreak) STATE.bestStreak = STATE.streak;
}
function renderStreak() {
  refreshStreak();
  setText('streakVal', STATE.streak);
}
function openStreakModal() {
  if (document.getElementById('streakModal')) return;
  refreshStreak();
  const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const todayIdx = (new Date().getDay() + 6) % 7;
  let cells = '';
  for (let i = 0; i < 7; i++) {
    const done = !!(STATE.weekDone && STATE.weekDone[i]);
    let cls = 'sk-day';
    if (done) cls += ' done';
    if (i === todayIdx) cls += ' today';
    if (i > todayIdx) cls += ' future';
    cells +=
      '<div class="' + cls + '">' +
        '<span class="sk-dn">' + days[i] + '</span>' +
        '<span class="sk-dc">' + (done ? '<svg class="icon"><use href="#i-flame"/></svg>' : '') + '</span>' +
      '</div>';
  }
  let msg;
  if (STATE.streak >= STATE.bestStreak) {
    msg = 'Это твой личный рекорд — так держать!';
  } else {
    const left = STATE.bestStreak - STATE.streak;
    msg = 'Ещё ' + left + ' ' + skPlural(left, 'день', 'дня', 'дней') + ' до личного рекорда!';
  }
  const ov = document.createElement('div');
  ov.className = 'sk-overlay';
  ov.id = 'streakModal';
  ov.onclick = (e) => { if (e.target === ov) closeStreakModal(); };
  ov.innerHTML =
    '<div class="sk-card" role="dialog" aria-label="Твоя серия">' +
      '<button class="wm-x sk-x" onclick="closeStreakModal()" aria-label="Закрыть"><svg class="icon sm"><use href="#i-x"/></svg></button>' +
      '<div class="sk-hero">' +
        '<div class="sk-flame"><svg class="icon"><use href="#i-flame"/></svg></div>' +
        '<div class="sk-count">' + STATE.streak + '</div>' +
        '<div class="sk-count-lbl">' + skPlural(STATE.streak, 'день', 'дня', 'дней') + ' подряд</div>' +
      '</div>' +
      '<div class="sk-week">' + cells + '</div>' +
      '<div class="sk-stats">' +
        '<div class="sk-stat"><b>' + STATE.streak + '</b><small>Текущая</small></div>' +
        '<div class="sk-stat"><b>' + STATE.bestStreak + '</b><small>Рекорд</small></div>' +
        '<div class="sk-stat"><b>' + STATE.streakFreezes + '</b><small>Заморозки</small></div>' +
      '</div>' +
      '<div class="sk-msg">' + msg + '</div>' +
      '<div class="sk-note">Заморозки автоматически сохранят серию, если ты пропустишь день.</div>' +
    '</div>';
  const host = document.querySelector('.phone') || document.body;
  host.appendChild(ov);
  requestAnimationFrame(() => ov.classList.add('show'));
}
function closeStreakModal() {
  const ov = document.getElementById('streakModal');
  if (!ov) return;
  ov.classList.remove('show');
  setTimeout(() => ov.remove(), 180);
}

/* ─── Приёмы пищи: данные → DOM ─── */

/* Съедено = сумма ккал всех позиций во всех приёмах. Единый источник правды. */
function recalcEaten() {
  let k = 0, p = 0, f = 0, c = 0;
  STATE.meals.forEach(m => m.items.forEach(it => {
    k += it.k || 0; p += it.p || 0; f += it.f || 0; c += it.c || 0;
  }));
  STATE.eaten = k;
  STATE.macros = { p: p, f: f, c: c };
}

/* Подпись приёма пищи из фактических позиций (всегда актуальна). */
function mealSub(m) {
  if (!m.items.length) return (m.sub = 'Пока пусто');
  const names = m.items.map(it => it.n);
  return (m.sub = names.slice(0, 2).join(', ') + (names.length > 2 ? ' и ещё ' + (names.length - 2) : ''));
}

/* Найти приём по названию (для добавления из порции/AI/рецептов). */
function mealByName(name) {
  return STATE.meals.find(m => m.name === name) || STATE.meals[0];
}

/* Отрисовать карточки приёмов пищи из STATE.meals. */
function renderMeals() {
  const wrap = document.getElementById('mealsList');
  if (!wrap) return;
  wrap.innerHTML = STATE.meals.map(m => {
    const total = m.items.reduce((s, it) => s + (it.k || 0), 0);
    const inner = m.items.length
      ? m.items.map((it, i) =>
          '<div class="mi"><span class="n">' + esc(it.n) + '</span>' +
          '<span class="g">' + esc(it.q || '') + '</span>' +
          '<span class="kc">' + fmt(it.k) + '</span>' +
          '<button class="del" onclick="delItem(event,\'' + m.key + '\',' + i + ')">' +
          '<svg class="icon xs"><use href="#i-x"/></svg></button></div>'
        ).join('')
      : '<div class="mi empty">' +
        '<svg viewBox="0 0 62 39">' +
          '<circle cx="31" cy="19.5" r="10.5"/>' +
          '<circle cx="31" cy="19.5" r="6.2"/>' +
          '<path d="M12.2 6 V11.5 M16.8 6 V11.5"/>' +
          '<path d="M11.9 11.5 Q14.5 15.6 17.1 11.5"/>' +
          '<path d="M14.5 6 V32.5"/>' +
          '<path d="M49 6 V32.5"/>' +
          '<path d="M49 6 C46.6 6.4 45.7 9.5 45.7 13 C45.7 15.9 47 17.7 49 18"/>' +
        '</svg>' +
        'Добавьте блюдо или сфотографируйте через AI</div>';
    return '<div class="meal' + (m.open ? ' open' : '') + '" data-key="' + m.key + '">' +
      '<div class="meal-head" onclick="toggleMeal(this)">' +
        '<div class="meal-ic ' + m.ic + '"><svg class="icon"><use href="#' + m.icon + '"/></svg></div>' +
        '<div class="info"><div class="name">' + m.name + '</div>' +
        '<div class="sub">' + mealSub(m) + '</div></div>' +
        '<div class="kcal">' + fmt(total) + '</div>' +
        '<button class="meal-add" onclick="event.stopPropagation();addToMeal(\'' + m.key + '\')">' +
        '<svg class="icon sm"><use href="#i-plus"/></svg></button>' +
      '</div>' +
      '<div class="meal-items"><div class="mi-wrap"><div class="mi-wrap-inner">' +
        inner +
      '</div></div></div>' +
    '</div>';
  }).join('');
}

/* Кнопка «+» приёма: запоминаем целевой приём и открываем экран добавления. */
function addToMeal(key) {
  const m = STATE.meals.find(x => x.key === key);
  if (m) curMeal = m.name;
  go('add');
}

/* Удаление позиции из приёма с анимацией. */
function delItem(ev, key, i) {
  ev.stopPropagation();
  const m = STATE.meals.find(x => x.key === key);
  if (!m || !m.items[i]) return;
  const item = m.items[i]; // захватываем ссылку — индекс может сдвинуться при быстрых тапах
  const row = ev.currentTarget.closest('.mi');
  const commit = () => {
    const idx = m.items.indexOf(item);
    if (idx >= 0) m.items.splice(idx, 1);
    const becameEmpty = m.items.length === 0;
    startDash();
    // Плавно «раскрываем» пустое состояние, чтобы карточка не дёргалась
    // после схлопывания последней позиции.
    if (becameEmpty) {
      const empty = document.querySelector('.meal[data-key="' + m.key + '"] .mi.empty');
      if (empty && typeof empty.animate === 'function') {
        const eh = empty.offsetHeight;
        empty.style.overflow = 'hidden';
        const anim = empty.animate(
          [
            { height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px' },
            { height: eh + 'px', opacity: 1, paddingTop: '16px', paddingBottom: '14px' }
          ],
          { duration: 280, easing: 'cubic-bezier(.4, 0, .2, 1)' }
        );
        anim.onfinish = () => { empty.style.overflow = ''; };
      }
    }
    toast('Удалено: ' + item.n);
  };
  if (row && typeof row.animate === 'function') {
    const h = row.offsetHeight; // фиксируем текущую высоту для плавн��го схлопывания
    row.style.overflow = 'hidden';
    row.style.willChange = 'height, opacity, transform';
    // Одновременно: продукт уезжает и гаснет, а высота/отступы сжимаются до нуля.
    row.animate(
      [
        { opacity: 1, transform: 'translateX(0)', height: h + 'px', paddingTop: '11px', paddingBottom: '11px', borderBottomWidth: '1px' },
        { opacity: 0, transform: 'translateX(28px)', height: '0px', paddingTop: '0px', paddingBottom: '0px', borderBottomWidth: '0px' }
      ],
      { duration: 320, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' }
    ).onfinish = commit;
  } else {
    commit();
  }
}

/* ─── Раскрытие приёмов пищи ─── */
function toggleMeal(el) {
  const meal = el.closest('.meal');
  if (!meal) return;
  meal.classList.toggle('open');
  const m = STATE.meals.find(x => x.key === meal.dataset.key);
  if (m) m.open = meal.classList.contains('open');
}
