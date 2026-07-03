/* ══════════════════════════════════════════════════
   Chrysalis — weight.js
   Дневник веса: журнал в STATE.weightLog (персистится в localStorage),
   спарклайн-график прогресса, одна запись на день, модалка ввода.
   ══════════════════════════════════════════════════ */

function wLog() {
  if (!Array.isArray(STATE.weightLog)) STATE.weightLog = [];
  return STATE.weightLog;
}

function wFmt(v) { return String(Math.round(v * 10) / 10).replace('.', ','); }

function wDateLbl(d) { return d.slice(8, 10) + '.' + d.slice(5, 7); }

function renderWeight() {
  const card = document.getElementById('weightCard');
  if (!card) return;
  const log = wLog().slice().sort((a, b) => (a.d < b.d ? -1 : 1));
  if (!log.length) {
    card.innerHTML =
      '<p class="hint" style="margin:0 0 12px">Записывайте вес — здесь появится график прогресса.</p>' +
      '<button class="w-add" onclick="openWeightModal()">+ Добавить вес</button>';
    return;
  }
  const cur = log[log.length - 1].w;
  const delta = Math.round((cur - log[0].w) * 10) / 10;
  const deltaTxt = log.length > 1
    ? (delta > 0 ? '+' : '') + wFmt(delta) + ' кг с первой записи'
    : 'первая запись';
  const deltaCls = delta < 0 ? ' down' : delta > 0 ? ' up' : '';

  // Спарклайн: ширина фиксированная во viewBox, тянется на всю карточку
  const W = 320, H = 84, P = 8;
  const ws = log.map(x => x.w);
  const min = Math.min.apply(null, ws), max = Math.max.apply(null, ws);
  const span = (max - min) || 1;
  const pts = log.map((x, i) => [
    P + (log.length === 1 ? (W - 2 * P) / 2 : i * (W - 2 * P) / (log.length - 1)),
    H - P - (x.w - min) / span * (H - 2 * P),
  ]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const area = line + ' L' + pts[pts.length - 1][0].toFixed(1) + ' ' + (H - 2) + ' L' + pts[0][0].toFixed(1) + ' ' + (H - 2) + ' Z';
  const lastP = pts[pts.length - 1];

  const rows = log.slice(-5).reverse().map(x =>
    '<div class="w-row"><span>' + wDateLbl(x.d) + '</span><b>' + wFmt(x.w) + ' кг</b>' +
    '<button class="w-del" onclick="deleteWeight(\'' + x.d + '\')" aria-label="Удалить">&times;</button></div>'
  ).join('');

  card.innerHTML =
    '<div class="w-head">' +
      '<div class="w-now"><b>' + wFmt(cur) + '</b><small> кг</small><div class="w-delta' + deltaCls + '">' + deltaTxt + '</div></div>' +
      '<button class="w-add" onclick="openWeightModal()">+ Запись</button>' +
    '</div>' +
    '<svg class="w-chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
      '<path d="' + area + '" fill="var(--sage-soft)" opacity=".55"/>' +
      '<path d="' + line + '" fill="none" stroke="var(--sage-ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + lastP[0].toFixed(1) + '" cy="' + lastP[1].toFixed(1) + '" r="3.5" fill="var(--sage-ink)"/>' +
    '</svg>' +
    '<div class="w-range"><span>мин ' + wFmt(min) + '</span><span>макс ' + wFmt(max) + '</span></div>' +
    bmiRowHtml(cur) +
    rows;
}

/* ─── ИМТ (BMI) ───
   Считается от последней записи веса и роста из профиля (STATE.heightCm):
   вес / (рост_в_метрах)². Категории строго по ВОЗ; категорию берём от
   округлённого значения, чтобы подпись всегда совпадала с показанным числом.
   Пересчёт автоматический: renderWeight() зовётся после каждого взвешивания
   (saveWeight/deleteWeight) и при смене роста (profChange → renderProfile). */
function bmiCategory(v) {
  if (v < 18.5) return { t: 'недостаток веса', c: 'bad' };
  if (v < 25) return { t: 'норма', c: 'good' };
  if (v < 30) return { t: 'избыточный вес', c: 'warn' };
  return { t: 'ожирение', c: 'bad' };
}

function bmiRowHtml(curWeight) {
  const h = +STATE.heightCm || 0;
  if (!h) {
    // Мягкая заглушка: рост ещё не указан — ведём к полю в профиле
    return '<div class="w-bmi"><span>ИМТ</span>' +
      '<b class="bmi-link" onclick="bmiFocusHeight()">Укажи рост в профиле</b></div>';
  }
  const m = h / 100;
  const v = Math.round(curWeight / (m * m) * 10) / 10;
  const cat = bmiCategory(v);
  return '<div class="w-bmi"><i class="bmi-dot ' + cat.c + '"></i><span>ИМТ</span>' +
    '<b>' + wFmt(v) + '</b><em class="bmi-cat ' + cat.c + '">' + cat.t + '</em></div>';
}

/* Заглушка «Укажи рост в профиле»: поле роста — на этом же экране, чуть выше карточки. */
function bmiFocusHeight() {
  go('profile');
  const el = document.getElementById('goalHeight');
  if (!el) return;
  try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { el.scrollIntoView(); }
  setTimeout(() => el.focus(), 350);
}

function openWeightModal() {
  if (document.getElementById('wModal')) return;
  const log = wLog();
  const last = log.length ? log[log.length - 1].w : 70;
  const ov = document.createElement('div');
  ov.className = 'sk-overlay';
  ov.id = 'wModal';
  ov.onclick = e => { if (e.target === ov) closeWeightModal(); };
  ov.innerHTML =
    '<div class="sk-card wg-card" role="dialog" aria-label="Текущий вес">' +
      '<button class="wm-x sk-x" onclick="closeWeightModal()" aria-label="Закрыть"><svg class="icon sm"><use href="#i-x"/></svg></button>' +
      '<div class="wg-m-title">Текущий вес</div>' +
      '<div class="wg-m-sub">Запись за сегодня, кг</div>' +
      '<div class="wg-stepper">' +
        '<button onclick="wStep(-0.5)" aria-label="Минус 0,5">−0,5</button>' +
        '<input id="wInput" type="number" inputmode="decimal" step="0.1" min="30" max="300" value="' + last + '">' +
        '<button onclick="wStep(0.5)" aria-label="Плюс 0,5">+0,5</button>' +
      '</div>' +
      '<button class="wg-save" onclick="saveWeight()">Сохранить</button>' +
    '</div>';
  (document.querySelector('.phone') || document.body).appendChild(ov);
  requestAnimationFrame(() => ov.classList.add('show'));
  if (typeof haptic === 'function') haptic('light');
}

function wStep(d) {
  const i = document.getElementById('wInput');
  if (!i) return;
  i.value = clamp(Math.round(((+i.value || 70) + d) * 10) / 10, 30, 300);
}

function closeWeightModal() {
  const ov = document.getElementById('wModal');
  if (!ov) return;
  ov.classList.remove('show');
  setTimeout(() => ov.remove(), 180);
}

function saveWeight() {
  const i = document.getElementById('wInput');
  const v = Math.round((parseFloat(String((i && i.value) || '').replace(',', '.')) || 0) * 10) / 10;
  if (!(v >= 30 && v <= 300)) { toast('Введите вес от 30 до 300 кг'); return; }
  const d = new Date().toISOString().slice(0, 10);
  const log = wLog();
  const ex = log.findIndex(x => x.d === d);
  if (ex >= 0) log[ex].w = v; else log.push({ d: d, w: v });
  if (typeof saveAppState === 'function') saveAppState();
  closeWeightModal();
  renderWeight();
  toast('Вес записан: ' + wFmt(v) + ' кг');
}

function deleteWeight(d) {
  STATE.weightLog = wLog().filter(x => x.d !== d);
  if (typeof saveAppState === 'function') saveAppState();
  renderWeight();
  toast('Запись удалена');
}
