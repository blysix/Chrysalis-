/* ══════════════════════════════════════════════════════
   Chrysalis — onboarding.js
   Мастер настройки цели: расчёт нормы калорий (Mifflin-St Jeor) и БЖУ.
   Этого экрана не было в v7 — все конкуренты (YAZIO, Lifesum, Lose It) начинают с него.
   ══════════════════════════════════════════════════════ */

const onbData = { goal: 'lose', sex: 'male', age: 28, height: 178, weight: 78, act: 1.375 };
let onbStep = 0;
const ONB_STEPS = 4;

function startOnboarding() {
  const o = document.getElementById('onb');
  if (!o) { if (typeof startDash === 'function') startDash(); return; }
  o.classList.remove('hidden');
  // Рост из профиля — чтобы «Пересчитать норму» не сбрасывал его на значение по умолчанию
  if (STATE.heightCm) { const h = $('#onbHeight'); if (h) h.value = STATE.heightCm; }
  onbStep = 0;
  showOnbStep();
}

function showOnbStep() {
  // Текущий шаг — в data-атрибут контейнера: CSS компактит вёрстку шага «О себе»,
  // чтобы кнопка «Далее» помещалась без скролла.
  const onbEl = document.getElementById('onb');
  if (onbEl) onbEl.dataset.step = String(onbStep);
  $$('.onb-step').forEach((el, i) => el.classList.toggle('active', i === onbStep));
  $$('.onb-prog i').forEach((el, i) => el.classList.toggle('on', i <= onbStep));
  if (onbStep === ONB_STEPS - 1) computeOnb();
  if (typeof updateRing === 'function') updateRing();
}

function onbNext() {
  // считаем ввод с шага «о себе»
  if (onbStep === 1) {
    onbData.age = clamp(+($('#onbAge').value) || 28, 10, 99);
    onbData.height = clamp(+($('#onbHeight').value) || 178, 120, 230);
    onbData.weight = clamp(+($('#onbWeight').value) || 78, 30, 250);
  }
  if (onbStep < ONB_STEPS - 1) { onbStep++; showOnbStep(); }
}
function onbPrev() { if (onbStep > 0) { onbStep--; showOnbStep(); } }

function onbPick(group, val, btn) {
  onbData[group] = (group === 'act') ? +val : val;
  const wrap = btn.closest('.choice') || btn.closest('.seg-row');
  if (wrap) wrap.querySelectorAll('button').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  if (typeof updateRing === 'function') updateRing();
}

/* Расчёт BMR/TDEE (формула Миффлина–Сан Жеора) */
function computeOnb() {
  const { sex, age, height, weight, act, goal } = onbData;
  let bmr = 10 * weight + 6.25 * height - 5 * age + (sex === 'male' ? 5 : -161);
  let tdee = bmr * act;
  const adjust = goal === 'lose' ? -400 : goal === 'gain' ? 300 : 0;
  let kcal = Math.round((tdee + adjust) / 10) * 10;
  kcal = clamp(kcal, 1200, 4000);
  // БЖУ: белок 30%, жир 30%, углеводы 40%
  const p = Math.round(kcal * 0.30 / 4);
  const f = Math.round(kcal * 0.30 / 9);
  const c = Math.round(kcal * 0.40 / 4);
  onbData._result = { kcal, p, f, c };
  setText('onbKcal', fmt(kcal));
  setText('onbP', p); setText('onbF', f); setText('onbC', c);
  const goalTxt = goal === 'lose' ? 'для плавного снижения веса' : goal === 'gain' ? 'для набора массы' : 'для поддержания веса';
  setText('onbResultCap', goalTxt);
}

function finishOnboarding() {
  const r = onbData._result || { kcal: 2000, p: 150, f: 67, c: 200 };
  STATE.goal = r.kcal;
  STATE.macroGoal = { p: r.p, f: r.f, c: r.c };
  STATE.heightCm = onbData.height; // рост из мастера — в профиль (для ИМТ)
  STATE.onboarded = true;
  applyGoalsToProfile();
  closeOnboarding();
  if (typeof startDash === 'function') startDash();
  toast('Цель: ' + fmt(r.kcal) + ' ккал в день');
}

function skipOnboarding() {
  STATE.onboarded = true;
  closeOnboarding();
  if (typeof startDash === 'function') startDash();
}

function closeOnboarding() {
  const o = document.getElementById('onb');
  if (o) o.classList.add('hidden');
}

/* Перенос рассчитанных целей в экран профиля */
function applyGoalsToProfile() {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  set('goalKcal', STATE.goal);
  set('goalP', STATE.macroGoal.p);
  set('goalF', STATE.macroGoal.f);
  set('goalC', STATE.macroGoal.c);
  set('goalWater', STATE.waterGoal);
  set('goalHeight', STATE.heightCm || '');
  if (typeof renderWeekGoals === 'function') renderWeekGoals();
}

/* ══ Живое кольцо калорий — реакция на выбор + заполнение по шагам ══ */
function updateRing() {
  const arc = document.getElementById('onbRingArc');
  const center = document.getElementById('onbRingCenter');
  const onb = document.getElementById('onb');
  if (!arc || !center) return;
  const GOAL_COLOR = { lose: '#CC785C', maintain: '#629A90', gain: '#D9A05B' };
  const color = GOAL_COLOR[onbData.goal] || '#CC785C';
  if (onb) onb.style.setProperty('--onb-live', color);
  arc.style.stroke = color;
  center.style.color = color;
  const C = 2 * Math.PI * 52;
  arc.style.strokeDasharray = C;
  arc.style.strokeDashoffset = C * (1 - (onbStep + 1) / ONB_STEPS);
  if (onbStep === ONB_STEPS - 1) {
    const kcal = (onbData._result && onbData._result.kcal) || 2000;
    animateRingNumber(kcal);
    return;
  }
  const GOAL_ICON = { lose: 'i-flame', maintain: 'i-target', gain: 'i-dumbbell' };
  const ACT_ICON = { '1.2': 'i-chair', '1.375': 'i-footprints', '1.55': 'i-activity', '1.725': 'i-flame' };
  let href = 'i-leaf', cap = '';
  if (onbStep === 0) { href = GOAL_ICON[onbData.goal] || 'i-target'; cap = 'Цель'; }
  else if (onbStep === 1) { href = onbData.sex === 'female' ? 'i-female' : 'i-male'; cap = 'О вас'; }
  else if (onbStep === 2) { href = ACT_ICON[String(onbData.act)] || 'i-activity'; cap = 'Активность'; }
  center.innerHTML = '<svg class="icon onb-ring-ic"><use href="#' + href + '"/></svg><span class="onb-ring-cap">' + cap + '</span>';
}

function animateRingNumber(target) {
  const center = document.getElementById('onbRingCenter');
  if (!center) return;
  center.innerHTML = '<div class="onb-ring-num"><b id="onbRingKcal">0</b><span>ккал/день</span></div>';
  const el = document.getElementById('onbRingKcal');
  if (!el) return;
  const dur = 900; let start = null;
  function tick(t) {
    if (!start) start = t;
    const p = Math.min((t - start) / dur, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    const v = Math.round(target * eased / 10) * 10;
    el.textContent = (typeof fmt === 'function') ? fmt(v) : v;
    if (p < 1) requestAnimationFrame(tick);
    else el.textContent = (typeof fmt === 'function') ? fmt(target) : target;
  }
  requestAnimationFrame(tick);
}
