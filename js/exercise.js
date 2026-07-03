/* ══════════════════════════════════════════════════════
   Chrysalis — exercise.js
   Учёт активности: сожжённые калории возвращаются в бюджет дня.
   Было в Lose It / MyFitnessPal / Fitia — теперь и в Chrysalis.
   ══════════════════════════════════════════════════════ */

let exType = 0;
let exMin = 30;

function renderExercise() {
  const grid = document.getElementById('exGrid');
  if (grid) grid.innerHTML = ACTIVITIES.map((a, i) =>
    '<button class="ex-type ' + (i === exType ? 'on' : '') + '" onclick="pickActivity(' + i + ',this)">' +
    '<svg class="icon"><use href="#' + a.ic + '"/></svg><b>' + a.n + '</b>' +
    '<span class="ex-kpm">~' + a.kpm + ' ккал/мин</span></button>'
  ).join('');
  const r = document.getElementById('exRange');
  if (r) { r.value = exMin; r.style.setProperty('--p', clamp(exMin / 120, 0, 1) * 100 + '%'); }
  exMarkPreset();
  updateExercise();
  renderExLog();
}
function pickActivity(i, btn) {
  exType = i;
  $$('#exGrid .ex-type').forEach(b => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
  updateExercise();
}
function onExRange(v) {
  exMin = +v;
  const r = document.getElementById('exRange');
  if (r) r.style.setProperty('--p', clamp(exMin / 120, 0, 1) * 100 + '%');
  exMarkPreset();
  updateExercise();
}
/* Быстрые пресеты длительности */
function exPreset(v) {
  exMin = v;
  const r = document.getElementById('exRange');
  if (r) { r.value = v; r.style.setProperty('--p', clamp(v / 120, 0, 1) * 100 + '%'); }
  exMarkPreset();
  updateExercise();
}
function exMarkPreset() {
  $$('#exPresets button').forEach(b => {
    b.classList.toggle('on', parseInt(b.textContent, 10) === exMin);
  });
}
function exKcal() { return Math.round(ACTIVITIES[exType].kpm * exMin); }
function updateExercise() {
  setText('exKcal', fmt(exKcal()));
  setText('exMinLbl', exMin + ' мин · ' + ACTIVITIES[exType].n);
}
function logExercise() {
  const a = ACTIVITIES[exType];
  const kcal = exKcal();
  STATE.exerciseLog.unshift({ n: a.n, ic: a.ic, min: exMin, kcal: kcal });
  STATE.burned += kcal;
  // Накопительный счётчик для бейджа «Спортсмен» (переживает смену дня)
  STATE.workoutsTotal = (STATE.workoutsTotal || 0) + 1;
  toast(a.n + ' · ' + exMin + ' мин → +' + kcal + ' ккал к бюджету');
  renderExLog();
  go('dash');
}
function renderExLog() {
  const wrap = document.getElementById('exLog');
  if (!wrap) return;
  if (!STATE.exerciseLog.length) {
    wrap.innerHTML = '<p class="hint" style="text-align:center;padding:8px 0">Сегодня тренировок ещё нет</p>';
    return;
  }
  wrap.innerHTML = STATE.exerciseLog.map(e =>
    '<div class="ex-log-row"><div class="el-ic"><svg class="icon sm"><use href="#' + e.ic + '"/></svg></div>' +
    '<div class="el-n">' + esc(e.n) + ' <span class="el-d">· ' + e.min + ' мин</span></div>' +
    '<div class="el-k">−' + e.kcal + ' ккал</div></div>'
  ).join('');
}
