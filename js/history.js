/* ══════════════════════════════════════════════════════
   Chrysalis — history.js
   История питания по дням: список прошедших дней и подробности дня.
   Использует HISTORY (data.js), skPlural (diary.js), fmt/setText/clamp (core.js).
   ══════════════════════════════════════════════════════ */

let curDayIdx = 0;

/* Подпись даты для дня, который был N дней назад. */
function historyDateLabel(offset) {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  const days = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  const months = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  let rel;
  if (offset === 1) rel = 'Вчера';
  else if (offset === 2) rel = 'Позавчера';
  else { const w = days[d.getDay()]; rel = w[0].toUpperCase() + w.slice(1); }
  return { rel, full: d.getDate() + ' ' + months[d.getMonth()] };
}

/* Итоги дня: суммируем ккал и БЖУ по всем позициям всех приёмов пищи. */
function dayTotals(day) {
  let k = 0, p = 0, f = 0, c = 0, items = 0;
  day.meals.forEach(m => m.items.forEach(it => {
    k += it.k || 0; p += it.p || 0; f += it.f || 0; c += it.c || 0; items++;
  }));
  return { k, p, f, c, items, meals: day.meals.filter(m => m.items.length).length };
}

/* Список дней: вчера, позавчера и дальше в прошлое. */
function renderHistory() {
  const wrap = document.getElementById('historyList');
  if (!wrap) return;
  if (!HISTORY.length) {
    wrap.innerHTML = '<div class="empty-state"><svg class="icon"><use href="#i-clock"/></svg>' +
      '<p>Пока пусто.<br>Прошлые дни будут появляться здесь по мере ведения дневника.</p></div>';
    return;
  }
  wrap.innerHTML = HISTORY.map((day, i) => {
    const t = dayTotals(day);
    const lbl = historyDateLabel(day.offset);
    return '<button class="hist-day" onclick="openDay(' + i + ')">' +
      '<div class="hd-main">' +
        '<div class="hd-date">' + lbl.rel + ' <span class="hd-dim">\u00b7 ' + lbl.full + '</span></div>' +
        '<div class="hd-sub">' + t.meals + ' ' + skPlural(t.meals, 'приём', 'приёма', 'приёмов') +
          ' \u00b7 ' + t.items + ' ' + skPlural(t.items, 'продукт', 'продукта', 'продуктов') + '</div>' +
        '<div class="hist-macros"><span>Б <b>' + Math.round(t.p) + '</b></span>' +
          '<span>Ж <b>' + Math.round(t.f) + '</b></span>' +
          '<span>У <b>' + Math.round(t.c) + '</b></span></div>' +
      '</div>' +
      '<div class="hd-kcal"><b>' + fmt(t.k) + '</b><small>ккал</small></div>' +
      '<svg class="icon hd-chev"><use href="#i-chev-r"/></svg>' +
    '</button>';
  }).join('');
}

function openDay(i) {
  curDayIdx = i;
  go('day');
}

/* Листание дней кнопками сверху: dir = +1 «Раньше» (старее), -1 «Позже» (новее).
   Контент дня переключается со скользящей анимацией, как листание экранов телефона. */
let dayNavLast = 0;
function switchDay(dir) {
  const ni = curDayIdx + dir;
  if (ni < 0 || ni >= HISTORY.length) return;
  curDayIdx = ni;
  // При быстрых кликах переключаем мгновенно, без рестарта анимации — иначе дёргается.
  const now = Date.now();
  renderDay(now - dayNavLast < 340 ? 0 : dir);
  dayNavLast = now;
}

/* Подробности конкретного дня: итоги + БЖУ + приёмы пищи с продуктами. */
function renderDay(animDir) {
  const day = HISTORY[curDayIdx];
  if (!day) return;
  const t = dayTotals(day);
  const lbl = historyDateLabel(day.offset);
  setText('dayTitle', lbl.rel + ' \u00b7 ' + lbl.full);
  const body = document.getElementById('dayBody');
  if (!body) return;

  const macroBar = (name, val, goal, color) => {
    const pct = clamp(val / goal, 0, 1) * 100;
    return '<div class="macro"><div class="m-head"><span class="m-name">' + name + '</span>' +
      '<span class="m-val">' + Math.round(val) + ' \u0433</span></div>' +
      '<div class="bar"><i style="--w:' + pct.toFixed(0) + '%;background:' + color + '"></i></div></div>';
  };

  let html = '<div class="day-summary">' +
      '<div class="ds-kcal"><b>' + fmt(t.k) + '</b><small>ккал за день</small></div>' +
      '<div class="ds-macros">' +
        macroBar('Белки', t.p, STATE.macroGoal.p, 'var(--clay)') +
        macroBar('Жиры', t.f, STATE.macroGoal.f, 'var(--ochre)') +
        macroBar('Углеводы', t.c, STATE.macroGoal.c, 'var(--sage)') +
      '</div>' +
    '</div>';

  html += day.meals.map(m => {
    if (!m.items.length) return '';
    const mt = m.items.reduce((s, it) => s + (it.k || 0), 0);
    const items = m.items.map(it =>
      '<div class="day-mi"><span class="n">' + esc(it.n) + '</span>' +
      '<span class="g">' + esc(it.q || '') + '</span>' +
      '<span class="kc">' + fmt(it.k) + '</span></div>'
    ).join('');
    return '<div class="day-meal">' +
        '<div class="dm-head"><div class="dm-ic"><svg class="icon"><use href="#' + (m.icon || 'i-utensils') + '"/></svg></div>' +
        '<div class="dm-name">' + m.name + '</div>' +
        '<div class="dm-kcal">' + fmt(mt) + ' \u043a\u043a\u0430\u043b</div></div>' +
        '<div class="dm-items">' + items + '</div>' +
      '</div>';
  }).join('');

  body.innerHTML = html;

  // Состояние кнопок листания: «Раньше» = старее (idx+1), «Позже» = новее (idx-1)
  const prevBtn = document.getElementById('dayPrevBtn');
  const nextBtn = document.getElementById('dayNextBtn');
  if (prevBtn) prevBtn.classList.toggle('is-off', curDayIdx >= HISTORY.length - 1);
  if (nextBtn) nextBtn.classList.toggle('is-off', curDayIdx <= 0);

  // Анимация листания: новый день въезжает справа («Раньше») или слева («Позже»).
  body.classList.remove('day-in-l', 'day-in-r');
  if (animDir) {
    void body.offsetWidth; // перезапуск CSS-анимации
    body.classList.add(animDir > 0 ? 'day-in-r' : 'day-in-l');
  }
}
