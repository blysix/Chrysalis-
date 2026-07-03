/* ══════════════════════════════════════════════════════
   KcalBot — stats.js
   Статистика v2: график и метрики считаются из реальных данных:
   сегодня — из дневника (STATE), прошлые дни — из истории (HISTORY).
   Плюс экран достижений.
   ════════════════════════════════════════════════════ */

let curPeriod = 'week';
const STAT_WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

/* Ккал за день: off=0 — сегодня (дневник), дальше — история. null = нет данных. */
function statDayKcal(off) {
  if (off === 0) return Math.round(STATE.eaten);
  const day = typeof HISTORY !== 'undefined' && HISTORY.find(x => x.offset === off);
  if (!day) return null;
  return Math.round(day.meals.reduce((s, m) => s + m.items.reduce((a, it) => a + (it.k || 0), 0), 0));
}

/* БЖУ за день — та же логика. */
function statDayMacros(off) {
  if (off === 0) return { p: STATE.macros.p, f: STATE.macros.f, c: STATE.macros.c };
  const day = typeof HISTORY !== 'undefined' && HISTORY.find(x => x.offset === off);
  if (!day) return null;
  let p = 0, f = 0, c = 0;
  day.meals.forEach(m => m.items.forEach(it => { p += it.p || 0; f += it.f || 0; c += it.c || 0; }));
  return { p, f, c };
}

function statSeries(period) {
  const n = period === 'month' ? 30 : 7;
  const out = [];
  for (let off = n - 1; off >= 0; off--) {
    const d = new Date();
    d.setDate(d.getDate() - off);
    const lbl = period === 'month'
      ? (d.getDate() % 5 === 0 || off === 0 ? String(d.getDate()) : '')
      : STAT_WD[d.getDay()];
    out.push({ off, k: statDayKcal(off), d: lbl });
  }
  return out;
}

function statBarLabel(k) {
  return k >= 1000 ? (k / 1000).toFixed(1).replace('.', ',') + 'к' : String(k);
}

function renderStats() {
  const data = statSeries(curPeriod);
  const goal = STATE.goal;
  const known = data.filter(x => x.k !== null);
  const max = Math.max(goal, ...known.map(x => x.k), 1) * 1.12;
  const wrap = document.getElementById('kbars');
  if (wrap) {
    wrap.classList.toggle('month', curPeriod === 'month');
    wrap.innerHTML = '<div class="goal-line" style="bottom:' + (goal / max * 100).toFixed(1) + '%"></div>' +
      data.map(x => {
        if (x.k === null) return '<div class="kbar empty"><i style="--h:3%"></i><span>' + x.d + '</span></div>';
        const cls = (x.k > goal * 1.05 ? ' over' : '') + (x.off === 0 ? ' today' : '');
        const lbl = curPeriod === 'week' ? '<b>' + statBarLabel(x.k) + '</b>' : '';
        return '<div class="kbar' + cls + '">' + lbl +
          '<i style="--h:' + Math.max(x.k / max * 100, 2).toFixed(1) + '%"></i>' +
          '<span>' + x.d + '</span></div>';
      }).join('');
  }
  // Герой-плитки
  const avg = known.length ? Math.round(known.reduce((s, x) => s + x.k, 0) / known.length) : 0;
  setText('statAvg', fmt(avg));
  setText('statGoal', fmt(goal));
  const hit = known.filter(x => x.k > 0 && x.k <= goal * 1.05).length;
  setText('statHit', hit);
  setText('statHitCap', 'из ' + known.length + ' дней в цели');
  if (typeof refreshStreak === 'function') refreshStreak();
  setText('statStreak', STATE.streak);
  // Инсайт
  const ins = document.getElementById('statInsight');
  if (ins) {
    const diff = avg - goal;
    if (!known.length) ins.textContent = 'Заполняйте дневник — статистика появится сама.';
    else if (diff <= -150) ins.textContent = 'В среднем на ' + fmt(-diff) + ' ккал ниже цели — уверенный темп к снижению веса.';
    else if (diff <= 0) ins.textContent = 'Вы в цели: в среднем на ' + fmt(-diff) + ' ккал ниже нормы. Так держать!';
    else ins.textContent = 'В среднем на ' + fmt(diff) + ' ккал выше цели — попробуйте чуть уменьшить порции.';
  }
  renderStatMacros();
}

/* Средние БЖУ за период против целей. */
function renderStatMacros() {
  const box = document.getElementById('statMacros');
  if (!box) return;
  const n = curPeriod === 'month' ? 30 : 7;
  let p = 0, f = 0, c = 0, cnt = 0;
  for (let off = 0; off < n; off++) {
    const m = statDayMacros(off);
    if (m && (m.p || m.f || m.c)) { p += m.p; f += m.f; c += m.c; cnt++; }
  }
  if (!cnt) { box.innerHTML = '<p class="hint">Пока нет данных — добавьте еду в дневник.</p>'; return; }
  const row = (name, val, goal, color) => {
    const pct = clamp(val / (goal || 1), 0, 1) * 100;
    return '<div class="macro"><div class="m-head"><span class="m-name">' + name + '</span>' +
      '<span class="m-val"><b>' + Math.round(val) + '</b> / ' + goal + ' г</span></div>' +
      '<div class="bar"><i style="--w:' + pct.toFixed(0) + '%;background:' + color + '"></i></div></div>';
  };
  box.innerHTML =
    row('Белки', p / cnt, STATE.macroGoal.p, 'var(--clay)') +
    row('Жиры', f / cnt, STATE.macroGoal.f, 'var(--ochre)') +
    row('Углеводы', c / cnt, STATE.macroGoal.c, 'var(--sage)');
}

function setPeriod(p, btn) {
  curPeriod = p;
  $$('#s-stats .seg button').forEach(b => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
  renderStats();
}

/* ─── Достижения ─── */
const SCORE_C = universe => 251.2; // 2 * PI * 40
function renderAchievements() {
  // Дневной балл — простая эвристика по целям дня
  const calScore = clamp(1 - Math.abs(STATE.goal - STATE.eaten) / STATE.goal, 0, 1);
  const waterScore = clamp(STATE.water / STATE.waterGoal, 0, 1);
  const sportScore = STATE.burned > 0 ? 1 : 0.4;
  const score = Math.round((calScore * 0.5 + waterScore * 0.3 + sportScore * 0.2) * 100);
  const ring = document.querySelector('#s-achievements .score-ring .fill');
  const C = 251.2;
  if (ring) {
    ring.style.strokeDasharray = C;
    ring.style.strokeDashoffset = C;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      ring.style.strokeDashoffset = C * (1 - score / 100);
    }));
  }
  setText('scoreNum', score);
  const sd = document.getElementById('scoreDesc');
  if (sd) {
    if (score >= 80) sd.textContent = 'Отличный день! Баланс калорий, воды и активности почти идеален.';
    else if (score >= 60) sd.textContent = 'Хороший день. Добавьте воды или немного активности.';
    else sd.textContent = 'Есть куда расти — начните с стакана воды и прогулки.';
  }
  const grid = document.getElementById('badgeGrid');
  if (grid) grid.innerHTML = BADGES.map(b =>
    '<div class="badge ' + (b.earned ? 'earned' : 'locked') + '">' +
    '<div class="b-ic"><svg class="icon"><use href="#' + b.ic + '"/></svg></div>' +
    '<div class="b-n">' + b.n + '</div><div class="b-d">' + b.d + '</div></div>'
  ).join('');
  const earned = BADGES.filter(b => b.earned).length;
  setText('badgeCount', earned + ' из ' + BADGES.length);
}
