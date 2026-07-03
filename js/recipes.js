/* ══════════════════════════════════════════════════════
   Chrysalis — recipes.js
   Рецепты и конструктор блюд — функция YAZIO/Lifesum/MyFitnessPal Recipes.
   ══════════════════════════════════════════════════════ */

const RTAG_CLASS = { 'Завтрак': 'mi-b', 'Обед': 'mi-l', 'Ужин': 'mi-d', 'Перекус': 'mi-s', 'Моё': 'mi-mine' };

let recipeQuery = '';
let recipeView = [];     // отображаемый список { r, i } для навигации
let recipeSel = -1;      // индекс выбранной карточки (hover/клавиатура)
let recipeIO = null;     // IntersectionObserver для scale/fade
function filterRecipes(v) { recipeQuery = (v || '').toLowerCase().trim(); renderRecipes(); }

function renderRecipes() {
  const wrap = document.getElementById('recipeList');
  if (!wrap) return;
  let list = RECIPES.map((r, i) => ({ r, i }));
  if (recipeQuery) {
    list = list.filter(o =>
      o.r.n.toLowerCase().includes(recipeQuery) ||
      (o.r.tag || '').toLowerCase().includes(recipeQuery)
    );
  }
  recipeView = list;
  recipeSel = -1;
  if (!list.length) {
    wrap.innerHTML = '<p class="hint" style="text-align:center;padding:28px 0">Ничего не найдено по запросу</p>';
    initAnimatedRecipes();
    return;
  }
  wrap.innerHTML = list.map(({ r, i }, pos) =>
    '<div class="recipe-card al-item" data-index="' + pos + '" onmouseenter="selectRecipe(' + pos + ')" onclick="openRecipe(' + i + ')">' +
      '<div class="r-info"><div class="tag-row"><span class="rtag ' + (RTAG_CLASS[r.tag] || 'mi-mine') + '">' + r.tag + '</span></div>' +
      '<div class="r-name">' + esc(r.n) + '</div>' +
      '<div class="r-sub">' + r.serv + ' порц. · Б ' + r.p + ' · Ж ' + r.f + ' · У ' + r.c + '</div></div>' +
      '<div class="r-kcal">' + r.k + '<small>ккал/порц.</small></div></div>'
  ).join('');
  initAnimatedRecipes();
}

/* ─── AnimatedList (адаптация React Bits под ванильный JS) ───
   items=рецепты, onItemSelect=openRecipe, showGradients=true,
   enableArrowNavigation=true, displayScrollbar=false (в стиле приложения). */
function initAnimatedRecipes() {
  const scroller = document.getElementById('recipeList');
  if (!scroller) return;
  if (recipeIO) { recipeIO.disconnect(); recipeIO = null; }
  const cards = scroller.querySelectorAll('.recipe-card');
  if ('IntersectionObserver' in window) {
    recipeIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { e.target.classList.toggle('al-in', e.isIntersecting); });
    }, { root: scroller, threshold: 0.5 });
    cards.forEach(function (c) { recipeIO.observe(c); });
  } else {
    cards.forEach(function (c) { c.classList.add('al-in'); });
  }
  requestAnimationFrame(updateRecipeGradients);
  updateRecipeGradients();
}

function updateRecipeGradients() {
  const sc = document.getElementById('recipeList');
  if (!sc) return;
  const top = document.getElementById('recipeTopGrad');
  const bot = document.getElementById('recipeBotGrad');
  const scrollTop = sc.scrollTop, scrollHeight = sc.scrollHeight, clientHeight = sc.clientHeight;
  if (top) top.style.opacity = Math.min(scrollTop / 50, 1);
  if (bot) {
    const bottomDistance = scrollHeight - (scrollTop + clientHeight);
    bot.style.opacity = scrollHeight <= clientHeight + 1 ? 0 : Math.min(bottomDistance / 50, 1);
  }
}

function selectRecipe(pos) {
  recipeSel = pos;
  const cards = document.querySelectorAll('#recipeList .recipe-card');
  cards.forEach(function (c, k) { c.classList.toggle('al-sel', k === pos); });
}

function scrollRecipeSelIntoView() {
  const sc = document.getElementById('recipeList');
  if (!sc) return;
  const el = sc.querySelector('.recipe-card.al-sel');
  if (!el) return;
  const extra = 40;
  const itemTop = el.offsetTop, itemBottom = itemTop + el.offsetHeight;
  if (itemTop < sc.scrollTop + extra) sc.scrollTo({ top: itemTop - extra, behavior: 'smooth' });
  else if (itemBottom > sc.scrollTop + sc.clientHeight - extra) sc.scrollTo({ top: itemBottom - sc.clientHeight + extra, behavior: 'smooth' });
}

// Навигация стрелками/Tab + Enter — только когда экран рецептов активен
// и фокус не в поле ввода (чтобы не мешать поиску).
document.addEventListener('keydown', function (e) {
  const scr = document.getElementById('s-recipes');
  if (!scr || !scr.classList.contains('active')) return;
  const ae = document.activeElement;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) return;
  const total = recipeView.length;
  if (!total) return;
  if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) {
    e.preventDefault(); selectRecipe(Math.min(recipeSel + 1, total - 1)); scrollRecipeSelIntoView();
  } else if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) {
    e.preventDefault(); selectRecipe(Math.max(recipeSel - 1, 0)); scrollRecipeSelIntoView();
  } else if (e.key === 'Enter') {
    if (recipeSel >= 0 && recipeView[recipeSel]) { e.preventDefault(); openRecipe(recipeView[recipeSel].i); }
  }
});

let curRecipe = null;
function openRecipe(i) {
  curRecipe = RECIPES[i];
  setText('rTitle', curRecipe.n);
  setText('rMeta', curRecipe.tag + ' · ' + curRecipe.serv + ' порций');
  setText('rKcal', curRecipe.k);
  setText('rMacro', 'Б ' + curRecipe.p + ' г · Ж ' + curRecipe.f + ' г · У ' + curRecipe.c + ' г');
  const list = document.getElementById('rIngredients');
  if (list) list.innerHTML = curRecipe.ing.map(x =>
    '<div class="ing-row"><span class="ing-n">' + esc(x) + '</span></div>'
  ).join('');
  go('recipe');
}
function addRecipeToDiary() {
  if (!curRecipe) return;
  if (typeof fastingGuard === 'function' && fastingGuard(addRecipeToDiary)) return;
  mealByName(curRecipe.tag).items.push({ n: curRecipe.n, q: '1 порц.', k: curRecipe.k, p: curRecipe.p || 0, f: curRecipe.f || 0, c: curRecipe.c || 0 });
  toast('«' + curRecipe.n + '» добавлен в дневник (+' + curRecipe.k + ' ккал)');
  go('dash');
}

/* ─── Конструктор рецепта ─── */
let builderIng = [];   // [{ food, g }]
let builderServ = 1;

function newRecipe() {
  builderIng = [];
  builderServ = 1;
  const nm = document.getElementById('nrName'); if (nm) nm.value = '';
  const sv = document.getElementById('nrServ'); if (sv) sv.value = 1;
  const q = document.getElementById('nrSearch'); if (q) q.value = '';
  renderBuilderSuggest('');
  renderBuilderIng();
  go('recipe-new');
}
function builderSearch(v) { renderBuilderSuggest(v); }
function renderBuilderSuggest(q) {
  const wrap = document.getElementById('nrSuggest');
  if (!wrap) return;
  let list = FOODS.slice();
  if (q && q.trim()) {
    const s = q.toLowerCase();
    list = list.filter(f => f.n.toLowerCase().includes(s) || (f.b && f.b.toLowerCase().includes(s)));
  } else {
    list = list.slice(0, 5);
  }
  wrap.innerHTML = list.map(f => {
    const idx = FOODS.indexOf(f);
    return '<div class="food-row" onclick="addIngredient(' + idx + ')">' +
      '<div class="f-info"><div class="f-name">' + esc(f.n) + '</div>' +
      '<div class="f-sub"><span>' + esc(f.b) + '</span></div></div>' +
      '<button class="meal-add"><svg class="icon sm"><use href="#i-plus"/></svg></button></div>';
  }).join('');
}
function addIngredient(i) {
  builderIng.push({ food: FOODS[i], g: 100 });
  renderBuilderIng();
  toast(FOODS[i].n + ' — 100 г добавлено');
}
function removeIngredient(i) { builderIng.splice(i, 1); renderBuilderIng(); }
function setServ(v) { builderServ = clamp(+v || 1, 1, 20); recalcRecipe(); }
function renderBuilderIng() {
  const wrap = document.getElementById('nrIngList');
  if (!wrap) return;
  if (!builderIng.length) {
    wrap.innerHTML = '<p class="hint" style="text-align:center;padding:10px 0">Добавьте ингредиенты из базы выше</p>';
  } else {
    wrap.innerHTML = builderIng.map((it, i) =>
      '<div class="ing-row"><span class="ing-n">' + esc(it.food.n) + '</span>' +
      '<span class="ing-g">' + it.g + ' г</span>' +
      '<span class="ing-k">' + Math.round(it.food.k * it.g / 100) + '</span>' +
      '<button class="del" onclick="removeIngredient(' + i + ')"><svg class="icon xs"><use href="#i-x"/></svg></button></div>'
    ).join('');
  }
  recalcRecipe();
}
function recalcRecipe() {
  const totK = builderIng.reduce((s, it) => s + it.food.k * it.g / 100, 0);
  const totP = builderIng.reduce((s, it) => s + it.food.p * it.g / 100, 0);
  const totF = builderIng.reduce((s, it) => s + it.food.f * it.g / 100, 0);
  const totC = builderIng.reduce((s, it) => s + it.food.c * it.g / 100, 0);
  const serv = builderServ || 1;
  setText('nrKcal', fmt(totK / serv));
  setText('nrMacro', 'На порцию · Б ' + Math.round(totP / serv) + ' · Ж ' + Math.round(totF / serv) + ' · У ' + Math.round(totC / serv));
}
function saveRecipe() {
  if (!builderIng.length) { toast('Добавьте хотя бы один ингредиент'); return; }
  const name = (document.getElementById('nrName').value || '').trim() || 'Мой рецепт';
  const serv = builderServ || 1;
  const totK = builderIng.reduce((s, it) => s + it.food.k * it.g / 100, 0);
  const totP = builderIng.reduce((s, it) => s + it.food.p * it.g / 100, 0);
  const totF = builderIng.reduce((s, it) => s + it.food.f * it.g / 100, 0);
  const totC = builderIng.reduce((s, it) => s + it.food.c * it.g / 100, 0);
  RECIPES.unshift({
    n: name, tag: 'Моё', serv: serv,
    k: Math.round(totK / serv), p: Math.round(totP / serv),
    f: Math.round(totF / serv), c: Math.round(totC / serv),
    ing: builderIng.map(it => it.food.n + ' — ' + it.g + ' г'),
  });
  toast('Рецепт «' + name + '» сохранён');
  go('recipes');
}
