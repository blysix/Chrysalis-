/* ══════════════════════════════════════════════════
   Chrysalis — profile.js
   Экран профиля, подключённый к состоянию и localStorage:
   имя/аватар (Telegram), живой стрик, цели с перерисовкой дашборда,
   редактируемые цели по дням недели и персистентный тумблер напоминаний.
   ══════════════════════════════════════════════════ */

/* Имя: из Telegram Mini App, иначе — прежнее демо-имя. */
function profileName() {
  try {
    const u = tgApp() && tgApp().initDataUnsafe && tgApp().initDataUnsafe.user;
    if (u && (u.first_name || u.username)) return u.first_name || u.username;
  } catch (e) {}
  return 'Гость';
}

function renderProfile() {
  // Шапка: имя, буква аватара, живой стрик из реальных данных
  const name = profileName();
  setText('pName', name);
  setText('pAvatar', (name[0] || 'К').toUpperCase());
  if (typeof refreshStreak === 'function') refreshStreak();
  const n = STATE.streak || 0;
  setText('pStreak', n > 0
    ? n + ' ' + skPlural(n, 'день', 'дня', 'дней') + ' подряд'
    : 'начните серию сегодня');
  // Инпуты целей — всегда из STATE, а не из зашитых value
  if (typeof applyGoalsToProfile === 'function') applyGoalsToProfile();
  renderWeekGoals();
  if (typeof renderWeight === 'function') renderWeight();
  renderRemindTimes();
  // Тумблер напоминаний — из сохранённого состояния
  const sw = document.getElementById('remindSw');
  if (sw) sw.classList.toggle('on', STATE.reminders !== false);
}

/* Изменение целей: обновляем STATE, перерисовываем зависимые экраны, сохраняем. */
function profChange(kind, val) {
  const v = +val || 0;
  if (kind === 'kcal') STATE.goal = clamp(v || 2000, 1000, 5000);
  else if (kind === 'water') STATE.waterGoal = clamp(v || 8, 1, 16);
  else if (kind === 'height') STATE.heightCm = v ? clamp(Math.round(v), 120, 230) : 0;
  else STATE.macroGoal[kind] = Math.max(0, Math.round(v));
  if (typeof refreshStreak === 'function') refreshStreak();
  if (typeof renderWater === 'function' && kind === 'water') renderWater();
  if (typeof renderStreak === 'function') renderStreak();
  renderProfile();
  if (typeof saveAppState === 'function') saveAppState();
  toast(kind === 'height' ? 'Рост обновлён' : 'Цели обновлены');
}

/* Цели по дням недели: 0/null = как основная цель. */
function weekGoalsArr() {
  const wg = Array.isArray(STATE.weekGoals) ? STATE.weekGoals : [];
  return [0, 1, 2, 3, 4, 5, 6].map(i => wg[i] || STATE.goal);
}

function renderWeekGoals() {
  const el = document.getElementById('weekGoals');
  if (!el) return;
  const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const arr = weekGoalsArr();
  el.innerHTML = arr.map((g, i) =>
    '<div class="wg' + (g !== STATE.goal ? ' alt' : '') + '" onclick="editWeekGoal(' + i + ')">' +
    '<span>' + days[i] + '</span><b>' + fmt(g) + '</b></div>'
  ).join('');
}

/* Редактор цели дня: своя модалка (системный prompt в Telegram не работает). */
let wgEditIdx = -1;

function editWeekGoal(i) {
  if (document.getElementById('wgModal')) return;
  wgEditIdx = i;
  const days = ['понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу', 'воскресенье'];
  const cur = weekGoalsArr()[i];
  const presets = [1600, 1800, 2000, 2200, 2500];
  const ov = document.createElement('div');
  ov.className = 'sk-overlay';
  ov.id = 'wgModal';
  ov.onclick = e => { if (e.target === ov) closeWgModal(); };
  ov.innerHTML =
    '<div class="sk-card wg-card" role="dialog" aria-label="Цель на день">' +
      '<button class="wm-x sk-x" onclick="closeWgModal()" aria-label="Закрыть"><svg class="icon sm"><use href="#i-x"/></svg></button>' +
      '<div class="wg-m-title">Цель на ' + days[i] + '</div>' +
      '<div class="wg-m-sub">Основная цель — ' + fmt(STATE.goal) + ' ккал</div>' +
      '<div class="wg-stepper">' +
        '<button onclick="wgStep(-50)" aria-label="Минус 50">−50</button>' +
        '<input id="wgInput" type="number" inputmode="numeric" min="1000" max="5000" value="' + cur + '" oninput="wgMarkPreset()">' +
        '<button onclick="wgStep(50)" aria-label="Плюс 50">+50</button>' +
      '</div>' +
      '<div class="wg-presets">' + presets.map(p =>
        '<button class="' + (p === cur ? 'on' : '') + '" onclick="wgPreset(' + p + ')">' + fmt(p) + '</button>').join('') + '</div>' +
      '<button class="wg-save" onclick="saveWeekGoal()">Сохранить</button>' +
      '<button class="wg-reset" onclick="resetWeekGoal()">Сбросить до основной цели</button>' +
    '</div>';
  const host = document.querySelector('.phone') || document.body;
  host.appendChild(ov);
  requestAnimationFrame(() => ov.classList.add('show'));
  if (typeof haptic === 'function') haptic('light');
}

function wgStep(d) {
  const inp = document.getElementById('wgInput');
  if (!inp) return;
  inp.value = clamp((+inp.value || STATE.goal) + d, 1000, 5000);
  wgMarkPreset();
}

function wgPreset(v) {
  const inp = document.getElementById('wgInput');
  if (inp) inp.value = v;
  wgMarkPreset();
}

function wgMarkPreset() {
  const inp = document.getElementById('wgInput');
  const v = +((inp && inp.value) || 0);
  $$('#wgModal .wg-presets button').forEach(b => b.classList.toggle('on', +b.textContent.replace(/\D/g, '') === v));
}

function saveWeekGoal() {
  const inp = document.getElementById('wgInput');
  const num = clamp(+((inp && inp.value) || 0) || STATE.goal, 1000, 5000);
  if (!Array.isArray(STATE.weekGoals)) STATE.weekGoals = [0, 0, 0, 0, 0, 0, 0];
  STATE.weekGoals[wgEditIdx] = num === STATE.goal ? 0 : num;
  renderWeekGoals();
  if (typeof saveAppState === 'function') saveAppState();
  closeWgModal();
  toast('Цель обновлена: ' + fmt(num) + ' ккал');
}

function resetWeekGoal() {
  if (Array.isArray(STATE.weekGoals)) STATE.weekGoals[wgEditIdx] = 0;
  renderWeekGoals();
  if (typeof saveAppState === 'function') saveAppState();
  closeWgModal();
  toast('Как основная цель');
}

function closeWgModal() {
  const ov = document.getElementById('wgModal');
  if (!ov) return;
  ov.classList.remove('show');
  setTimeout(() => ov.remove(), 180);
}

/* Напоминания: раньше тумблер просто менял класс и всё забывал. */
function toggleReminders() {
  STATE.reminders = STATE.reminders === false;
  const sw = document.getElementById('remindSw');
  if (sw) sw.classList.toggle('on', STATE.reminders);
  renderRemindTimes();
  if (typeof saveAppState === 'function') saveAppState();
  toast(STATE.reminders ? 'Напоминания включены' : 'Напоминания выключены');
}

/* ─── Время напоминаний ───
   Выбранные слоты хранятся в STATE.remindTimes и персистятся —
   бот читает их и шлёт сообщения в чат в указанное время. */
const REMIND_SLOTS = ['09:00', '13:00', '16:00', '19:00', '21:00'];

function renderRemindTimes() {
  const box = document.getElementById('remindTimes');
  if (!box) return;
  if (!Array.isArray(STATE.remindTimes)) STATE.remindTimes = ['09:00', '19:00'];
  box.style.display = STATE.reminders === false ? 'none' : 'flex';
  box.innerHTML = REMIND_SLOTS.map(t =>
    '<button class="' + (STATE.remindTimes.indexOf(t) >= 0 ? 'on' : '') + '" onclick="toggleRemindTime(\'' + t + '\')">' + t + '</button>'
  ).join('');
}

function toggleRemindTime(t) {
  if (!Array.isArray(STATE.remindTimes)) STATE.remindTimes = [];
  const i = STATE.remindTimes.indexOf(t);
  if (i >= 0) STATE.remindTimes.splice(i, 1);
  else { STATE.remindTimes.push(t); STATE.remindTimes.sort(); }
  renderRemindTimes();
  if (typeof saveAppState === 'function') saveAppState();
}

/* Статус ключа помощника в настройках профиля */
const _renderProfileBase = renderProfile;
renderProfile = function () {
  _renderProfileBase();
  const ks = document.getElementById('aiKeyState');
  if (ks && typeof aiHasKey === 'function') ks.textContent = aiHasKey() ? 'подключён' : 'не задан';
};
