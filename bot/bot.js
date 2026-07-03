#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════
   Chrysalis — бот-напоминалка для дневника питания.

   Zero-dependency: только Node.js 18+ (встроенный fetch).
   Никаких npm install — просто `node bot.js`.

   Работает через long polling — вебхук и белый IP не нужны,
   поэтому запускается на любом бесплатном хосте.

   Переменные окружения:
     BOT_TOKEN   — токен от @BotFather (обязательно)
     WEBAPP_URL  — ссылка на мини-приложение (необязательно)
     TZ_OFFSET   — смещение часового пояса в часах, по умолчанию 3 (Москва)
     DATA_FILE   — путь к файлу хранения, по умолчанию ./data.json
   ═══════════════════════════════════════════════════════════════ */

const fs = require('fs');
const path = require('path');

const TOKEN = process.env.BOT_TOKEN;
if (!TOKEN) {
  console.error('Ошибка: не задан BOT_TOKEN. Получите токен у @BotFather и запустите:\n  BOT_TOKEN=123:abc node bot.js');
  process.exit(1);
}
const API = 'https://api.telegram.org/bot' + TOKEN;
const WEBAPP_URL = process.env.WEBAPP_URL || '';
const TZ_OFFSET = Number.isFinite(+process.env.TZ_OFFSET) ? +process.env.TZ_OFFSET : 3;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');

const DEFAULT_TIMES = ['09:00', '13:00', '19:00'];

/* ── Хранилище (простой JSON-файл, переживает рестарты) ── */
let db = { users: {} };
try { db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (_) { /* первый запуск */ }
if (!db.users) db.users = {};
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.writeFileSync(DATA_FILE, JSON.stringify(db)); }
    catch (e) { console.error('Не удалось сохранить data.json:', e.message); }
  }, 200);
}
function user(id) {
  const key = String(id);
  if (!db.users[key]) {
    db.users[key] = { on: true, times: DEFAULT_TIMES.slice(), sent: {} };
    save();
  }
  return db.users[key];
}

/* ── Telegram API ── */
async function tg(method, payload) {
  try {
    const res = await fetch(API + '/' + method, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    });
    const data = await res.json();
    if (!data.ok) console.error('API ' + method + ':', data.description);
    return data;
  } catch (e) {
    console.error('Сеть (' + method + '):', e.message);
    return { ok: false };
  }
}

function mainKeyboard() {
  if (!WEBAPP_URL) return undefined;
  return { inline_keyboard: [[{ text: '\u{1F34E} Открыть дневник', web_app: { url: WEBAPP_URL } }]] };
}

function send(chatId, text) {
  return tg('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: mainKeyboard(),
  });
}

/* ── Команды ── */
function validTime(t) { return /^([01]?\d|2[0-3]):[0-5]\d$/.test(t); }
function normTime(t) { const [h, m] = t.split(':'); return h.padStart(2, '0') + ':' + m; }

async function onMessage(msg) {
  const chatId = msg.chat.id;
  const u = user(chatId);
  const text = (msg.text || '').trim();

  if (text.startsWith('/start')) {
    await send(chatId,
      'Привет! Я буду напоминать записывать еду в дневник \u{1F372}\n\n' +
      'Напоминания <b>включены</b>: ' + u.times.join(', ') + ' (' + tzLabel() + ')\n\n' +
      'Команды:\n' +
      '/times 09:00,13:00,19:00 — свои времена\n' +
      '/off — выключить напоминания\n' +
      '/on — включить снова\n' +
      '/status — текущие настройки');
    u.on = true; save();
    return;
  }
  if (text.startsWith('/off')) {
    u.on = false; save();
    await send(chatId, 'Напоминания выключены. Вернуть: /on');
    return;
  }
  if (text.startsWith('/on')) {
    u.on = true; save();
    await send(chatId, 'Напоминания включены: ' + u.times.join(', ') + ' (' + tzLabel() + ')');
    return;
  }
  if (text.startsWith('/times')) {
    const arg = text.slice(6).trim();
    if (!arg) {
      await send(chatId, 'Укажите времена через запятую, например:\n/times 09:00, 13:30, 19:00');
      return;
    }
    const times = arg.split(/[,;\s]+/).filter(Boolean);
    if (!times.length || !times.every(validTime)) {
      await send(chatId, 'Не понял формат \u{1F614} Нужно ЧЧ:ММ через запятую, например:\n/times 09:00, 13:30, 19:00');
      return;
    }
    u.times = [...new Set(times.map(normTime))].sort();
    u.on = true; save();
    await send(chatId, 'Готово! Буду напоминать в: ' + u.times.join(', ') + ' (' + tzLabel() + ')');
    return;
  }
  if (text.startsWith('/status')) {
    await send(chatId,
      'Напоминания: ' + (u.on ? 'включены \u2705' : 'выключены \u274C') + '\n' +
      'Времена: ' + u.times.join(', ') + ' (' + tzLabel() + ')');
    return;
  }
  await send(chatId, 'Я умею: /times, /on, /off, /status');
}

function tzLabel() { return 'UTC' + (TZ_OFFSET >= 0 ? '+' : '') + TZ_OFFSET; }

/* ── Напоминания ── */
const REMINDERS = [
  '\u{1F374} Время записать приём пищи в дневник!',
  '\u{1F34F} Не забудьте отметить, что вы ели — это займёт минуту.',
  '\u{1F4A7} Загляните в дневник: запишите еду и отметьте воду.',
  '\u{1F525} Серия не ждёт! Запишите еду, чтобы не потерять стрик.',
  '\u{1F957} Минутка честности: что было на тарелке? Запишите в дневник.',
];
let reminderIdx = 0;

function nowHHMM() {
  const d = new Date(Date.now() + TZ_OFFSET * 3600e3);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}
function todayKey() {
  const d = new Date(Date.now() + TZ_OFFSET * 3600e3);
  return d.toISOString().slice(0, 10);
}

async function tickReminders() {
  const hhmm = nowHHMM();
  const day = todayKey();
  for (const [chatId, u] of Object.entries(db.users)) {
    if (!u.on || !Array.isArray(u.times)) continue;
    if (!u.times.includes(hhmm)) continue;
    if (!u.sent) u.sent = {};
    const stamp = day + ' ' + hhmm;
    if (u.sent[chatId + stamp] || u.sent[stamp]) continue; // уже отправляли в эту минуту
    u.sent = { [stamp]: true, ...Object.fromEntries(Object.entries(u.sent).filter(([k]) => k.startsWith(day))) };
    save();
    const text = REMINDERS[reminderIdx++ % REMINDERS.length];
    await send(chatId, text);
    console.log('Напоминание ->', chatId, stamp);
  }
}

/* ── Long polling ── */
let offset = 0;
async function poll() {
  for (;;) {
    const data = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message'] });
    if (data.ok && Array.isArray(data.result)) {
      for (const upd of data.result) {
        offset = upd.update_id + 1;
        if (upd.message && upd.message.chat && upd.message.chat.type === 'private') {
          try { await onMessage(upd.message); }
          catch (e) { console.error('onMessage:', e.message); }
        }
      }
    } else {
      await new Promise(r => setTimeout(r, 3000)); // сеть упала — подождём
    }
  }
}

/* ── Старт ── */
(async () => {
  const me = await tg('getMe');
  if (!me.ok) {
    console.error('Не удалось подключиться к Telegram. Проверьте BOT_TOKEN.');
    process.exit(1);
  }
  await tg('deleteWebhook', { drop_pending_updates: false }); // long polling вместо вебхука
  await tg('setMyCommands', { commands: [
    { command: 'start', description: 'Включить напоминания' },
    { command: 'times', description: 'Настроить времена (ЧЧ:ММ через запятую)' },
    { command: 'status', description: 'Текущие настройки' },
    { command: 'on', description: 'Включить напоминания' },
    { command: 'off', description: 'Выключить напоминания' },
  ]});
  if (WEBAPP_URL) {
    await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Дневник', web_app: { url: WEBAPP_URL } } });
  }
  console.log('Chrysalis запущен как @' + me.result.username + ' (' + tzLabel() + ')');
  setInterval(tickReminders, 30 * 1000);
  poll();
})();
