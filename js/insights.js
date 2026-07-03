/* ══════════════════════════════════════════════════
   Chrysalis — insights.js
   Итоги недели, адаптивная цель калорий (по динамике веса и питания),
   челленджи и экспорт данных в CSV.
   ══════════════════════════════════════════════════ */

function insDayLabel(off) {
  const d = new Date();
  d.setDate(d.getDate() - off);
  return ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][d.getDay()];
}
function insDaysAgo(dateStr) {
  const t = new Date(dateStr + 'T12:00:00').getTime();
  return Math.round((Date.now() - t) / 86400000);
}

/* ── Итоги недели ── */
function renderWeekReview() {
  const el = document.getElementById('weekReview');
  if (!el) return;
  const goal = STATE.goal;
  const days = [];
  for (let off = 6; off >= 0; off--) {
    const k = statDayKcal(off);
    if (k !== null && k > 0) days.push({ off: off, k: k });
  }
  const avg = days.length ? Math.round(days.reduce((s, x) => s + x.k, 0) / days.length) : 0;
  const hit = days.filter(x => x.k <= goal * 1.05).length;
  const best = days.length ? days.reduce((a, b) => (Math.abs(a.k - goal) <= Math.abs(b.k - goal) ? a : b)) : null;
  const log = (Array.isArray(STATE.weightLog) ? STATE.weightLog : []).slice().sort((a, b) => (a.d < b.d ? -1 : 1));
  const week = log.filter(x => insDaysAgo(x.d) <= 7);
  let wTxt = '—', wCls = '';
  if (week.length >= 2) {
    const dw = Math.round((week[week.length - 1].w - week[0].w) * 10) / 10;
    wTxt = (dw > 0 ? '+' : '') + String(dw).replace('.', ',');
    wCls = dw < 0 ? ' class="down"' : dw > 0 ? ' class="up"' : '';
  }
  const a = adaptiveSuggestion();
  const adapt = a
    ? '<div class="wr-adapt"><div class="wa-txt">Адаптивная цель: расход ~' + fmt(a.tdee) +
      ' ккал/день, рекомендуем <b>' + fmt(a.target) + ' ккал</b></div>' +
      '<button class="wr-apply" onclick="applyAdaptiveGoal(' + a.target + ')">Применить</button></div>'
    : '';
  el.innerHTML =
    '<div class="ch-head"><div class="ch-title">Итоги недели</div></div>' +
    '<div class="wr-grid">' +
      '<div class="wr-tile"><b>' + fmt(avg) + '</b><span>ккал в среднем</span></div>' +
      '<div class="wr-tile"><b>' + hit + '<small>/ 7</small></b><span>дней в цели</span></div>' +
      '<div class="wr-tile"><b' + wCls + '>' + wTxt + (wTxt !== '—' ? '<small>кг</small>' : '') + '</b><span>вес за неделю</span></div>' +
      '<div class="wr-tile"><b>' + (best ? insDayLabel(best.off) : '—') + '</b><span>лучший день</span></div>' +
    '</div>' + adapt;
}

/* ── Адаптивная цель: TDEE = среднее питание − вклад изменения веса (7700 ккал/кг).
   Нужно ≥5 дней дневника за 2 недели и ≥2 взвешиваний с интервалом ≥5 дней. */
function adaptiveSuggestion() {
  const intake = [];
  for (let off = 1; off <= 14; off++) {
    const k = statDayKcal(off);
    if (k !== null && k > 300) intake.push(k);
  }
  if (intake.length < 5) return null;
  const avg = intake.reduce((a, b) => a + b, 0) / intake.length;
  const log = (Array.isArray(STATE.weightLog) ? STATE.weightLog : []).slice()
    .sort((a, b) => (a.d < b.d ? -1 : 1))
    .filter(x => insDaysAgo(x.d) <= 21);
  if (log.length < 2) return null;
  const span = insDaysAgo(log[0].d) - insDaysAgo(log[log.length - 1].d);
  if (span < 5) return null;
  const dKg = log[log.length - 1].w - log[0].w;
  const tdee = avg - dKg * 7700 / span;
  if (!isFinite(tdee) || tdee < 900 || tdee > 6000) return null;
  const losing = dKg < 0 || STATE.goal < tdee - 100;
  const gaining = dKg > 0 && STATE.goal > tdee + 100;
  let target = losing ? tdee - 550 : gaining ? tdee + 400 : tdee;
  target = Math.max(1200, Math.round(target / 10) * 10);
  if (Math.abs(target - STATE.goal) < 40) return null;
  return { target: target, tdee: Math.round(tdee), dKg: dKg };
}
function applyAdaptiveGoal(n) {
  STATE.goal = n;
  const inp = document.getElementById('goalKcal');
  if (inp) inp.value = n;
  saveAppState();
  toast('Цель обновлена: ' + fmt(n) + ' ккал в день');
  renderStats();
}

/* ── Челленджи: серии считаются из дневника и истории ── */
function chMealsCount(off) {
  if (off === 0) return STATE.meals.filter(m => m.items.length).length;
  const day = typeof HISTORY !== 'undefined' && HISTORY.find(x => x.offset === off);
  return day ? day.meals.filter(m => m.items.length).length : 0;
}
function chStreak(pred) {
  let c = 0;
  let off = pred(0) ? 0 : 1;
  for (; off < 60; off++) {
    if (pred(off)) c++;
    else break;
  }
  return c;
}
function chList() {
  return [
    { n: 'Белок в цели', d: '≥90% нормы белка', N: 5,
      pred: off => { const m = statDayMacros(off); return !!m && m.p >= STATE.macroGoal.p * 0.9; } },
    { n: 'Без перебора', d: 'калории не выше цели', N: 7,
      pred: off => { const k = statDayKcal(off); return k !== null && k > 0 && k <= STATE.goal * 1.05; } },
    { n: 'Полный дневник', d: 'минимум 3 приёма', N: 7,
      pred: off => chMealsCount(off) >= 3 },
  ];
}
function renderChallenges() {
  const el = document.getElementById('challengeCard');
  if (!el) return;
  el.innerHTML = '<div class="ch-head"><div class="ch-title">Челленджи</div></div>' +
    chList().map(ch => {
      const s = Math.min(chStreak(ch.pred), ch.N);
      const done = s >= ch.N;
      return '<div class="chal-row' + (done ? ' done' : '') + '">' +
        '<div class="chal-top"><b>' + ch.n + '</b><span>' + ch.d + '</span>' +
        '<span class="chal-n">' + (done ? '<svg class="icon"><use href="#i-check"/></svg>' : '') + s + ' / ' + ch.N + '</span></div>' +
        '<div class="chal-bar"><i style="width:' + Math.round(s / ch.N * 100) + '%"></i></div>' +
      '</div>';
    }).join('');
}

/* ── Экспорт дневника и веса в CSV ── */
function exportData() {
  const rows = [['Дата', 'Приём', 'Продукт', 'Количество', 'Ккал', 'Белки', 'Жиры', 'Углеводы']];
  const dkey = off => {
    const d = new Date();
    d.setDate(d.getDate() - off);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const r1 = v => Math.round((v || 0) * 10) / 10;
  const pushDay = (off, meals) => meals.forEach(m => m.items.forEach(it =>
    rows.push([dkey(off), m.name, it.n, it.q || '', Math.round(it.k || 0), r1(it.p), r1(it.f), r1(it.c)])));
  pushDay(0, STATE.meals);
  if (typeof HISTORY !== 'undefined') HISTORY.forEach(d => pushDay(d.offset, d.meals));
  const log = Array.isArray(STATE.weightLog) ? STATE.weightLog.slice().sort((a, b) => (a.d < b.d ? -1 : 1)) : [];
  if (log.length) {
    rows.push([]);
    rows.push(['Дата', 'Вес, кг']);
    log.forEach(x => rows.push([x.d, String(x.w).replace('.', ',')]));
  }
  const csv = '\uFEFF' + rows.map(r => r.map(v => {
    v = v === null || v === undefined ? '' : String(v);
    return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }).join(';')).join('\r\n');
  try {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'kcalbot-export.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast('Экспорт готов: kcalbot-export.csv');
  } catch (e) {
    try { navigator.clipboard.writeText(csv); toast('Данные скопированы в буфер'); }
    catch (e2) { toast('Не удалось экспортировать'); }
  }
}

/* Статистика теперь рисует и новые карточки */
if (typeof renderStats === 'function') {
  const _renderStatsBase = renderStats;
  renderStats = function () {
    _renderStatsBase();
    renderWeekReview();
    renderChallenges();
  };
}
