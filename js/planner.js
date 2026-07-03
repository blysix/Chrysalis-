/* ══════════════════════════════════════════════════
   Chrysalis — planner.js
   План на завтра: блюда выбираются заранее (рецепты или повтор дня),
   а утром добавляются в дневник одной кнопкой. Хранится в STATE.plan.
   ══════════════════════════════════════════════════ */

function planDateKey(offset) {
  const d = new Date();
  d.setDate(d.getDate() + (offset || 0));
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function getPlan() {
  if (!STATE.plan || typeof STATE.plan !== 'object') STATE.plan = { date: null, items: [] };
  if (!Array.isArray(STATE.plan.items)) STATE.plan.items = [];
  return STATE.plan;
}
function planKcal(items) { return Math.round(items.reduce((s, x) => s + (x.k || 0), 0)); }
function planTagMeal(tag) { return { 'Завтрак': 'b', 'Обед': 'l', 'Ужин': 'd' }[tag] || 's'; }
function planEsc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

/* Карточка на дашборде: баннер «план готов» или кнопка планирования */
function renderPlan() {
  const el = document.getElementById('planCard');
  if (!el) return;
  const p = getPlan();
  if (p.date === planDateKey(0) && p.items.length) {
    el.innerHTML =
      '<div class="plan-banner"><div class="pb-info"><b>План на сегодня готов</b>' +
      '<span>' + p.items.length + ' ' + skPlural(p.items.length, 'блюдо', 'блюда', 'блюд') + ' · ' + fmt(planKcal(p.items)) + ' ккал</span></div>' +
      '<button class="pb-apply" onclick="applyPlan()">В дневник</button></div>';
  } else {
    const tomorrow = p.date === planDateKey(1) && p.items.length;
    el.innerHTML =
      '<button class="plan-chip" onclick="openPlanner()">' +
      '<span class="qic"><svg class="icon"><use href="#i-clock"/></svg></span>' +
      '<b>План на завтра</b>' +
      '<span class="pc-note">' + (tomorrow ? p.items.length + ' · ' + fmt(planKcal(p.items)) + ' ккал' : 'составить') + '</span></button>';
  }
}

function planPrepare() {
  const p = getPlan();
  const key = planDateKey(1);
  if (p.date !== key) { p.date = key; p.items = []; }
  return p;
}

function openPlanner() {
  if (document.getElementById('planModal')) return;
  const ov = document.createElement('div');
  ov.className = 'wm-overlay';
  ov.id = 'planModal';
  ov.onclick = e => { if (e.target === ov) closePlanner(); };
  ov.innerHTML =
    '<div class="wm-card" role="dialog" aria-label="План на завтра">' +
      '<div class="wm-head"><span class="wm-title">План на завтра</span>' +
      '<button class="wm-x" onclick="closePlanner()" aria-label="Закрыть"><svg class="icon sm"><use href="#i-x"/></svg></button></div>' +
      '<div id="planBody"></div>' +
    '</div>';
  const host = document.querySelector('.phone') || document.body;
  host.appendChild(ov);
  renderPlannerBody();
  requestAnimationFrame(() => ov.classList.add('show'));
}
function closePlanner() {
  const ov = document.getElementById('planModal');
  if (!ov) return;
  ov.classList.remove('show');
  setTimeout(() => ov.remove(), 200);
  renderPlan();
}
function renderPlannerBody() {
  const body = document.getElementById('planBody');
  if (!body) return;
  const p = planPrepare();
  const items = p.items.length
    ? p.items.map((it, i) =>
        '<div class="pl-row"><div class="pl-info"><b>' + planEsc(it.n) + '</b><span>' + planEsc(it.q || '') + ' · ' + Math.round(it.k || 0) + ' ккал</span></div>' +
        '<button class="pl-btn" onclick="planRemove(' + i + ')" aria-label="Убрать"><svg class="icon"><use href="#i-x"/></svg></button></div>').join('') +
      '<div class="pl-total"><span>Итого на завтра</span><b>' + fmt(planKcal(p.items)) + ' ккал</b></div>'
    : '<div class="pl-empty">Пока пусто — добавьте блюда ниже.</div>';
  const hasToday = STATE.meals.some(m => m.items.length);
  body.innerHTML = items +
    (hasToday ? '<button class="pl-copy" onclick="planCopyToday()"><svg class="icon sm"><use href="#i-book"/></svg>Повторить сегодняшний день</button>' : '') +
    '<div class="pl-sec">Из рецептов</div>' +
    RECIPES.slice(0, 8).map((r, i) =>
      '<div class="pl-row"><div class="pl-info"><b>' + planEsc(r.n) + '</b><span>' + planEsc(r.tag) + ' · ' + Math.round(r.k) + ' ккал</span></div>' +
      '<button class="pl-btn add" onclick="planAddRecipe(' + i + ')" aria-label="Добавить"><svg class="icon"><use href="#i-plus"/></svg></button></div>').join('');
}
function planAddRecipe(i) {
  const r = RECIPES[i];
  if (!r) return;
  const p = planPrepare();
  p.items.push({ n: r.n, q: '1 порция', k: r.k, p: r.p, f: r.f, c: r.c, meal: planTagMeal(r.tag) });
  saveAppState();
  renderPlannerBody();
}
function planCopyToday() {
  const p = planPrepare();
  STATE.meals.forEach(m => m.items.forEach(it =>
    p.items.push({ n: it.n, q: it.q, k: it.k, p: it.p, f: it.f, c: it.c, meal: m.key })));
  saveAppState();
  renderPlannerBody();
}
function planRemove(i) {
  const p = getPlan();
  p.items.splice(i, 1);
  saveAppState();
  renderPlannerBody();
}
function applyPlan() {
  const p = getPlan();
  if (p.date !== planDateKey(0) || !p.items.length) return;
  if (typeof fastingGuard === 'function' && fastingGuard(applyPlan)) return;
  p.items.forEach(it => {
    const meal = STATE.meals.find(m => m.key === (it.meal || 's')) || STATE.meals[STATE.meals.length - 1];
    meal.items.push({ n: it.n, q: it.q, k: it.k, p: it.p, f: it.f, c: it.c });
  });
  const n = p.items.length;
  STATE.plan = { date: null, items: [] };
  recalcEaten();
  saveAppState();
  toast('План добавлен: ' + n + ' ' + skPlural(n, 'блюдо', 'блюда', 'блюд'));
  go('dash');
}

/* Дневник перерисовывается вместе с карточкой плана */
if (typeof renderMeals === 'function') {
  const _renderMealsBase = renderMeals;
  renderMeals = function () {
    _renderMealsBase();
    renderPlan();
  };
}
if (document.readyState !== 'loading') setTimeout(renderPlan, 0);
else document.addEventListener('DOMContentLoaded', () => setTimeout(renderPlan, 0));
